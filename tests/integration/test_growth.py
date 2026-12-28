import json
import sqlite3

from tests.integration.test_app import client

CSV = "값,비용,지역\n1,2,가\n2,4,나\n3,5,가\n4,9,나\n"


def counts(c):
    return {p["id"]: p["analyses"] for p in c.get("/api/projects").json()["projects"]}


def add(c, pid):
    c.post("/api/projects", json={"name": f"자료 {pid}"})
    assert c.post(f"/api/projects/{pid}/import", files={"file": ("a.csv", CSV.encode())}, data={"mode": "replace"}).is_success


def run(c, pid, **spec):
    rev = c.get(f"/api/projects/{pid}").json()["head"]
    spec = {"x": 0, "engine": "Python", "method": "summary", **spec}
    return c.post(f"/api/projects/{pid}/run", json={"rev": rev, "job": "growth-test", "spec": spec})


def test_only_distinct_analyses_count(tmp_path):
    c = client(tmp_path)
    add(c, 1)
    add(c, 2)
    assert counts(c) == {1: 0, 2: 0}
    assert c.get("/api/projects").json()["projects"][0]["analyzed"] is None
    assert run(c, 1).is_success
    assert run(c, 1).is_success  # the same again
    assert run(c, 1, y=2).is_success  # y is unused by a summary
    assert counts(c) == {1: 1, 2: 0}
    assert run(c, 1, x=1).is_success
    assert run(c, 1, method="correlation", y=1).is_success
    assert counts(c)[1] == 3
    assert run(c, 1, method="correlation", y=2).status_code == 400  # failed: text column
    assert counts(c)[1] == 3
    rev = c.get("/api/projects/2").json()["head"]
    for _ in range(2):
        d = {"rev": rev, "engine": "Python", "job": "growth-test"}
        assert c.post("/api/projects/2/diagnose", json=d).is_success
    assert counts(c) == {1: 3, 2: 1}
    # Undoing an edit brings the same table back, so nothing new was examined.
    c.post("/api/projects/1/edit", json={"rev": 1, "kind": "edit", "value": "9"})
    c.post("/api/projects/1/edit", json={"rev": c.get("/api/projects/1").json()["head"], "kind": "undo"})
    assert run(c, 1).is_success
    assert counts(c)[1] == 3
    assert c.delete("/api/projects/1").is_success
    with sqlite3.connect(tmp_path / "studio.sqlite3") as con:
        assert con.execute("SELECT DISTINCT pid FROM growth").fetchall() == [(2,)]


def test_saved_analyses_count_after_upgrade(tmp_path):
    c = client(tmp_path)
    add(c, 1)
    for x in (0, 0, 1):
        assert run(c, 1, x=x).is_success
    with sqlite3.connect(tmp_path / "studio.sqlite3") as con:
        con.execute("DROP TABLE growth")  # a database from before this feature
        con.execute("UPDATE analysis SET created='2026-12-01 00:00:00'")
        con.execute("INSERT INTO analysis(pid,revision,result) VALUES(1,1,?)", (json.dumps({"n": 1}),))
    c = client(tmp_path)
    project = c.get("/api/projects").json()["projects"][0]
    assert (project["analyses"], project["analyzed"]) == (2, "2026-12-01 00:00:00")
    assert run(c, 1).is_success  # already counted
    assert counts(client(tmp_path)) == {1: 2}
