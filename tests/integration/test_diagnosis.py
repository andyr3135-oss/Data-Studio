"""Whole-table review: engine-backed findings, rule thresholds and model boundary."""

import math
import random

import pytest

from apps.backend import diagnosis, smart
from apps.backend.analysis import RSCRIPT
from tests.integration.test_app import client


def sample_csv(rows=120, seed=7, outlier=False):
    """Synthetic sales log with a format error, a blank, a duplicate, an outlier,
    a strongly related pair, a later rise and clearly different regions."""
    rng = random.Random(seed)
    lines = ["주문일,지역,방문자,매출,고객번호"]
    for i in range(rows):
        day = f"2026-{1 + i * 6 // rows:02}-{1 + i % 28:02}"
        region = ("서울", "부산", "대전")[i % 3]
        visitors = 100 + i + rng.randint(-5, 5)
        sales = visitors * 3 + {"서울": 60, "부산": 0, "대전": -40}[region] + rng.randint(-4, 4)
        lines.append(f"{day},{region},{visitors},{sales},{10000 + i}")
    lines[5] = lines[5].replace(lines[5].split(",")[3], "삼백", 1)
    lines[9] = ",".join(lines[9].split(",")[:2] + ["", *lines[9].split(",")[3:]])
    lines.append(lines[20])
    if outlier:
        lines[40] = ",".join(lines[40].split(",")[:3] + ["99999", lines[40].split(",")[4]])
    return "\n".join(lines).encode()


def project(c, raw):
    c.post("/api/projects", json={"name": "진단"})
    url = "/api/projects/1"
    files = {"file": ("자료.csv", raw)}
    c.post(url + "/import", files=files)
    c.post(url + "/import", files=files, data={"mode": "replace"})
    return url, c.get(url).json()["head"]


def review(c, url, rev, engine="Python"):
    response = c.post(url + "/diagnose", json={"rev": rev, "engine": engine, "job": "diagnose-01"})
    assert response.is_success, response.text
    return response.json()


def codes(result):
    return {f["code"] for f in result["findings"]}


def test_review_finds_quality_distribution_relation_trend_and_groups(tmp_path):
    c = client(tmp_path)
    url, rev = project(c, sample_csv())
    result = review(c, url, rev)
    found = codes(result)
    assert {"format", "missing", "duplicates", "relation", "trend", "groups"} <= found
    assert result["findings"][0]["severity"] == "critical"
    # The identifier column is profiled but never analyzed.
    ident = [e for e in result["environment"] if e["name"] == "고객번호"][0]
    assert ident["identifier"]
    assert all(4 not in run.get("columns", []) for run in result["runs"])
    summaries = [r for r in result["runs"] if r["method"] == "summary"]
    assert {r["columns"][0] for r in summaries} == {2, 3}
    assert all(r["engine"] == "Python" and r["version"] for r in summaries)
    relation = next(f for f in result["findings"] if f["code"] == "relation")
    assert relation["columns"] == [2, 3] and relation["evidence"]["r"] > 0.7
    slope = next(r for r in result["runs"] if r["method"] == "regression")
    assert slope["columns"] == [2, 3] and slope["metrics"]["slope"] > 0 and slope["metrics"]["r2"] > 0.49
    assert result["network"] == []
    group = next(f for f in result["findings"] if f["code"] == "groups")
    assert group["evidence"]["groups"] == 3 and group["evidence"]["p"] < 0.05
    phases = [s["phase"] for s in result["plan"]]
    assert phases == sorted(phases, key=("now", "verify", "analyze", "operate").index)
    assert {"fixFormat", "fillMissing", "dedupe", "regression", "compareGroups", "watchTrend"} <= {
        s["code"] for s in result["plan"]
    }
    score = result["health"]
    assert 0 <= score["score"] < 100 and {d["code"] for d in score["deductions"]} >= {"format", "missing", "duplicates"}


def test_single_extreme_value_hides_the_relation(tmp_path):
    c = client(tmp_path)
    url, rev = project(c, sample_csv(outlier=True))
    result = review(c, url, rev)
    masked = next(f for f in result["findings"] if f["code"] == "masked")
    assert abs(masked["evidence"]["r"]) < 0.3 and masked["evidence"]["rho"] > 0.9
    assert "outliers" in codes(result) and "relation" not in codes(result)
    assert result["health"]["score"] < 80
    assert any(s["code"] == "reviewOutliers" and s["from"] == "masked" for s in result["plan"])


def test_clean_table_and_small_sample(tmp_path):
    c = client(tmp_path)
    raw = "값,무게\n" + "\n".join(f"{i},{(i * 7) % 5}" for i in range(1, 13))
    url, rev = project(c, raw.encode())
    result = review(c, url, rev)
    assert "clean" in codes(result) and "small" in codes(result)
    assert result["health"]["score"] == 90


@pytest.mark.skipif(not RSCRIPT, reason="R is not installed")
def test_r_and_python_reviews_agree(tmp_path):
    c = client(tmp_path)
    url, rev = project(c, sample_csv())
    py, r = review(c, url, rev), review(c, url, rev, "R")
    assert codes(py) == codes(r)
    for a, b in zip(py["runs"], r["runs"]):
        assert a["method"] == b["method"]
        for key, value in (a.get("metrics") or {}).items():
            other = b["metrics"][key]
            if value is None or other is None:
                assert value == other
            else:
                assert math.isclose(value, other, rel_tol=1e-7, abs_tol=1e-9), (a["method"], key)


def test_stale_revision_and_busy_rules(tmp_path):
    c = client(tmp_path)
    url, rev = project(c, sample_csv())
    assert c.post(url + "/diagnose", json={"rev": rev + 5, "engine": "Python", "job": "diagnose-02"}).status_code == 400
    assert c.post(url + "/diagnose", json={"rev": rev, "engine": "SAS", "job": "diagnose-03"}).status_code == 422
    assert c.post(url + "/diagnose", json={"rev": rev, "engine": "Python", "job": "x"}).status_code == 422


def test_model_statements_carry_no_figures_or_names():
    codes = [c for c in smart.SIGNALS if c.startswith(("dx", "bz"))]
    assert {"bzGrowth", "bzDecline", "bzBest", "bzGap", "bzConcentration", "bzVolatile", "bzLever", "bzDrag"} <= set(codes)
    for finding_code in codes:
        ko, en = smart.SIGNALS[finding_code]
        assert not any(ch.isnumeric() for ch in ko + en)
    signals = {f for f in diagnosis.PHASES} | {"saveReport", "rediagnose", "monthly"}
    assert "fixFormat" in signals
    brief = smart.Brief(signals=["dxFormat", "dxOutlier"], language="ko", project=1, rev=1)
    assert brief.observations()["observations"][0] == smart.SIGNALS["dxFormat"][0]
