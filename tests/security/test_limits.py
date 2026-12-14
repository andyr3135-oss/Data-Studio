import io, zipfile, asyncio
import pytest
from apps.backend import data
from apps.backend.analysis import compute, Spec
from tests.integration.test_app import client
from openpyxl import Workbook


def test_boundary(tmp_path):
    c = client(tmp_path)
    for h in (
        {"origin": "https://example.com"},
        {"x-studio": ""},
        {"host": "evil.test"},
    ):
        assert c.post("/api/projects", headers=h, json={"name": "x"}).status_code == 403
    assert c.post("/api/projects", json={"name": "x", "id": "x"}).status_code == 422
    assert c.post("/api/projects", content=b"X" * 501000).status_code == 413


def test_unsafe():
    assert data.safe(" =2+2").startswith("'")
    assert data.safe("-3") == "-3"
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        z.writestr("../sheet.xml", "bad")
    with pytest.raises(ValueError):
        data.parse(b.getvalue(), "x.xlsx")
    wb = Workbook()
    wb.active["A1"] = "=3+5"
    b = io.BytesIO()
    wb.save(b)
    with pytest.raises(ValueError, match="formula"):
        data.parse(b.getvalue(), "x.xlsx")


def test_cancel():
    async def run():
        e = asyncio.Event()
        e.set()
        await compute(
            dict(cols=["x"], rows=[["1"]]),
            Spec(method="summary", x=0, engine="Python"),
            e,
        )

    with pytest.raises(ValueError, match="cancelled"):
        asyncio.run(run())
