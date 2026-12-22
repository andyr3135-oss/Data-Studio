"""Run explicitly with pytest on the development host with Node and both engines."""

import json
import subprocess
from pathlib import Path

import pytest

from tests.e2e.portfolio_screens import REPORTS, check_report, fixture
from tests.integration.test_app import client


def render(data=None):
    result = subprocess.run(
        ["node", Path(__file__).with_suffix(".mjs")],
        input=json.dumps(data),
        capture_output=True,
        encoding="utf-8",
        check=True,
        timeout=30,
    )
    return json.loads(result.stdout)


def single(c, engine):
    project = c.post("/api/projects", json={"name": "Synthetic sample"}).json()
    path = f"/api/projects/{project['id']}"
    files = {"file": ("traffic-14d.csv", fixture())}
    mapping = c.post(path + "/import", files=files).json()["network"]["mapping"]
    data = {"mode": "replace", "options": json.dumps({"network": mapping})}
    rev = c.post(path + "/import", files=files, data=data).json()["rev"]
    spec = {
        "method": "capacity",
        "engine": engine,
        "x": mapping["rx"],
        "unit": mapping["rxUnit"],
        "time": mapping["time"],
    }
    job = {"job": "report-test", "rev": rev, "spec": spec}
    record = c.post(path + "/run", json=job).json()
    result = record["result"]
    assert result["engine"] == engine
    assert result["n"] == 336 and result["metrics"]["p95"] == 871
    assert [d["eventCount"] for d in result["traffic"]["directions"]] == [10, 4]
    return record


def monthly(c, engine, samples):
    path = "/api/lines/import"
    links = []
    for limit, files in zip((100, 500, 1000), samples, strict=True):
        months = []
        for csv in files:
            payload = {"file": ("month.csv", csv.encode("utf-8-sig"))}
            mapping = c.post(path, files=payload).json()["network"]["mapping"]
            options = {
                "job": "report-month",
                "mapping": mapping,
                "engine": engine,
                "limit": limit,
                "target": 80,
            }
            result = c.post(path, files=payload, data={"options": json.dumps(options)})
            result.raise_for_status()
            months.extend(result.json())
        assert [m["month"] for m in months] == ["2026-01", "2026-02"]
        links.append({"name": f"Demo {limit}", "limit": limit, "months": months})
    assert links[1]["months"][1]["rx"]["p95"] == 435
    return links


@pytest.mark.parametrize("engine", ["Python", "R"])
def test_rendered_reports(tmp_path, engine):
    with client(tmp_path) as c:
        data = {"record": single(c, engine), "links": monthly(c, engine, render())}
    documents = render(data)
    assert set(documents) == {"ko", "en"}
    for lang, outputs in documents.items():
        assert outputs.keys() == REPORTS.keys()
        for name, html in outputs.items():
            check_report(html, "dummy-session", name, lang)
