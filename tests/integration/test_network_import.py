import json

import pytest

from apps.backend.data import export
from tests.integration.test_app import client

ROWS = [
    ["회선 번호", "측정 시각", "수신 트래픽 (Gbps)", "TX [MB/s]"],
    [12, "2026-05-12 10:00", 0.2, 2],
    [12, "2026-05-12 10:05", 0.4, 5],
]
MAPPING = {"time": 1, "rx": 2, "tx": 3, "rxUnit": "Gbps", "txUnit": "MB/s"}
PATH = "/api/projects/1"


def upload(c, raw, mapping=None, mode="replace", rev=0, ext="csv"):
    return c.post(
        PATH + "/import",
        files={"file": ("회선." + ext, raw)},
        data={"options": json.dumps({"network": mapping}), "mode": mode, "rev": rev},
    )


@pytest.mark.parametrize("ext", ["csv", "xlsx"])
def test_preview_reopen_and_calculate(tmp_path, ext):
    c = client(tmp_path)
    c.post("/api/projects", json={"name": "회선"})
    raw = export(ROWS, ext)
    if ext == "csv":
        raw = raw.decode("utf-8-sig").encode("cp949")
    preview = upload(c, raw, mode="preview", ext=ext).json()
    assert preview["network"]["mapping"] == MAPPING
    assert c.get(PATH).json()["head"] == 0
    rev = upload(c, raw, MAPPING, ext=ext).json()["rev"]
    c = client(tmp_path)
    project = c.get(PATH).json()
    assert project["network"] == MAPPING
    assert project["rows"][1][1][2] == "0.4"
    for key, peak in [("rx", 400), ("tx", 40)]:
        for engine in ["R", "Python"]:
            spec = {
                "method": "capacity",
                "engine": engine,
                "x": MAPPING[key],
                "unit": MAPPING[key + "Unit"],
                "time": MAPPING["time"],
            }
            run = c.post(
                PATH + "/run", json={"job": "testnetwork", "rev": rev, "spec": spec}
            )
            assert run.json()["result"]["metrics"]["peak"] == peak


def test_validation_mapping_and_revisions(tmp_path):
    c = client(tmp_path)
    c.post("/api/projects", json={"name": "회선"})
    raw = export(ROWS, "csv")
    for bad in [
        {"rx": 1},
        {"rx": 3},
        {"rx": 99},
        {"time": 0},
        {"rxUnit": ""},
        {"rxUnit": "GB/s"},
        {"time": True},
        {"extra": 1},
    ]:
        assert upload(c, raw, {**MAPPING, **bad}).status_code == 400
    assert c.get(PATH).json()["head"] == 0
    manual = {**MAPPING, "rxUnit": "Mbps"}
    rev = upload(c, raw, manual).json()["rev"]
    assert upload(c, raw, MAPPING, "append", rev).json()["error"] == "networkappend"
    rev = upload(c, raw, manual, "append", rev).json()["rev"]
    assert c.get(PATH).json()["network"] == manual

    def edit(action, col=0):
        head = c.get(PATH).json()["head"]
        assert c.post(
            PATH + "/edit", json={"kind": action, "col": col, "rev": head}
        ).is_success
        return c.get(PATH).json()["network"]

    assert edit("dropCol") == {**manual, "time": 0, "rx": 1, "tx": 2}
    assert edit("dropCol", 1) == {
        "time": 0,
        "rx": -1,
        "rxUnit": "",
        "tx": 1,
        "txUnit": "MB/s",
    }
    assert edit("dropCol", 1) is None
    assert edit("undo")["tx"] == 1
    assert edit("redo") is None
    assert edit("undo")["tx"] == 1
    assert edit("normalize", 1) is None
    head = c.get(PATH).json()["head"]
    assert upload(c, raw, None, "replace", head).is_success
    assert c.get(PATH).json()["network"] is None


def test_traffic_history_and_export(tmp_path):
    from io import BytesIO

    from openpyxl import load_workbook

    c = client(tmp_path)
    c.post("/api/projects", json={"name": "회선"})
    rev = upload(c, export(ROWS, "csv"), MAPPING).json()["rev"]
    assert c.get(PATH).json()["trafficPatterns"]
    spec = {
        "method": "capacity",
        "x": 2,
        "time": 1,
        "unit": "Gbps",
        "limit": 400,
        "target": 80,
        "engine": "Python",
    }
    job = {"job": "patterns01", "rev": rev, "spec": spec}
    saved = c.post(PATH + "/run", json=job).json()
    assert saved["result"]["traffic"]["directions"][0]["eventCount"] == 1
    c = client(tmp_path)
    history = c.get(PATH).json()["history"]
    assert history[0]["result"] == saved["result"]
    url = PATH + "/export?result=" + str(saved["id"])
    book = load_workbook(BytesIO(c.get(url).content))
    rows = list(book.active.values)
    assert [r[1] for r in rows if r[0] == "Direction"] == ["rx", "tx"]
    assert any(r[:3] == ("Above-target runs", 1, "Longest 20") for r in rows)
    csv = c.get(url + "&fmt=csv").content.decode("utf-8-sig")
    assert "2026-05-12 10:05:00" in csv and "Direction,tx" in csv
    assert c.post(PATH + "/run", json=job).json()["result"] == saved["result"]
