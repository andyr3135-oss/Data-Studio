"""How much distinct analysis each project has accumulated.

One row per combination of table content, method and columns. Running the same
analysis again, or with the other engine, does not add a row. The count says
how much was examined, never whether the results are good.
"""

import json
from hashlib import sha256

PAIRED = ("correlation", "regression", "paired", "anova", "welch")


def _key(table, name):
    content = json.dumps([table["cols"], table["rows"]], ensure_ascii=False)
    return sha256(content.encode()).hexdigest()[:32] + ":" + name


def run_key(table, spec):
    name = f"{spec['method']}:{spec['x']}"
    if spec["method"] in PAIRED:
        name += f":{spec['y']}"
    return _key(table, name)


def record(c, pid, key, at=None):
    c.execute(
        "INSERT INTO growth(pid,key,last) VALUES(?,?,COALESCE(?,CURRENT_TIMESTAMP)) "
        "ON CONFLICT(pid,key) DO UPDATE SET last=MAX(last,excluded.last)",
        (pid, key, at),
    )


def diagnosed(c, pid, table):
    record(c, pid, _key(table, "diagnose"))


def monthly(c, pid, table):
    record(c, pid, _key(table, "monthly"))


def init(c):
    """Create the table once and count the analyses saved before it existed."""
    if c.execute("SELECT 1 FROM sqlite_master WHERE name='growth'").fetchone():
        return
    c.execute(
        "CREATE TABLE growth(pid INTEGER NOT NULL REFERENCES project ON DELETE CASCADE,"
        "key TEXT NOT NULL,last TEXT NOT NULL,PRIMARY KEY(pid,key))"
    )
    seen, table = None, None
    for r in c.execute(
        "SELECT a.pid,a.revision,a.result,a.created FROM analysis a "
        "JOIN revision v ON v.id=a.revision AND v.pid=a.pid ORDER BY a.revision"
    ).fetchall():
        if r["revision"] != seen:
            seen = r["revision"]
            table = json.loads(
                c.execute("SELECT data FROM revision WHERE id=?", (seen,)).fetchone()[0]
            )
        spec = json.loads(r["result"]).get("spec") or {}
        if {"method", "x", "y"} <= spec.keys():
            record(c, r["pid"], run_key(table, spec), r["created"])
