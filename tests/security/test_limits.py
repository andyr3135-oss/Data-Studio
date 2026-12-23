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


def rewrite(change):
    wb = Workbook()
    wb.active.append(["a", "b"])
    wb.active.append(["=1+1", 2])
    raw, out = io.BytesIO(), io.BytesIO()
    wb.save(raw)
    with zipfile.ZipFile(raw) as src, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for name in src.namelist():
            z.writestr(*change(name, src.read(name)))
    return out.getvalue()


@pytest.mark.parametrize("number", [b"60000", b"2000000000", b"2e9", b"nan", b"-5"])
def test_row_number_is_bounded(number):
    # A 5 KB file with one distant row made openpyxl produce every row before it.
    def change(name, body):
        body = body.replace(b"<f>1+1</f>", b"").replace(b'<row r="1"', b'<row r="' + number + b'"')
        return name, body

    with pytest.raises(ValueError, match="size"):
        data.parse(rewrite(change), "x.xlsx")


def test_sheet_part_with_another_extension():
    def change(name, body):
        return name.replace("sheet1.xml", "sheet1.dat"), body.replace(b"sheet1.xml", b"sheet1.dat")

    with pytest.raises(ValueError, match="unsafe"):
        data.parse(rewrite(change), "x.xlsx")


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
