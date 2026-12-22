"""Whole-table review for the analysis workbench.

Statistics come only from the approved engines (summary, correlation, anova) or
from the existing read-only profile. Findings, solutions and the plan are fixed
rules over those numbers. No cell text or column name is sent to a model; the
optional brief selects among the fixed statements in smart.SIGNALS.
"""

import json
import math
from itertools import combinations
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from . import data, insights, smart, store
from .analysis import Spec, compute
from .data import require

MAX_MEASURES = 8
MAX_RELATIONS = 3
MAX_COMPARED = 4
SEVERITY = ("critical", "warning", "info", "good")

# Rule thresholds. They are review prompts, not statistical tests.
MISSING_WARN = 0.05
OUTLIER_WARN = 0.01
SKEW = 0.3
SMALL = 30
STRONG = 0.7
SCREEN = 0.3
REDUNDANT = 0.98
SHIFT = 0.10
ALPHA = 0.05


class Diagnose(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    rev: int = Field(gt=0, le=2**63 - 1)
    engine: Literal["R", "Python"]
    job: str = Field(pattern=r"^[a-zA-Z0-9-]{8,64}$")


def _usable(col):
    return not smart.ID_NAME.search(col["name"])


def environment(table, quality):
    """Columns as an RStudio-style environment list. Values come from the profile."""
    rows = quality["count"]
    items = []
    for i, col in enumerate(quality["columns"]):
        item = {
            "index": i,
            "name": col["name"],
            "kind": col["kind"],
            "valid": rows - col["missing"],
            "missing": col["missing"],
            "bad": col["bad"],
            "unique": col["unique"],
            "outliers": col["outliers"],
            "identifier": not _usable(col),
        }
        dist = col.get("distribution")
        if col["kind"] == "number" and dist:
            item.update(
                mean=col["mean"],
                median=dist["median"],
                min=dist["min"],
                max=dist["max"],
                p95=dist["p95"],
            )
        items.append(item)
    return items


def health(quality, measures):
    """A transparent 0-100 data readiness score with its deductions."""
    rows, cols = quality["count"], len(quality["columns"])
    cells = max(rows * cols, 1)
    bad = sum(c["bad"] for c in quality["columns"])
    numeric = [c for c in quality["columns"] if c["kind"] == "number"]
    valid = sum(rows - c["missing"] for c in numeric) or 1
    outliers = sum(c["outliers"] for c in numeric)
    # A fixed deduction whenever an issue exists, plus a share-based part.
    parts = [
        ("format", min(40.0, (10 + 400 * bad / cells) if bad else 0)),
        ("missing", min(25.0, (3 + 100 * quality["missing"] / cells) if quality["missing"] else 0)),
        ("duplicates", min(15.0, (5 + 100 * quality["duplicates"] / max(rows, 1)) if quality["duplicates"] else 0)),
        ("outliers", min(10.0, (2 + 50 * outliers / valid) if outliers else 0)),
        ("sample", 10.0 if rows < SMALL else 0.0),
    ]
    if not measures:
        parts.append(("measures", 10.0))
    deductions = [{"code": code, "points": round(p, 1)} for code, p in parts if p > 0]
    score = max(0, round(100 - sum(p for _, p in parts)))
    return {"score": score, "deductions": deductions}


async def _engine(table, spec, cancel):
    try:
        result = await compute(table, spec, cancel)
    except ValueError as exc:
        if str(exc) == "cancelled":
            raise
        return None
    require(not cancel.is_set(), "cancelled")
    return {
        key: result[key]
        for key in (
            "engine",
            "version",
            "library",
            "n",
            "excluded",
            "issues",
            "metrics",
            "points",
            "counts",
        )
    } | {"method": spec.method, "columns": [spec.x] + ([spec.y] if spec.method != "summary" else [])}


def _ranks(values):
    order = sorted(range(len(values)), key=values.__getitem__)
    ranks = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        for k in range(i, j + 1):
            ranks[order[k]] = (i + j) / 2 + 1
        i = j + 1
    return ranks


def spearman(pairs):
    """Rank correlation with average ranks for ties. Resistant to single extremes."""
    xs, ys = zip(*pairs)
    return smart._correlation(list(zip(_ranks(list(xs)), _ranks(list(ys)))))


def _finding(code, severity, area, columns, evidence, solution, ai=None):
    return {
        "code": code,
        "severity": severity,
        "area": area,
        "columns": columns,
        "evidence": evidence,
        "solution": solution,
        "signal": ai,
    }


async def diagnose(table, quality, req, cancel):
    columns = quality["columns"]
    rows = quality["count"]
    findings = []
    runs = []

    # Data quality, straight from the full-table profile.
    for i, col in enumerate(columns):
        valid = rows - col["missing"]
        if col["bad"]:
            findings.append(
                _finding("format", "critical", "quality", [i],
                         {"bad": col["bad"], "valid": valid}, "fixFormat", "dxFormat")
            )
        if col["missing"]:
            share = col["missing"] / max(rows, 1)
            findings.append(
                _finding("missing", "warning" if share >= MISSING_WARN else "info",
                         "quality", [i], {"missing": col["missing"], "share": share},
                         "fillMissing", "dxMissing")
            )
    if quality["duplicates"]:
        findings.append(
            _finding("duplicates", "warning", "quality", [],
                     {"duplicates": quality["duplicates"], "rows": rows}, "dedupe", "dxDuplicate")
        )

    measures = [
        i for i, c in enumerate(columns)
        if c["kind"] == "number" and c.get("distribution") and _usable(c)
    ][:MAX_MEASURES]
    mapping = table.get("network") or {}
    primary = next(
        (mapping[k] for k in ("rx", "tx") if mapping.get(k, -1) in measures),
        measures[0] if measures else None,
    )

    summaries = {}
    for i in measures:
        run = await _engine(table, Spec(method="summary", engine=req.engine, x=i), cancel)
        if not run:
            continue
        runs.append(run)
        summaries[i] = run
        m, col = run["metrics"], columns[i]
        if m["min"] == m["max"]:
            findings.append(_finding("constant", "info", "distribution", [i],
                                     {"value": m["min"], "n": run["n"]}, "dropConstant", "dxConstant"))
            continue
        if col["outliers"]:
            share = col["outliers"] / max(run["n"], 1)
            findings.append(_finding(
                "outliers", "warning" if share >= OUTLIER_WARN else "info", "distribution", [i],
                {"outliers": col["outliers"], "share": share, "q1": m["q1"], "q3": m["q3"], "max": m["max"], "min": m["min"]},
                "reviewOutliers", "dxOutlier"))
        if m["sd"] and abs(m["mean"] - m["median"]) / m["sd"] >= SKEW:
            findings.append(_finding(
                "skew", "info", "distribution", [i],
                {"mean": m["mean"], "median": m["median"], "sd": m["sd"]}, "useMedian", "dxSkew"))
        if run["n"] < SMALL:
            findings.append(_finding("small", "warning", "distribution", [i],
                                     {"n": run["n"]}, "collectMore", "dxSmall"))

    # Screen every numeric pair in-process, then let the engine test the strongest.
    screen = []
    for a, b in combinations([i for i in summaries if summaries[i]["metrics"]["sd"]], 2):
        pairs = [
            (x, y) for row in table["rows"]
            if (x := data.number(row[a])) is not None and (y := data.number(row[b])) is not None
        ]
        if len(pairs) >= 10 and (r := smart._correlation(pairs)) is not None:
            screen.append({"x": a, "y": b, "n": len(pairs), "r": r, "rho": spearman(pairs)})
    screen.sort(key=lambda item: abs(item["r"]), reverse=True)
    if screen:
        runs.append({"method": "screen", "engine": "Data Studio", "pairs": screen[:12]})
    for pair in screen:
        # A strong rank relation hidden from Pearson r points at a few extreme rows.
        if pair["rho"] is not None and abs(pair["rho"]) >= STRONG and abs(pair["r"]) < SCREEN:
            findings.append(_finding("masked", "warning", "relation", [pair["x"], pair["y"]],
                                     {"r": pair["r"], "rho": pair["rho"], "n": pair["n"]},
                                     "reviewOutliers", "dxMasked"))
    for pair in [p for p in screen if abs(p["r"]) >= SCREEN][:MAX_RELATIONS]:
        run = await _engine(table, Spec(method="correlation", engine=req.engine, x=pair["x"], y=pair["y"]), cancel)
        if not run:
            continue
        runs.append(run)
        m = run["metrics"]
        evidence = {"r": m["r"], "p": m["p"], "low": m["low"], "high": m["high"], "n": run["n"]}
        if abs(m["r"]) >= REDUNDANT:
            findings.append(_finding("redundant", "warning", "relation", [pair["x"], pair["y"]],
                                     evidence, "dropRedundant", "dxRedundant"))
        elif abs(m["r"]) >= STRONG and m["p"] is not None and m["p"] < ALPHA:
            findings.append(_finding("relation", "info", "relation", [pair["x"], pair["y"]],
                                     evidence, "regression", "dxRelation"))
            # The slope lets the plain-language readout say how much one moves with the other.
            slope = await _engine(table, Spec(method="regression", engine=req.engine, x=pair["x"], y=pair["y"]), cancel)
            if slope:
                runs.append(slope)
        elif m["p"] is not None and m["p"] < ALPHA:
            findings.append(_finding("relationWeak", "info", "relation", [pair["x"], pair["y"]],
                                     evidence, "scatter", None))

    date_col = next((i for i, c in enumerate(columns) if c["kind"] == "date" and _usable(c)), None)
    group_col = next(
        (i for i, c in enumerate(columns)
         if c["kind"] == "category" and 2 <= c["unique"] <= 25 and _usable(c)),
        None,
    )
    compared = ([primary] if primary is not None else []) + [i for i in summaries if i != primary]
    compared = [i for i in compared if i in summaries and summaries[i]["metrics"]["sd"]][:MAX_COMPARED]
    flat, imbalance = [], None
    for x in compared:
        valued = [(row, v) for row in table["rows"] if (v := data.number(row[x])) is not None]
        if date_col is not None and (split := smart._split(valued, date_col)):
            early, late = split["early"]["mean"], split["late"]["mean"]
            if early:
                change = (late - early) / abs(early)
                runs.append({"method": "trend", "engine": "Data Studio", "columns": [x, date_col], **split, "change": change})
                if abs(change) >= SHIFT:
                    findings.append(_finding(
                        "trend", "warning", "trend", [x, date_col],
                        {"early": early, "late": late, "change": change,
                         "earlyStart": split["early"]["start"], "earlyEnd": split["early"]["end"],
                         "lateStart": split["late"]["start"], "lateEnd": split["late"]["end"]},
                        "watchTrend", "dxTrendUp" if change > 0 else "dxTrendDown"))
        if group_col is None:
            continue
        run = await _engine(table, Spec(method="anova", engine=req.engine, x=x, y=group_col), cancel)
        if not run:
            continue
        runs.append(run)
        m = run["metrics"]
        counts = dict(run["counts"])
        evidence = {"f": m["f"], "p": m["p"], "eta": m["eta"], "groups": len(counts),
                    "minN": min(counts.values()), "maxN": max(counts.values())}
        if m["p"] is not None and m["p"] < ALPHA:
            findings.append(_finding("groups", "info", "groups", [x, group_col],
                                     evidence, "compareGroups", "dxGroups"))
        else:
            flat.append((x, evidence))
        if "balance" in run["issues"]:
            imbalance = evidence
    if flat and not any(f["code"] == "groups" for f in findings):
        x, evidence = flat[0]
        findings.append(_finding("groupsFlat", "good", "groups", [x, group_col],
                                 evidence, "keepGroups", "dxGroupsFlat"))
    if imbalance:
        findings.append(_finding("imbalance", "warning", "groups", [group_col],
                                 imbalance, "balanceGroups", "dxImbalance"))

    hours = quality.get("hours")
    if mapping and hours:
        for key in ("rx", "tx"):
            series = hours.get(key)
            if series and series.count(max(series)) == 1:
                mean = sum(series) / len(series)
                peak = max(series)
                if mean and peak / mean >= 1.5:
                    findings.append(_finding(
                        "peakHour", "info", "network", [mapping[key]],
                        {"hour": series.index(peak), "peak": peak, "mean": mean, "days": hours["days"], "direction": key},
                        "capacity", "dxPeak"))
    if mapping:
        findings.append(_finding("capacityPending", "info", "network",
                                 [mapping[k] for k in ("rx", "tx") if mapping.get(k, -1) >= 0],
                                 {}, "capacity", None))

    if not any(f["area"] == "quality" for f in findings):
        findings.append(_finding("clean", "good", "quality", [],
                                 {"rows": rows, "columns": len(columns)}, "keepVersion", "dxClean"))

    findings.sort(key=lambda f: SEVERITY.index(f["severity"]))
    return {
        "rev": req.rev,
        "engine": req.engine,
        "rows": rows,
        "health": health(quality, measures),
        "environment": environment(table, quality),
        "runs": runs,
        "findings": findings,
        "plan": plan(findings, bool(mapping)),
        "network": sorted({mapping[k] for k in ("rx", "tx") if isinstance(mapping.get(k), int) and mapping[k] >= 0}),
        "thresholds": {
            "missing": MISSING_WARN, "outliers": OUTLIER_WARN, "skew": SKEW, "small": SMALL,
            "strong": STRONG, "screen": SCREEN, "redundant": REDUNDANT, "shift": SHIFT, "alpha": ALPHA,
        },
    }


PHASES = {
    "fixFormat": "now", "fillMissing": "now", "dedupe": "now",
    "reviewOutliers": "verify", "dropConstant": "verify", "collectMore": "verify",
    "dropRedundant": "verify", "balanceGroups": "verify",
    "regression": "analyze", "compareGroups": "analyze", "watchTrend": "analyze",
    "useMedian": "analyze", "capacity": "analyze", "scatter": "analyze",
}


def plan(findings, network):
    """Order solutions into phases. One step per solution and column set."""
    steps, seen = [], set()
    for f in findings:
        phase = PHASES.get(f["solution"])
        key = (f["solution"], tuple(f["columns"]))
        if not phase or key in seen:
            continue
        seen.add(key)
        steps.append({"phase": phase, "code": f["solution"], "columns": f["columns"], "from": f["code"]})
    steps.append({"phase": "operate", "code": "saveReport", "columns": [], "from": None})
    steps.append({"phase": "operate", "code": "rediagnose", "columns": [], "from": None})
    if network:
        steps.append({"phase": "operate", "code": "monthly", "columns": [], "from": None})
    order = ("now", "verify", "analyze", "operate")
    steps.sort(key=lambda s: order.index(s["phase"]))
    return steps


def load(c, pid, rev):
    require(store.project(c, pid)["head"] == rev, "stale")
    snapshot = store.revision(c, pid, rev)
    table = json.loads(snapshot["data"])
    return table, insights.current_profile(snapshot, table)


def finite(value):
    """Reject NaN and infinity anywhere in the response."""
    if isinstance(value, float):
        require(math.isfinite(value), "engine")
    elif isinstance(value, dict):
        for item in value.values():
            finite(item)
    elif isinstance(value, list):
        for item in value:
            finite(item)
    return value
