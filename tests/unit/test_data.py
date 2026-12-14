from types import SimpleNamespace
from io import BytesIO
import pytest
from openpyxl import Workbook
from apps.backend import data


def test_inputs():
    for sep, ext in [("\t", "tsv"), ("|", "txt"), (";", "csv")]:
        raw = ("지역" + sep + "값\r\n서울" + sep + "20\r\n대전" + sep + "10").encode(
            "euc-kr"
        )
        t, o = data.parse(raw, "측정." + ext, encoding="euc-kr")
        assert t["cols"] == ["지역", "값"] and o["sep"] == sep
    t, o = data.parse('[{"이름":"한글","x":5},{"이름":"기업"}]'.encode(), "a.json")
    assert t["rows"] == [["한글", "5"], ["기업", ""]]
    wb = Workbook()
    ws = wb.create_sheet("두 번째")
    ws.append(["한글", "수량"])
    ws.append(["서버", 5])
    f = BytesIO()
    wb.save(f)
    t, o = data.parse(f.getvalue(), "a.xlsx", sheet="두 번째")
    assert t["rows"] == [["서버", "5"]] and o["sheets"] == ["Sheet", "두 번째"]


def test_types_and_transforms():
    t = dict(cols=["a", "b"], rows=[["2", "1"], ["3", "1"], ["4", "2"], ["4", "2"]])

    def act(k, c=0, r=1, value="", find=""):
        data.mutate(t, SimpleNamespace(kind=k, col=c, row=r, value=value, find=find))

    act("type", value="category")
    assert data.profile(t)["columns"][0]["kind"] == "category"
    act("calculate", value="ratio", find="/")
    assert t["rows"][-1] == ["4", "2", "2.0"]
    act("dedup")
    assert len(t["rows"]) == 3
    act("scale")
    assert [float(r[0]) for r in t["rows"]] == [-1, 0, 1]
    act("paste", value="4\t6\n5\t7")
    assert t["rows"][-1][:2] == ["5", "7"]
    with pytest.raises(ValueError):
        act("calculate", value="danger", find="arbitrary")


def test_profile():
    t = dict(
        cols=["시간", "값"],
        rows=[[f"2026-01-0{i}", str(i)] for i in range(1, 8)]
        + [["2026-02-30", "oops"], ["", "900"]],
    )
    p = data.profile(t)
    assert p["columns"][0]["bad"] == 1 and p["columns"][1]["bad"] == 1
    assert p["columns"][1]["outliers"] == 1


def test_limit():
    with pytest.raises(ValueError, match="size"):
        data.parse(b"x,y\n" + b"3,4\n" * 50001, "a.csv")
