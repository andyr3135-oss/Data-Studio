"""Monthly ticket tables handed over by PIOC, the ticket desk on the same PC.

Off until a key made in PIOC is pasted in. An admin picks a month in PIOC and
the browser arrives here with a one-time code; PDAS redeems it over a signed
request to 127.0.0.1. The table becomes a normal project, and the report is
always computed from the table as received, not from later edits.
The message format is described in PIOC's itoc/core/report.py.
"""

import hashlib
import hmac
import http.client
import json
import os
import re
import sys
import threading
import time
from datetime import datetime
from pathlib import Path

from . import data, growth, itsm, store
from .data import require
from .store import db

HELLO = 60  # seconds between signs of life
RETRY = 15
TIMEOUT = 10
MAX_ANSWER = data.MAX_BYTES + 1024 * 1024


def sign(key, stamp, body, way):
    return hmac.new(
        key.encode(), f"{way}\n{stamp}\n".encode() + body, hashlib.sha256
    ).hexdigest()


def init(c):
    c.execute(
        "CREATE TABLE IF NOT EXISTS pioc(pid INTEGER PRIMARY KEY REFERENCES project ON DELETE CASCADE,"
        "month TEXT NOT NULL,example INTEGER NOT NULL,revision INTEGER NOT NULL,asof TEXT NOT NULL,"
        "UNIQUE(month,example))"
    )


class Link:
    def __init__(self, folder, path, port):
        self.conf_path, self.db, self.port = Path(folder) / "pioc.json", path, port
        self.error, self.ok = "", False
        self.bell = threading.Event()

    def start(self):
        threading.Thread(target=self._loop, name="pioc-link", daemon=True).start()

    def _loop(self):
        while True:
            try:
                self.hello()
            except Exception as e:  # the next round tries again
                print(f"PDAS: PIOC link error {type(e).__name__}", file=sys.stderr)
            self.bell.wait(RETRY if self.error else HELLO)
            self.bell.clear()

    def hello(self):
        conf = self.conf()
        if not conf:
            return
        try:
            self._ask(conf, {"kind": "hello", "port": self.port})
            self.error, self.ok = "", True
        except ValueError as e:
            self.error, self.ok = str(e), False

    # -- settings ----------------------------------------------------------
    def conf(self):
        try:
            c = json.loads(self.conf_path.read_text())
            return {"port": int(c["port"]), "key": str(c["key"])}
        except FileNotFoundError:
            return None
        except (OSError, ValueError, KeyError, TypeError):
            self.error = "piocfile"
            return None

    def connect(self, port, key):
        conf = {"port": port, "key": key.strip()}
        require(re.fullmatch(r"[0-9a-f]{64}", conf["key"]), "piockey")
        self._ask(conf, {"kind": "hello", "port": self.port})
        temp = self.conf_path.with_name("pioc.json.new")
        temp.unlink(missing_ok=True)
        with os.fdopen(
            os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w"
        ) as f:
            json.dump(conf, f)
        os.replace(temp, self.conf_path)
        self.error, self.ok = "", True
        self.bell.set()
        return self.view()

    def disconnect(self):
        self.conf_path.unlink(missing_ok=True)
        self.error, self.ok = "", False
        return self.view()

    def view(self):
        conf = self.conf()
        return {
            "linked": conf is not None,
            "port": conf["port"] if conf else 8800,
            "online": bool(conf and self.ok),
            "error": self.error,
        }

    # -- messages ----------------------------------------------------------
    def _ask(self, conf, message):
        """One signed question. Only an answer signed with our key counts."""
        body = json.dumps({"schema": 1, "source": "PDAS", **message}).encode()
        stamp = str(int(time.time()))
        con = http.client.HTTPConnection("127.0.0.1", conf["port"], timeout=TIMEOUT)
        try:
            con.request(
                "POST",
                "/link/v1/report",
                body,
                {
                    "Content-Type": "application/json",
                    "X-Link-Time": stamp,
                    "X-Link-Sign": sign(conf["key"], stamp, body, "to-pioc"),
                },
            )
            res = con.getresponse()
            raw, seal = res.read(MAX_ANSWER + 1), res.getheader("X-Link-Sign") or ""
        except (OSError, http.client.HTTPException):
            raise ValueError("piocdown") from None
        finally:
            con.close()
        require(res.status != 401, "piockey")
        require(len(raw) <= MAX_ANSWER, "size")
        require(
            hmac.compare_digest(
                sign(conf["key"], stamp, raw, "from-pioc").encode(), seal.encode()
            ),
            "piocport",
        )
        require(res.status == 200, "pioccode")
        answer = json.loads(raw)
        require(isinstance(answer, dict), "piocport")
        return answer

    # -- a month -----------------------------------------------------------
    def receive(self, code):
        conf = self.conf()
        require(conf, "piocoff")
        return save(self.db, self._ask(conf, {"kind": "month", "code": code}))


def check(a):
    month, asof, cols, rows = (a.get(k) for k in ("month", "asof", "cols", "rows"))
    require(
        isinstance(month, str)
        and re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month)
        and isinstance(asof, str)
        and isinstance(a.get("example"), bool)
        and cols == itsm.COLS
        and isinstance(rows, list)
        and all(
            isinstance(r, list) and all(isinstance(v, str) for v in r) for r in rows
        ),
        "piocformat",
    )
    try:
        datetime.strptime(asof, "%Y-%m-%d %H:%M")
    except ValueError:
        raise ValueError("piocformat") from None
    require(rows, "empty")
    table = {"cols": cols, "rows": [[data.cell(v) for v in r] for r in rows]}
    data.check_grid(table["cols"], table["rows"])
    itsm.read(table)
    return month, asof, a["example"], table


def save(path, answer):
    """The same month again updates its project; earlier versions stay in its history."""
    month, asof, example, table = check(answer)
    raw = json.dumps([table["cols"], *table["rows"]], ensure_ascii=False).encode()
    op = {
        "kind": "replace",
        "file": f"PIOC {month}",
        "settings": {},
        "sha256": hashlib.sha256(raw).hexdigest(),
    }
    with db(path) as c:
        old = c.execute(
            "SELECT * FROM pioc WHERE month=? AND example=?", (month, example)
        ).fetchone()
        if old:
            pid, rev = old["pid"], old["revision"]
            if store.load(c, pid, rev) != table:
                rev = store.commit(c, pid, store.project(c, pid)["head"], table, op, raw)
        else:
            name = f"{'[예시] ' if example else ''}IT 지원 월간 보고서 {month}"
            pid = c.execute(
                "INSERT INTO project(name,description) VALUES(?,?)",
                (name, "PIOC에서 받은 요청 기록"),
            ).lastrowid
            rev = store.commit(c, pid, 0, table, op, raw)
        c.execute(
            "INSERT INTO pioc VALUES(?,?,?,?,?) ON CONFLICT(pid) DO UPDATE SET revision=excluded.revision,asof=excluded.asof",
            (pid, month, example, rev, asof),
        )
        growth.monthly(c, pid, table)
        return {"id": pid}


def report(path, pid):
    with db(path) as c:
        p = c.execute("SELECT * FROM pioc WHERE pid=?", (pid,)).fetchone()
        require(p, "project")
        table = store.load(c, pid, p["revision"])
        edited = store.project(c, pid)["head"] != p["revision"]
    return {
        "example": bool(p["example"]),
        "edited": edited,
        "version": p["revision"],
        **itsm.build(table, p["month"], p["asof"]),
    }
