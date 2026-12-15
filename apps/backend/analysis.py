import asyncio
import json
import math
import os
import shutil
import statistics
import sys
import tempfile
from collections import Counter
from pathlib import Path
from typing import Literal

import psutil
from pydantic import BaseModel, ConfigDict, Field

from . import patterns
from .data import date, number, require
from .network import Unit

ROOT = Path(__file__).resolve().parents[2]
RSCRIPT = shutil.which("Rscript") or (
    str(ROOT / ".tools/node/bin/Rscript")
    if (ROOT / ".tools/node/bin/Rscript").exists()
    else None
)


class Spec(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    method: Literal[
        "summary",
        "correlation",
        "regression",
        "onesample",
        "paired",
        "welch",
        "anova",
        "capacity",
    ]
    engine: Literal["R", "Python"] = "R"
    x: int = Field(ge=0)
    y: int = Field(default=1, ge=0)
    mu: float = Field(default=0, ge=-1e100, le=1e100)
    limit: float = Field(default=1000, gt=0, le=1e12)
    target: float = Field(default=80, gt=0, le=100)
    unit: Unit = "Mbps"
    time: int = -1


def prepare(table, s):
    m = s.method
    rows, cols = table["rows"], table["cols"]
    pair = m in ("correlation", "regression", "paired")
    grouped = m in ("anova", "welch")
    require(
        s.x < len(cols) and (not (pair or grouped) or s.y < len(cols) and s.y != s.x),
        "columns",
    )
    require(s.time == -1 or 0 <= s.time < len(cols), "columns")
    x, y, g, times, ids = [], [], [], [], []
    issues = []
    bad = 0
    for index, row in enumerate(rows):
        a = number(row[s.x])
        b = number(row[s.y]) if pair else None
        if a is None or (pair and b is None) or (grouped and not row[s.y].strip()):
            if (a is None and row[s.x].strip()) or (
                pair and b is None and row[s.y].strip()
            ):
                bad += 1
            continue
        if m == "capacity":
            require(a >= 0, "positive")
            a *= {"Mbps": 1, "Gbps": 1000, "Kbps": 0.001, "bps": 0.000001, "MB/s": 8}[
                s.unit
            ]
            if s.time != -1:
                times.append(row[s.time])
        x.append(a)
        ids.append(index + 1)
        if pair:
            y.append(b)
        if grouped:
            g.append(row[s.y].strip())
    n = len(x)
    require(
        n >= dict(summary=1, capacity=2, correlation=4, regression=3).get(m, 2),
        "sample",
    )
    if n < 10:
        issues.append("small")
    if bad:
        issues.append("invalidNumbers")
    if n < len(rows):
        issues.append("excluded")
    if m == "capacity" and times:
        try:
            moments = [date(a) for a in times]
            intervals = {(b - a).total_seconds() for a, b in zip(moments, moments[1:])}
            if len(intervals) != 1 or min(intervals) <= 0:
                issues.append("spacing")
        except (TypeError, ValueError, OverflowError):
            issues.append("spacing")
    if m not in ("summary", "capacity"):
        require(
            max(x) > min(x) and (not pair or max(y) > min(y) or m == "paired"),
            "constant",
        )
    if m == "paired":
        require(len(set(a - b for a, b in zip(x, y))) > 1, "constant")
    counts = Counter(g)
    if grouped:
        require(
            2 <= len(counts) <= 25
            and min(counts.values()) >= 2
            and (m != "welch" or len(counts) == 2),
            "groups",
        )
        parts = [[a for a, b in zip(x, g) if b == key] for key in counts]
        variances = [statistics.variance(a) for a in parts]
        require(max(variances) > 0, "constant")
        if min(variances) * 4 < max(variances):
            issues.append("variance")
        if max(counts.values()) > 2 * min(counts.values()):
            issues.append("balance")
        points = [[key, statistics.fmean(a)] for key, a in zip(counts, parts)]
        if m == "welch":
            x, y = parts
        g = [list(counts).index(key) + 1 for key in g]
    elif m == "summary":
        lo, hi = min(x), max(x)
        bins = max(1, min(24, round(math.sqrt(n)))) if hi > lo else 1
        step = (hi - lo) / bins or 1
        freq = [0] * bins
        for a in x:
            freq[min(bins - 1, int((a - lo) / step))] += 1
        points = [[format(lo + i * step, ".6g"), k] for i, k in enumerate(freq)]
    else:
        indices = list(range(n))
        if n > 600:
            indices = sorted(
                set(
                    [round(i * (n - 1) / 597) for i in range(598)]
                    + [x.index(max(x)), x.index(min(x))]
                )
            )
            issues.append("sampled")
        points = [
            [x[i], y[i]] if pair else [(times[i] if times else str(ids[i])), x[i]]
            for i in indices
        ]
    payload = dict(
        method=m, x=x, y=y, groups=g, mu=s.mu, limit=s.limit, target=s.target
    )
    info = dict(
        n=n,
        excluded=len(rows) - n,
        issues=issues,
        points=points,
        counts=list(counts.items()),
        variables=[cols[s.x]] + ([cols[s.y]] if pair or grouped else []),
        spec=s.model_dump(),
    )
    if m == "capacity":
        info["_rowIds"] = ids
    return payload, info


def shutdown(proc):
    try:
        root = psutil.Process(proc.pid)
        for child in root.children(recursive=True):
            try:
                child.kill()
            except psutil.Error:
                pass
        root.kill()
    except psutil.Error:
        pass


async def compute(table, s, cancel):
    payload, info = prepare(table, s)
    ids = info.pop("_rowIds", [])
    result = await run_engine(payload, info, s, cancel)
    if s.method != "capacity":
        return result

    mapping = table.get("network") or {}
    key = next((k for k in ("rx", "tx") if mapping.get(k) == s.x), "selected")
    values = {i - 1: v for i, v in zip(ids, payload["x"])}
    streams = [(key, s, values, result["metrics"])]
    other = "tx" if key == "rx" else "rx"
    if key != "selected" and mapping.get(other, -1) >= 0:
        peer = s.model_copy(
            update={"x": mapping[other], "unit": mapping[other + "Unit"]}
        )
        try:
            data, details = prepare(table, peer)
        except ValueError as exc:
            if str(exc) not in ("sample", "positive"):
                raise
            result["issues"].append("peerInvalid")
        else:
            peer_values = {i - 1: v for i, v in zip(details.pop("_rowIds"), data["x"])}
            require(not cancel.is_set(), "cancelled")
            second = await run_engine(data, details, peer, cancel)
            streams.append((other, peer, peer_values, second["metrics"]))
    streams.sort(key=lambda item: item[0])
    if len(table["rows"]) > 2000:
        result["traffic"] = await asyncio.to_thread(patterns.build, table, s, streams)
    else:
        result["traffic"] = patterns.build(table, s, streams)
    return result


async def run_engine(payload, info, s, cancel):
    if s.engine == "R":
        require(RSCRIPT, "engine")
        args = [RSCRIPT, "--vanilla", str(ROOT / "engines/r/analyze.R")]
    else:
        args = [sys.executable, "-I", str(ROOT / "engines/python/analyze.py")]
    env = {
        k: v
        for k, v in os.environ.items()
        if k.upper()
        in {
            "PATH",
            "SYSTEMROOT",
            "WINDIR",
            "R_HOME",
            "R_LIBS_USER",
            "USERPROFILE",
            "HOME",
            "LOCALAPPDATA",
            "LANG",
            "LC_ALL",
            "APPDATA",
        }
    }
    env.update(OPENBLAS_NUM_THREADS="1", OMP_NUM_THREADS="1", MKL_NUM_THREADS="1")
    with tempfile.TemporaryDirectory() as tmp:
        env.update(TMPDIR=tmp, TMP=tmp, TEMP=tmp)
        proc = await asyncio.create_subprocess_exec(
            *args, cwd=tmp, env=env, stdin=-1, stdout=-1, stderr=-1
        )
        task = asyncio.create_task(
            proc.communicate(json.dumps(payload, allow_nan=False).encode())
        )
        try:
            for _ in range(400):
                require(not cancel.is_set(), "cancelled")
                if task.done():
                    break
                try:
                    require(
                        psutil.Process(proc.pid).memory_info().rss <= 512 * 1024**2,
                        "memory",
                    )
                except psutil.NoSuchProcess:
                    pass
                await asyncio.sleep(0.05)
            require(task.done(), "timeout")
            out, _ = await task
            require(proc.returncode == 0 and len(out) < 65536, "engine")
            result = json.loads(out)
            require(
                result["engine"] == s.engine
                and all(
                    v is None or math.isfinite(v) for v in result["metrics"].values()
                ),
                "engine",
            )
            if (result["metrics"].get("normal") or 0) < 0.05 and result["metrics"].get(
                "normal"
            ) is not None:
                info["issues"].append("normality")
            return {**info, **result}
        finally:
            if proc.returncode is None:
                shutdown(proc)
            await asyncio.gather(task, return_exceptions=True)
