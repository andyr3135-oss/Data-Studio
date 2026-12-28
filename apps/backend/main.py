import asyncio
import hashlib
import json
import logging
import secrets
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, File, Form, Request, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from . import data, diagnosis, growth, insights, monthly, overview, patterns, pioc, smart, store
from . import network as traffic
from .analysis import ROOT, RSCRIPT, Spec, compute
from .data import require
from .store import db, dump


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class New(Input):
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=400)


class Edit(Input):
    rev: int
    kind: str = Field(max_length=24)
    row: int = 0
    col: int = 0
    value: str = Field(default="", max_length=64000)
    find: str = Field(default="", max_length=8192)


class Run(Input):
    rev: int
    spec: Spec
    job: str = Field(pattern=r"^[a-zA-Z0-9-]{8,64}$")


class Options(Input):
    network: traffic.Mapping | None = None
    encoding: str = "auto"
    sep: str = "auto"
    header: str = "auto"
    sheet: str = Field(default="", max_length=100)


class Partner(Input):
    port: int = Field(ge=1024, le=65535)
    key: str = Field(max_length=200)


class Code(Input):
    code: str = Field(pattern=r"^[A-Za-z0-9_-]{16,64}$")


class Login(Input):
    key: str = Field(max_length=128)


def create(folder, port, key):
    folder = Path(folder)
    folder.mkdir(exist_ok=True, parents=True, mode=0o700)
    path = folder / "studio.sqlite3"
    store.init(path)
    with db(path) as c:
        pioc.init(c)
    link = pioc.Link(folder, path, port)
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.state.pioc = link
    cookie = secrets.token_urlsafe(32)
    cname = f"ds_{port}"
    host = f"127.0.0.1:{port}"
    jobs = {}
    importing = asyncio.Semaphore(1)
    explaining = asyncio.Semaphore(1)

    def fail(code, status=400):
        return JSONResponse({"error": code}, status_code=status)

    @app.exception_handler(RequestValidationError)
    async def invalid(request, exc):
        return fail("invalid", 422)

    @app.exception_handler(ValueError)
    async def rejected(request, exc):
        code = str(exc)
        return fail(
            code if code.isascii() and code.isalpha() and len(code) < 30 else "invalid"
        )

    @app.middleware("http")
    async def protect(req: Request, next_call):
        h = req.headers
        if h.get("host") != host or h.get("origin") not in (None, "http://" + host):
            return fail("origin", 403)
        if req.url.path.startswith("/api/"):
            if h.get("x-studio") != "1" or (
                req.method != "GET" and h.get("origin") != "http://" + host
            ):
                return fail("origin", 403)
            if req.url.path != "/api/connect" and not secrets.compare_digest(
                req.cookies.get(cname, "").encode(), cookie.encode()
            ):
                return fail("session", 401)
            if req.method == "POST":
                cap = (
                    data.MAX_BYTES + 8192
                    if req.url.path.endswith("/import")
                    else 500000
                )
                if (
                    not h.get("content-length", "").isdigit()
                    or int(h["content-length"]) > cap
                    or "transfer-encoding" in h
                ):
                    return fail("size", 413)
        try:
            res = await next_call(req)
        except Exception as e:
            logging.error("Request failed (%s)", type(e).__name__)
            return fail("server", 500)
        res.headers.update(
            {
                "Cache-Control": "no-store",
                "Referrer-Policy": "no-referrer",
                "X-Content-Type-Options": "nosniff",
                "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
            }
        )
        return res

    @app.post("/api/connect")
    def connect(req: Login):
        if not secrets.compare_digest(req.key.encode(), key.encode()):
            return fail("session", 401)
        res = JSONResponse({"ok": True})
        res.set_cookie(cname, cookie, httponly=True, samesite="strict", path="/api")
        return res

    @app.get("/api/pioc")
    def partner():
        return link.view()

    @app.post("/api/pioc")
    def partner_connect(item: Partner):
        return link.connect(item.port, item.key)

    @app.delete("/api/pioc")
    def partner_disconnect():
        return link.disconnect()

    @app.post("/api/pioc/open")
    def partner_open(item: Code):
        return link.receive(item.code)

    @app.get("/api/projects/{pid}/monthly")
    def monthly_report(pid: int):
        return pioc.report(path, pid)

    @app.get("/api/projects")
    def projects():
        with db(path) as c:
            return {
                "r": bool(RSCRIPT),
                "projects": [
                    dict(r)
                    for r in c.execute(
                        "SELECT id,name,description,head,updated,created,"
                        "(SELECT COUNT(*) FROM growth WHERE pid=project.id) analyses,"
                        "(SELECT MAX(last) FROM growth WHERE pid=project.id) analyzed "
                        "FROM project ORDER BY updated DESC,id DESC"
                    )
                ],
            }

    @app.post("/api/projects")
    def new(item: New):
        require(item.name.strip())
        with db(path) as c:
            pid = c.execute(
                "INSERT INTO project(name,description) VALUES(?,?)",
                (data.cell(item.name.strip()), data.cell(item.description)),
            ).lastrowid
            return {"id": pid}

    @app.delete("/api/projects/{pid}")
    def delete(pid: int):
        with db(path) as c:
            c.execute("DELETE FROM project WHERE id=?", (pid,))
            return {"ok": True}

    @app.post("/api/lines/import")
    async def line_months(file: UploadFile = File(), options: str = Form("")):
        async with importing:
            raw = await file.read(data.MAX_BYTES + 1)
            try:
                table, settings = await run_in_threadpool(
                    data.parse, raw, file.filename or ""
                )
                if not options:
                    quality = await run_in_threadpool(data.profile, table)
                    return dict(
                        network=traffic.suggest(quality),
                        cols=table["cols"],
                        quality=quality,
                        rows=table["rows"][:6],
                        settings=settings,
                    )
                config = monthly.MonthlyOptions.model_validate_json(options)
                groups = await run_in_threadpool(
                    monthly.split_months, table, config.mapping
                )
            except Exception as exc:
                if type(exc) is ValueError:
                    raise
                return fail("format")
        if jobs:
            return fail("busy", 409)
        cancel = jobs[config.job] = asyncio.Event()
        try:
            return await monthly.analyze_months(groups, config, cancel)
        finally:
            jobs.pop(config.job, None)

    @app.post("/api/projects/{pid}/import")
    async def ingest(
        pid: int,
        file: UploadFile = File(),
        options: str = Form("{}"),
        rev: int = Form(0),
        mode: Literal["preview", "replace", "append"] = Form("preview"),
    ):
        async with importing:
            raw = await file.read(data.MAX_BYTES + 1)
            name = (file.filename or "").replace("\\", "/").split("/")[-1][:200]
            try:
                args = Options.model_validate_json(options)
                table, settings = await run_in_threadpool(
                    data.parse, raw, name, **args.model_dump(exclude={"network"})
                )
            except Exception as e:
                if type(e) == ValueError:
                    raise
                return fail("format")

            def save():
                if mode == "preview":
                    quality = data.profile(table)
                    return dict(
                        network=traffic.suggest(quality),
                        cols=table["cols"],
                        rows=table["rows"][:6],
                        quality=quality,
                        settings=settings,
                    )
                with db(path) as c:
                    require(store.project(c, pid)["head"] == rev, "stale")
                    if mode == "append":
                        before = store.load(c, pid, rev)
                        require(before["cols"] == table["cols"], "width")
                        prior = before.get("network")
                        if args.network:
                            require(args.network.model_dump() == prior, "networkappend")
                        if prior:
                            table["network"] = traffic.validate(
                                table, traffic.Mapping(**prior)
                            )
                        elif "network" in before:
                            table["network"] = None
                        table["types"] = before.get("types", {})
                        table["rows"] = before["rows"] + table["rows"]
                        data.check_grid(table["cols"], table["rows"])
                    elif args.network:
                        table["network"] = traffic.validate(table, args.network)
                    elif "network" in args.model_fields_set:
                        table["network"] = None
                    op = dict(
                        kind=mode,
                        file=name,
                        settings=settings,
                        sha256=hashlib.sha256(raw).hexdigest(),
                    )
                    return {"rev": store.commit(c, pid, rev, table, op, raw)}

            return await run_in_threadpool(save)

    @app.get("/api/projects/{pid}")
    def view(pid: int, page: int = 0, q: str = "", sort: int = -1, desc: bool = False):
        require(page >= 0 and len(q) < 200)
        with db(path) as c:
            p = store.project(c, pid)
            p["monthly"] = bool(c.execute("SELECT 1 FROM pioc WHERE pid=?", (pid,)).fetchone())
            p["canRedo"] = bool(json.loads(p.pop("redo")))
            p["history"] = [
                {**dict(r), "result": json.loads(r["result"])}
                for r in c.execute(
                    "SELECT id,revision,result,created FROM analysis WHERE pid=? ORDER BY id DESC LIMIT 50",
                    (pid,),
                )
            ]
            p["steps"] = [
                dict(id=r["id"], parent=r["parent"], op=json.loads(r["operation"]))
                for r in c.execute(
                    "SELECT id,parent,operation FROM revision WHERE pid=? ORDER BY id DESC LIMIT 100",
                    (pid,),
                )
            ]
            if p["head"]:
                r = store.revision(c, pid, p["head"])
                t = json.loads(r["data"])
                rows = list(enumerate(t["rows"]))
                if q:
                    rows = [
                        (i, row)
                        for i, row in rows
                        if any(q.casefold() in v.casefold() for v in row)
                    ]
                if 0 <= sort < len(t["cols"]):

                    def order(item):
                        value = item[1][sort]
                        num = data.number(value)
                        return (0, num) if num is not None else (1, value.casefold())

                    rows.sort(key=order, reverse=desc)
                page = min(page, max(0, (len(rows) - 1) // 80))
                for item in p["steps"]:
                    item["op"] = {
                        k: v
                        for k, v in item["op"].items()
                        if k in ("kind", "file", "col", "settings")
                    }
                if "network" in t:
                    p["network"] = t["network"]
                model = insights.model_path()
                p.update(
                    trafficPatterns=True,
                    types=t.get("types", {}),
                    cols=t["cols"],
                    rows=rows[page * 80 : (page + 1) * 80],
                    total=len(rows),
                    page=page,
                    parent=r["parent"],
                    quality=insights.current_profile(r, t),
                    localAI=model is not None,
                    koreanModel=model == insights.KOREAN_MODEL,
                )
            return p

    @app.post("/api/projects/{pid}/overview")
    def overview_chart(pid: int, req: overview.Grouping):
        with db(path) as c:
            require(store.project(c, pid)["head"] == req.rev, "stale")
            table = store.load(c, pid, req.rev)
        return overview.summarize(table, req)

    @app.post("/api/projects/{pid}/smart")
    def explore(pid: int, req: smart.Scan):
        with db(path) as c:
            result = smart.explore(c, pid, req)
            require(store.project(c, pid)["head"] == req.rev, "stale")
            return result

    @app.get("/api/smart/model")
    def available_model():
        model = insights.model_path()
        return {
            "localAI": model is not None,
            "koreanModel": model == insights.KOREAN_MODEL,
        }

    async def with_model(interpret):
        model = await run_in_threadpool(insights.model_path)
        if not model:
            return fail("unavailable", 409)
        if explaining.locked():
            return fail("busy", 409)
        async with explaining:
            return await run_in_threadpool(interpret, model)

    @app.post("/api/smart/brief")
    async def brief(req: smart.Brief):
        values = req.observations()

        def interpret(model):
            with db(path) as c:
                req.verify(c)
            text = insights.explain(model, values, req.language)
            with db(path) as c:
                req.verify(c)
            options = values["observations"]
            require(text.get("meaning") in options, "model")
            selected = list(dict.fromkeys(req.signals))[options.index(text["meaning"])]
            return {**text, "signal": selected}

        return await with_model(interpret)

    @app.post("/api/projects/{pid}/explain")
    async def explain(pid: int, req: insights.Request):
        def interpret(model):
            with db(path) as c:
                values = insights.facts(c, pid, req)
            text = insights.explain(model, values, req.language)
            with db(path) as c:
                require(store.project(c, pid)["head"] == req.rev, "stale")
            return dict(rev=req.rev, **text)

        return await with_model(interpret)

    @app.post("/api/projects/{pid}/edit")
    def edit(pid: int, op: Edit):
        with db(path) as c:
            p = store.project(c, pid)
            require(op.rev == p["head"], "stale")
            redo = json.loads(p["redo"])
            if op.kind in ("undo", "redo", "restore"):
                if op.kind == "undo":
                    new = store.revision(c, pid, op.rev)["parent"]
                    require(new, "revision")
                    redo.append(op.rev)
                else:
                    if op.kind == "redo":
                        require(redo, "revision")
                        new = redo.pop()
                    else:
                        new = op.row
                        redo = []
                    store.revision(c, pid, new)
                store.move(c, pid, op.rev, new, redo)
            else:
                table = store.load(c, pid, op.rev)
                data.mutate(table, op)
                new = store.commit(c, pid, op.rev, table, op.model_dump())
            return {"rev": new}

    @app.post("/api/projects/{pid}/run")
    async def analyze(pid: int, req: Run):
        if jobs:
            return fail("busy", 409)
        cancel = jobs[req.job] = asyncio.Event()
        try:
            with db(path) as c:
                table = store.load(c, pid, req.rev)
            result = await compute(table, req.spec, cancel)
            require(not cancel.is_set(), "cancelled")
            with db(path) as c:
                store.project(c, pid)
                rid = c.execute(
                    "INSERT INTO analysis(pid,revision,result) VALUES(?,?,?)",
                    (pid, req.rev, dump(result)),
                ).lastrowid
                growth.record(c, pid, growth.run_key(table, req.spec.model_dump()))
            return {"id": rid, "result": result, "revision": req.rev}
        finally:
            jobs.pop(req.job, None)

    @app.post("/api/projects/{pid}/diagnose")
    async def review(pid: int, req: diagnosis.Diagnose):
        if jobs:
            return fail("busy", 409)
        cancel = jobs[req.job] = asyncio.Event()
        try:
            with db(path) as c:
                table, quality = diagnosis.load(c, pid, req.rev)
            result = await diagnosis.diagnose(table, quality, req, cancel)
            require(not cancel.is_set(), "cancelled")
            with db(path) as c:
                require(store.project(c, pid)["head"] == req.rev, "stale")
                growth.diagnosed(c, pid, table)
            return diagnosis.finite(result)
        finally:
            jobs.pop(req.job, None)

    @app.post("/api/cancel/{job}")
    async def cancel(job: str):
        if job in jobs:
            jobs[job].set()
        return {"ok": True}

    @app.get("/api/projects/{pid}/export")
    def download(pid: int, fmt: Literal["xlsx", "csv"] = "xlsx", result: int = 0):
        with db(path) as c:
            if result:
                r = c.execute(
                    "SELECT * FROM analysis WHERE id=? AND pid=?", (result, pid)
                ).fetchone()
                require(r, "revision")
                a = json.loads(r["result"])
                rows = [
                    ["PDAS", a["spec"]["method"]],
                    ["Engine", a["engine"], a["version"], a["library"]],
                    ["Revision", r["revision"]],
                    ["Variables", *a["variables"]],
                    ["N", a["n"]],
                    ["Excluded", a["excluded"]],
                    ["Settings", dump(a["spec"])],
                    ["Warnings", *a["issues"]],
                    ["Metric", "Value"],
                    *map(list, a["metrics"].items()),
                    *a["counts"],
                ]
                if a.get("traffic"):
                    rows.extend(patterns.export_rows(a["traffic"]))
            else:
                t = store.load(c, pid, store.project(c, pid)["head"])
                rows = [t["cols"], *t["rows"]]
        return Response(
            data.export(rows, fmt),
            media_type="text/csv"
            if fmt == "csv"
            else "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={
                "Content-Disposition": f'attachment; filename="studio-{pid}-{result}.{fmt}"'
            },
        )

    dist = ROOT / "apps/frontend/dist"
    if dist.exists():
        app.mount("/", StaticFiles(directory=dist, html=True))
    return app
