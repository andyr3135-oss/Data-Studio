import asyncio
import pytest
from apps.backend.analysis import Spec, compute, prepare

TABLE = dict(
    cols=["측정", "비교", "그룹"],
    rows=[
        [str(x), str(y), g]
        for x, y, g in [
            (1, 2, "서울"),
            (2, 5, "부산"),
            (3, 4, "부산"),
            (4, 7, "서울"),
            (6, 6, "부산"),
            (9, 11, "서울"),
            ("", 2, "서울"),
        ]
    ],
)


@pytest.mark.parametrize(
    "method",
    [
        "summary",
        "correlation",
        "regression",
        "welch",
        "onesample",
        "paired",
        "anova",
        "capacity",
    ],
)
def test_match(method):
    async def run(engine):
        spec = Spec(
            method=method,
            x=0,
            y=2 if method in ("anova", "welch") else 1,
            engine=engine,
            limit=7,
        )
        return await compute(TABLE, spec, asyncio.Event())

    a, b = [asyncio.run(run(engine)) for engine in ("R", "Python")]
    assert a["n"] == 6 and a["excluded"] == 1
    assert a["metrics"] == pytest.approx(b["metrics"], rel=1e-7, abs=1e-9)
    if method == "capacity":
        assert a["metrics"]["p95"] == 8.25 and a["metrics"]["above"] == 1
    if method == "summary":
        assert a["metrics"]["mean"] == pytest.approx(25 / 6)


def test_reject():
    for rows in ([["1"]], [["2"], ["2"]]):
        with pytest.raises(ValueError):
            prepare(dict(cols=["x"], rows=rows), Spec(method="onesample", x=0))


def test_public_iris():
    import subprocess, json
    from apps.backend.analysis import RSCRIPT
    from apps.backend.data import parse

    def r(code):
        return subprocess.check_output([RSCRIPT, "--vanilla", "-e", code])

    table, _ = parse(r("write.csv(datasets::iris, row.names=FALSE)"), "iris.csv")
    reference = json.loads(
        r(
            'library(jsonlite); cat(toJSON(unname(summary(aov(Sepal.Length~Species, data=datasets::iris))[[1]][1,"F value"]),digits=NA))'
        )
    )[0]
    assert reference == pytest.approx(119.2645, abs=1e-4)
    for engine in ("R", "Python"):
        s = Spec(method="anova", engine=engine, x=0, y=4)
        out = asyncio.run(compute(table, s, asyncio.Event()))
        assert out["n"] == 150
        assert out["metrics"]["f"] == pytest.approx(reference, rel=1e-7)


def test_capacity_spacing():
    t = dict(
        cols=["시각", "수신"],
        rows=[["2026-01-01", "0.4"], ["bad", "0.95"], ["2026-01-03", "1.2"]],
    )
    s = Spec(
        method="capacity", engine="R", x=1, time=0, limit=1000, target=80, unit="Gbps"
    )
    out = asyncio.run(compute(t, s, asyncio.Event()))
    assert out["metrics"]["peak"] == 1200 and out["metrics"]["aboveTarget"] == 2
    assert "spacing" in out["issues"]


def test_group_sizes():
    t = dict(
        cols=["value", "group"],
        rows=[[str(i), "a" if i < 7 else "b"] for i in range(9)],
    )
    _, info = prepare(t, Spec(method="anova", x=0, y=1))
    assert "balance" in info["issues"]
