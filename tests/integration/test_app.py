from fastapi.testclient import TestClient
from apps.backend.main import create
from apps.backend.data import export
import io
from openpyxl import load_workbook

ORIGIN = "http://127.0.0.1:8765"


def client(path):
    c = TestClient(
        create(path, 8765, "local"),
        base_url=ORIGIN,
        headers={"origin": ORIGIN, "x-studio": "1"},
    )
    assert c.get("/api/projects").status_code == 401
    assert c.post("/api/connect", json={"key": "local"}).is_success
    return c


def test_all(tmp_path):
    c = client(tmp_path)
    c.post("/api/projects", json={"name": "업무 분석"})
    url = "/api/projects/1"
    for ext, raw in [
        ("csv", "지연,방향\n1,서울\n,부산\n3,인천".encode("cp949")),
        (
            "xlsx",
            export([["지연", "방향"], [1, "서울"], ["", "부산"], [3, "인천"]], "xlsx"),
        ),
    ]:
        f = {"file": ("자료." + ext, raw)}
        info = c.post(url + "/import", files=f).json()
        assert info["quality"]["missing"] == 1
        rev = c.get(url).json()["head"]
        assert c.post(
            url + "/import", files=f, data={"mode": "replace", "rev": rev}
        ).is_success

    def action(k, **kw):
        return c.post(
            url + "/edit", json=dict(rev=c.get(url).json()["head"], kind=k, **kw)
        )

    assert action("edit", value="7").is_success
    assert action("mean").is_success
    assert action("undo").is_success
    assert c.get(url).json()["quality"]["missing"] == 1
    assert action("redo").is_success
    assert c.post(url + "/edit", json=dict(kind="addRow", rev=1)).status_code == 400
    spec = dict(
        rev=c.get(url).json()["head"],
        spec=dict(x=0, method="summary"),
        job="test123456",
    )
    a = c.post(url + "/run", json=spec).json()
    assert a["result"]["metrics"]["mean"] == 5
    c = client(tmp_path)
    assert c.get(url).json()["history"][0]["result"] == a["result"]
    assert c.post(url + "/run", json=spec).json()["result"] == a["result"]
    book = load_workbook(io.BytesIO(c.get(url + "/export?result=1").content))
    assert ("mean", 5) in [row[:2] for row in book.active.values]
    assert "서울" in c.get(url + "/export?fmt=csv").content.decode("utf-8-sig")
    assert c.delete(url).is_success
    assert not c.get("/api/projects").json()["projects"]
