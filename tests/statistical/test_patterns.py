import asyncio
from datetime import datetime, timedelta

import pytest

from apps.backend import patterns
from apps.backend.analysis import Spec, compute


def mapped(rows):
    return {
        "cols": ["시각", "수신", "송신"],
        "network": {"time": 0, "rx": 1, "tx": 2, "rxUnit": "Gbps", "txUnit": "MB/s"},
        "rows": rows,
    }


def timed(count, start="2026-01-01 09:00"):
    return [
        str(datetime.fromisoformat(start) + timedelta(minutes=5 * i))
        for i in range(count)
    ]


def test_two_engines_different_units_and_nulls():
    rows = [
        [stamp, rx, tx]
        for stamp, rx, tx in zip(
            timed(6),
            ["0.8", "0.9", "1.1", "", "0.88", "0.85"],
            ["0", "0", "0", "100", "101", "102"],
        )
    ]
    table = mapped(rows)
    results = []
    for engine in ("Python", "R"):
        spec = Spec(
            method="capacity",
            engine=engine,
            x=2,
            time=0,
            unit="MB/s",
            limit=1000,
            target=80,
        )
        result = asyncio.run(compute(table, spec, asyncio.Event()))
        assert result["metrics"]["peak"] == 816
        assert "_rowIds" not in result
        review = result["traffic"]
        rx, tx = review["directions"]
        assert [rx["key"], tx["key"]] == ["rx", "tx"]
        assert rx["series"] == [800, 900, 1100, None, 880, 850]
        assert tx["series"] == [0, 0, 0, 800, 808, 816]
        assert rx["excluded"] == 1 and rx["trend"] is None
        assert tx["trend"]["change"] is None and tx["trend"]["last"] == 808
        assert rx["metrics"]["aboveTarget"] == 4 and rx["eventCount"] == 2
        assert rx["events"][0] == {
            "start": timed(6)[1],
            "end": timed(6)[2],
            "peak": 1100,
            "peakAt": timed(6)[2],
            "n": 2,
        }
        assert tx["eventCount"] == 1 and tx["events"][0]["n"] == 2
        assert rx["metrics"]["p99"] == pytest.approx(1092)
        assert rx["metrics"]["p90"] == pytest.approx(1020)
        results.append(review)
    for a, b in zip(results[0]["directions"], results[1]["directions"]):
        assert a["metrics"] == pytest.approx(b["metrics"], rel=1e-7, abs=1e-9)


def review(stamps, rates, time=0):
    table = mapped([[stamp, str(value), ""] for stamp, value in zip(stamps, rates)])
    spec = Spec(method="capacity", x=1, time=time, limit=100, target=80)
    return patterns.build(table, spec, [("rx", spec, dict(enumerate(rates)), {})])


def test_calendar_trends_and_repeat_hours():
    result = review(
        [
            "2026-01-31 09:00",
            "2026-02-01 09:00",
            "2026-02-02 09:00",
            "2026-02-03 09:00",
        ],
        [50, 90, 100, 110],
    )
    d = result["directions"][0]
    assert d["hourly"] == [
        {
            "hour": 9,
            "mean": 87.5,
            "peak": 110,
            "days": 4,
            "aboveDays": 3,
            "n": 4,
            "above": 3,
        }
    ]
    assert d["trend"]["change"] == pytest.approx(50)
    assert d["daily"][1]["change"] == 80
    assert d["weekly"][1]["change"] == 50
    assert d["monthly"][1]["change"] == 100


def test_gaps_and_invalid_timestamps():
    stamps = timed(5)
    result = review(stamps[:2] + stamps[3:], [90] * 4)
    d = result["directions"][0]
    assert result["timeStatus"] == "irregular" and d["trend"] is None
    assert [e["n"] for e in d["events"]] == [2, 2]
    for pair in (
        [stamps[0], stamps[0]],
        stamps[1::-1],
        ["", stamps[1]],
        [stamps[0] + "+09:00", stamps[1]],
    ):
        result = review(pair, [90, 100])
        d = result["directions"][0]
        assert result["timeStatus"] == "invalidTime" and not d["hourly"]
        assert d["eventCount"] == 2 and d["peakAt"] == "2"


def test_unclocked_odd_sample_and_zero_baseline():
    result = review([""] * 5, [0, 0, 120, 1, 2], -1)
    d = result["directions"][0]
    assert result["timeStatus"] == "rowOrder"
    assert d["trend"] == {"first": 0, "last": 1.5, "change": None, "n": 2}
    assert d["hourly"] == [] and d["daily"] == []


def test_long_series_keeps_peaks_and_limits_history():
    rates = [85 if i % 2 else 10 for i in range(50000)]
    rates[2222] = 1234
    result = review(timed(len(rates)), rates)
    d = result["directions"][0]
    assert result["sampled"] and len(result["labels"]) <= 600
    assert max(d["series"]) == 1234
    assert d["eventCount"] > 20000 and len(d["events"]) == 20
    assert len(d["daily"]) == 12
    assert sum(h["n"] for h in d["hourly"]) == len(rates)
