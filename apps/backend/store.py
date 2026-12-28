import json
import sqlite3
from contextlib import contextmanager, closing
from . import growth
from .data import profile, require
from .patterns import hourly_profile


def dump(v):
    return json.dumps(v, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


@contextmanager
def db(path):
    with closing(sqlite3.connect(path, timeout=8)) as c, c:
        c.row_factory = sqlite3.Row
        c.execute("PRAGMA foreign_keys=ON")
        yield c


def init(path):
    with db(path) as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS project(
          id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, description TEXT, head INTEGER DEFAULT 0,
          redo TEXT DEFAULT '[]', created TEXT DEFAULT CURRENT_TIMESTAMP, updated TEXT DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE IF NOT EXISTS revision(
          id INTEGER PRIMARY KEY, pid INTEGER REFERENCES project ON DELETE CASCADE, parent INTEGER,
          operation TEXT, data TEXT, quality TEXT, original BLOB, created TEXT DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE IF NOT EXISTS analysis(
          id INTEGER PRIMARY KEY AUTOINCREMENT,pid INTEGER REFERENCES project ON DELETE CASCADE,
          revision INTEGER, result TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
        """)
        growth.init(c)


def project(c, pid):
    row = c.execute("SELECT * FROM project WHERE id=?", (pid,)).fetchone()
    require(row, "project")
    return dict(row)


def revision(c, pid, rid):
    r = c.execute(
        "SELECT id,parent,operation,data,quality FROM revision WHERE pid=? AND id=?",
        (pid, rid),
    ).fetchone()
    require(r, "revision")
    return r


def table_quality(table):
    q = profile(table)
    if table.get("network"):
        q["hours"] = hourly_profile(table)
    return q


def commit(c, pid, parent, table, op, raw=None):
    q = table_quality(table)
    cur = c.execute(
        "INSERT INTO revision(pid,parent,operation,data,quality,original) VALUES (?,?,?,?,?,?)",
        (pid, parent, dump(op), dump(table), dump(q), raw),
    )
    move(c, pid, parent, cur.lastrowid, [])
    return cur.lastrowid


def move(c, pid, old, new, redo):
    updated = c.execute(
        "UPDATE project SET head=?,redo=?,updated=CURRENT_TIMESTAMP WHERE id=? AND head=?",
        (new, dump(redo), pid, old),
    )
    require(updated.rowcount == 1, "stale")


def load(c, pid, rid):
    return json.loads(revision(c, pid, rid)["data"])
