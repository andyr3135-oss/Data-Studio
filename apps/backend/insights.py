"""Offline interpretation of a saved revision. No raw data or user text in prompts."""

import hashlib
import importlib.util
import json
import math
import os
import re
import subprocess
import sys
import time
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from . import data, store
from .data import require

KOREAN_MODEL = (
    Path(__file__).resolve().parents[2]
    / ".local/models/qwen2.5-1.5b-instruct-q4_k_m.gguf"
)
KOREAN_BYTES = 1_117_320_736
KOREAN_SHA256 = "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e"

METRICS = {
    "summary": ("mean", "median", "min", "max", "sd", "p95"),
    "capacity": ("p95", "peak", "aboveTarget", "above"),
    "correlation": ("r", "p", "low", "high"),
    "regression": ("slope", "r2", "low", "high", "p"),
    "anova": ("f", "p", "eta"),
    **dict.fromkeys(("paired", "welch", "onesample"), ("delta", "low", "high", "p")),
}
ISSUES = (
    "excluded",
    "small",
    "spacing",
    "peerInvalid",
    "invalidNumbers",
    "variance",
    "balance",
)


class Request(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    rev: int = Field(gt=0, le=2**63 - 1)
    column: int | None = Field(default=None, ge=0, lt=data.MAX_COLS)
    result: int | None = Field(default=None, gt=0, le=2**63 - 1)
    language: Literal["ko", "en"]


def _matches_digest(file: Path):
    digest = hashlib.sha256()
    with file.open("rb") as stream:
        while chunk := stream.read(1024 * 1024):
            digest.update(chunk)
    return digest.hexdigest() == KOREAN_SHA256


@lru_cache(maxsize=1)
def _verified(file: Path, identity: tuple[int, ...]):
    return _matches_digest(file)


def model_path():
    path = os.environ.get("DATA_STUDIO_GGUF")
    try:
        if not importlib.util.find_spec("llama_cpp"):
            return None
        if path is None:
            file = KOREAN_MODEL
            if file.is_symlink() or not file.is_file():
                return None
            meta = file.stat()
            if meta.st_size != KOREAN_BYTES:
                return None
            # Two fast writes can share a filesystem timestamp. Only cache stable files.
            if time.time_ns() - max(meta.st_mtime_ns, meta.st_ctime_ns) < 2_000_000_000:
                return file if _matches_digest(file) else None
            identity = (
                meta.st_dev,
                meta.st_ino,
                meta.st_mtime_ns,
                meta.st_ctime_ns,
                meta.st_size,
            )
            return file if _verified(file, identity) else None
        if not path or path.startswith(("//", "\\\\")):
            return None
        file = Path(path)
        if file.is_absolute() and file.suffix.lower() == ".gguf" and file.is_file():
            return file
    except (OSError, ValueError, ImportError):
        pass
    return None


def current_profile(snapshot, table):
    quality = json.loads(snapshot["quality"])
    # Earlier revisions keep their original stored quality metadata.
    if any(
        "distribution" not in col
        or (col["distribution"] and "levels" not in col["distribution"])
        for col in quality["columns"]
    ) or (table.get("network") and "hours" not in quality):
        return store.table_quality(table)
    return quality


def numbers(source, keys):
    return {
        k: source[k]
        for k in keys
        if type(source.get(k)) in (int, float) and math.isfinite(source[k])
    }


def facts(c, pid, req):
    require((req.result is None) != (req.column is None))
    require(store.project(c, pid)["head"] == req.rev, "stale")
    if req.result is not None:
        row = c.execute(
            "SELECT result FROM analysis WHERE pid=? AND revision=? AND id=?",
            (pid, req.rev, req.result),
        ).fetchone()
        require(row, "revision")
        result = json.loads(row["result"])
        spec = result["spec"]
        method = spec["method"]
        require(method in METRICS)
        values = {
            "method": method,
            "issues": [s for s in ISSUES if s in result["issues"]],
            **numbers(result, ("n", "excluded")),
            **numbers(result["metrics"], METRICS[method]),
        }
        if method == "onesample":
            values.update(numbers(spec, ("mu",)))
        if method == "capacity":
            values.update(numbers(spec, ("limit", "target")))
            for d in result.get("traffic", {}).get("directions", []):
                if d["key"] in ("rx", "tx"):
                    values[d["key"]] = {
                        **numbers(d, ("n", "excluded", "eventCount")),
                        **numbers(d["metrics"], METRICS[method]),
                        "repeated": any(
                            h["aboveDays"] >= 2 for h in d.get("hourly", [])
                        ),
                    }
        return values

    snapshot = store.revision(c, pid, req.rev)
    table = json.loads(snapshot["data"])
    quality = current_profile(snapshot, table)
    require(req.column < len(quality["columns"]), "columns")
    values = {
        "method": "profile",
        **numbers(quality, ("count", "missing", "duplicates")),
    }

    def measure(index):
        col = quality["columns"][index]
        result = numbers(col, ("missing", "bad", "outliers"))
        if col["kind"] == "number" and col["distribution"]:
            result.update(numbers(col, ("mean",)))
            result.update(numbers(col["distribution"], ("min", "median", "max", "p95")))
        return result

    mapping = table.get("network")
    if mapping:
        values["method"] = "trafficProfile"
        for key in ("rx", "tx"):
            index = mapping[key]
            if 0 <= index < len(quality["columns"]):
                direction = measure(index)
                hours = quality.get("hours")
                if hours and hours.get(key) and hours[key].count(max(hours[key])) == 1:
                    peak = max(hours[key])
                    direction.update(
                        observedDays=hours["days"],
                        peakMeanHour=hours[key].index(peak),
                        peakHourlyMean=peak,
                    )
                unit = mapping[key + "Unit"]
                if unit in ("Mbps", "Gbps", "Kbps", "bps", "MB/s"):
                    direction["unit"] = unit
                values[key] = direction
    else:
        values["selected"] = measure(req.column)
    return values


def validate(raw, language):
    require(len(raw) <= 4096, "model")
    try:
        result = json.loads(raw)
    except (ValueError, RecursionError):
        raise ValueError("model") from None
    require(isinstance(result, dict) and set(result) == {"meaning", "next"}, "model")
    for sentence in result.values():
        require(
            isinstance(sentence, str) and 4 <= len(sentence.strip()) <= 240, "model"
        )
        # The UI shows figures separately from the revision, never from generated prose.
        require(
            not any(c.isnumeric() or not c.isprintable() for c in sentence), "model"
        )
        require(
            not re.search(r"[<>{}\[\]@:/\\`]|www\.|https?", sentence, re.IGNORECASE),
            "model",
        )
        require(
            re.search("[가-힣]" if language == "ko" else "[a-zA-Z]", sentence), "model"
        )
    return result


def explain(model, values, language):
    payload = store.dump({"language": language, "facts": values}).encode()
    try:
        proc = subprocess.run(
            [
                sys.executable,
                "-I",
                str(Path(__file__).with_name("local_model.py")),
                str(model),
            ],
            input=payload,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=60,
            check=True,
        )
        return validate(proc.stdout, language)
    except (OSError, subprocess.SubprocessError, ValueError):
        raise ValueError("model") from None
