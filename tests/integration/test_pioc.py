"""Monthly tables from PIOC: the signed link, what is stored, the numbers."""
import json
import re
import threading
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

from apps.backend import itsm, pioc
from tests.integration.test_app import client

KEY = "ab" * 32
CODE = "one-time-code-1234"


def row(i, created, ended="", cat="네트워크·VPN", rank="P3", state=None, source="직원 접수", hours="", target="", rating="", again="0", visits="0"):
    return [str(i), created, ended, cat, rank, state or ("해결" if ended else "처리 중"), source, hours, target, rating, again, visits]


ROWS = [
    row(1, "2026-07-02", "2026-07-03", hours="4", target="지킴"),
    row(2, "2026-11-01", "2026-11-02", hours="2", target="지킴", rating="5"),
    row(3, "2026-11-20", "2026-12-01", hours="30", target="넘김", rating="2"),   # solved in December, came in November
    row(4, "2026-11-29", "2026-11-30", hours="1", target="지킴"),               # after the 28th: not in the same days
    row(5, "2026-12-01", "2026-12-01", hours="2", target="지킴", rating="4", visits="1", source="PLAC 자동"),
    row(6, "2026-12-02", "2026-12-04", cat="계정·권한", hours="6", target="넘김", again="1"),
    row(7, "2026-12-03", "2026-12-05", state="답변 없이 종료"),
    row(8, "2026-12-10", target="넘김"),
    row(9, "2026-12-28"),
]


def answer(rows=ROWS, **more):
    return {"ok": True, "month": "2026-12", "asof": "2026-12-28 10:00", "example": False, "cols": itsm.COLS, "rows": rows, **more}


@contextmanager
def desk(reply, key=KEY, status=200):
    """A stand-in for PIOC's side of the link."""
    seen = []

    class H(BaseHTTPRequestHandler):
        def do_POST(self):
            raw = self.rfile.read(int(self.headers["content-length"]))
            stamp = self.headers["x-link-time"]
            good = pioc.sign(key, stamp, raw, "to-pioc") == self.headers["x-link-sign"]
            seen.append((self.path, good, json.loads(raw)))
            kind = json.loads(raw)["kind"]
            body = json.dumps({"ok": True} if kind == "hello" else reply).encode()
            self.send_response(401 if not good else status if kind != "hello" else 200)
            self.send_header("X-Link-Sign", pioc.sign(key, stamp, body, "from-pioc"))
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *a):
            pass

    s = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=s.serve_forever, args=(0.02,), daemon=True).start()
    try:
        yield s.server_port, seen
    finally:
        s.shutdown()
        s.server_close()


def test_connect_receive_and_update(tmp_path):
    c = client(tmp_path)
    assert c.get("/api/pioc").json() == {"linked": False, "port": 8800, "online": False, "error": ""}
    assert c.post("/api/pioc/open", json={"code": CODE}).json() == {"error": "piocoff"}
    reply = answer()
    with desk(reply) as (port, seen):
        assert c.post("/api/pioc", json={"port": port, "key": "zz"}).json() == {"error": "piockey"}
        assert c.post("/api/pioc", json={"port": port, "key": "cd" * 32}).json() == {"error": "piockey"}
        assert not c.get("/api/pioc").json()["linked"]
        assert c.post("/api/pioc", json={"port": port, "key": f" {KEY}\n"}).json()["online"]
        assert (tmp_path / "pioc.json").stat().st_mode & 0o077 == 0
        assert KEY not in c.get("/api/pioc").text
        pid = c.post("/api/pioc/open", json={"code": CODE}).json()["id"]
        assert seen[-1] == ("/link/v1/report", True, {"schema": 1, "source": "PDAS", "kind": "month", "code": CODE})
        p = c.get(f"/api/projects/{pid}").json()
        assert (p["name"], p["monthly"], p["cols"], p["total"]) == ("IT 지원 월간 보고서 2026-12", True, itsm.COLS, 9)
        # The same content again: same project, no new version.
        assert c.post("/api/pioc/open", json={"code": CODE}).json()["id"] == pid
        assert c.get(f"/api/projects/{pid}").json()["head"] == p["head"]
        # Edits do not reach the report; a newer hand-over does and stays undoable.
        c.post(f"/api/projects/{pid}/edit", json={"rev": p["head"], "kind": "edit", "row": 0, "col": 1, "value": "x"})
        r = c.get(f"/api/projects/{pid}/monthly").json()
        assert r["edited"] and r["current"]["received"] == 5
        reply["rows"] = [*ROWS, row(10, "2026-12-28")]
        assert c.post("/api/pioc/open", json={"code": CODE}).json()["id"] == pid
        r = c.get(f"/api/projects/{pid}/monthly").json()
        assert not r["edited"] and r["current"]["received"] == 6
        reply["example"] = True
        other = c.post("/api/pioc/open", json={"code": CODE}).json()["id"]
        assert other != pid and c.get(f"/api/projects/{other}").json()["name"].startswith("[예시]")
        assert {x["id"]: x["analyses"] for x in c.get("/api/projects").json()["projects"]} == {pid: 2, other: 1}
    assert c.post("/api/pioc/open", json={"code": CODE}).json() == {"error": "piocdown"}
    assert c.delete("/api/projects/%d" % pid).is_success
    assert c.get(f"/api/projects/{pid}/monthly").status_code == 400
    assert not c.request("DELETE", "/api/pioc").json()["linked"] and not (tmp_path / "pioc.json").exists()


def test_bad_answers_store_nothing(tmp_path):
    c = client(tmp_path)
    bad = [
        answer(cols=itsm.COLS[::-1]), answer(month="2026-13"), answer(asof="now"), answer(example=1), answer(rows=[["1"]]),
        answer(rows=[row(1, "12월 1일")]), answer(rows=[row(1, "2026-12-01", state="해결")]), answer(rows=[[1] * 12]), answer(rows="x"), [],
    ]
    for reply in bad:
        with desk(reply) as (port, _):
            assert c.post("/api/pioc", json={"port": port, "key": KEY}).is_success
            assert c.post("/api/pioc/open", json={"code": CODE}).status_code == 400, reply
    with desk(answer(rows=[])) as (port, _):
        c.post("/api/pioc", json={"port": port, "key": KEY})
        assert c.post("/api/pioc/open", json={"code": CODE}).json() == {"error": "empty"}
    with desk({"error": "만료"}, status=400) as (port, _):
        c.post("/api/pioc", json={"port": port, "key": KEY})
        assert c.post("/api/pioc/open", json={"code": CODE}).json() == {"error": "pioccode"}
    for code in ("", "a b", "x" * 65, "../../etc/passwd"):
        assert c.post("/api/pioc/open", json={"code": code}).status_code == 422
    assert c.get("/api/projects").json()["projects"] == []


def test_another_program_on_the_port(tmp_path):
    """It cannot know the key, so its answer is not believed."""
    c = client(tmp_path)

    class H(BaseHTTPRequestHandler):
        def do_POST(self):
            self.rfile.read(int(self.headers["content-length"]))
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b'{"ok": true}')

        def log_message(self, *a):
            pass

    s = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=s.serve_forever, args=(0.02,), daemon=True).start()
    assert c.post("/api/pioc", json={"port": s.server_port, "key": KEY}).json() == {"error": "piocport"}
    s.shutdown()
    s.server_close()
    assert not c.get("/api/pioc").json()["linked"]


def test_unfinished_month_is_compared_with_the_same_days():
    r = itsm.build({"cols": itsm.COLS, "rows": ROWS}, "2026-12", "2026-12-28 10:00")
    assert r["partial"] and r["days"] == ["2026-12-01", "2026-12-28", "2026-11-01", "2026-11-28"]
    cur, prev = r["current"], r["previous"]
    assert (cur["received"], cur["solved"], cur["left"]) == (5, 3, 2)
    assert (prev["received"], prev["solved"], prev["left"]) == (2, 1, 1)
    assert (cur["ontime"], cur["timed"], cur["hours"]) == (round(1 / 3, 4), 3, 6)
    assert (cur["rating"], cur["rated"], cur["reopened"], cur["auto"], cur["visited"]) == (3, 2, 1, 1, 1)
    assert r["late"] == 1
    assert [(t["month"], t["received"]) for t in r["trend"]] == [("2026-07", 1), ("2026-08", 0), ("2026-09", 0), ("2026-10", 0), ("2026-11", 3), ("2026-12", 5)]
    assert [(g["name"], g["received"], g["before"]) for g in r["categories"]] == [("네트워크·VPN", 4, 2), ("계정·권한", 1, 0)]
    assert [a["code"] for a in r["actions"]] == ["late", "server"]


def test_finished_month_and_year_boundary():
    r = itsm.build({"cols": itsm.COLS, "rows": ROWS}, "2026-11", "2026-12-28 10:00")
    assert not r["partial"] and r["days"] == ["2026-11-01", "2026-11-30", "2026-10-01", "2026-10-31"]
    assert (r["current"]["received"], r["current"]["left"], r["previous"]["received"]) == (3, 1, 0)
    r = itsm.build({"cols": itsm.COLS, "rows": [row(1, "2026-12-31", "2027-01-02", hours="1")]}, "2027-01", "2027-01-31 09:00")
    assert r["days"][2:] == ["2026-12-01", "2026-12-31"] and r["previous"]["received"] == 1


@pytest.mark.parametrize("n,codes", [(4, []), (5, ["slow", "rising", "guide"])])
def test_few_tickets_never_drive_an_action(n, codes):
    rows = [row(i, "2026-12-01", "2026-12-02", hours="9", target="넘김", rating="5") for i in range(n)]
    assert [a["code"] for a in itsm.build({"cols": itsm.COLS, "rows": rows}, "2026-12", "2026-12-31 18:00")["actions"]] == codes


def test_columns_match_pioc():
    """Both products name the columns; skip where PIOC is not next to PDAS."""
    f = Path.home() / "itoc/itoc/core/report.py"
    if not f.exists():
        pytest.skip("PIOC is not on this computer")
    assert json.loads(re.search(r"^COLS = (\[.*\])$", f.read_text(), re.M)[1]) == itsm.COLS
