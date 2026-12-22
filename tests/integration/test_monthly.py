import json

import pytest

from apps.backend.data import export
from tests.integration.test_app import client

PATH = "/api/lines/import"


@pytest.mark.parametrize("engine,ext", [("Python", "csv"), ("R", "xlsx")])
def test_monthly(tmp_path, engine, ext):
    c = client(tmp_path)
    rows = [["시각", "수신 (Gbps)", "TX [MB/s]"],
            ["2026-01-01 01:00", "0.4", "2"], ["2025-12-01 10:00", "0.1", "3"],
            ["2026-01-01 00:00", "0.2", "1"], ["2025-12-01 11:00", "0.1", "4"]]
    raw = export(rows, ext) if ext == "xlsx" else "\n".join(",".join(r) for r in rows).encode("cp949")
    files = {"file": ("wrong-2024-05." + ext, raw)}
    mapping = c.post(PATH, files=files).json()["network"]["mapping"]
    opts = dict(engine=engine, limit=400, target=80, mapping=mapping, job="month-01")
    res = c.post(PATH, files=files, data={"options": json.dumps(opts)})
    dec, jan = res.json()
    assert [dec["month"], jan["month"]] == ["2025-12", "2026-01"]
    assert jan["rx"]["peak"] == 400 and jan["rx"]["p95"] == pytest.approx(390)
    assert jan["tx"]["peak"] == 16 and jan["rx"]["above"] == 1
    assert dec["tx"]["peak"] == 32 and c.get("/api/projects").json()["projects"] == []


def test_duplicate_time(tmp_path):
    c = client(tmp_path)
    files = {"file": ("line.csv", b"time,rx Mbps\n2026-01-01,1\n2026-01-01,2")}
    opts = dict(engine="Python", limit=400, target=80, job="month-02",
                mapping=dict(time=0, rx=1, rxUnit="Mbps"))
    res = c.post(PATH, files=files, data={"options": json.dumps(opts)})
    assert res.json() == {"error": "duplicateTime"}
