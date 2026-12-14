"""Dependency-light, local acceptance test for an installed release (no remote requests)."""

from contextlib import contextmanager
from http.cookiejar import CookieJar
from tempfile import TemporaryDirectory
import csv
import io
import json
import secrets
import socket
import threading
import time
import urllib.request
import uuid

import uvicorn
from openpyxl import load_workbook, Workbook
from apps.backend.main import create


@contextmanager
def local(folder):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        origin = f"http://127.0.0.1:{port}"
        key = secrets.token_urlsafe(32)
        server = uvicorn.Server(
            uvicorn.Config(
                create(folder, port, key),
                host="127.0.0.1",
                port=port,
                access_log=False,
                log_level="error",
            )
        )
        thread = threading.Thread(
            target=server.run, kwargs={"sockets": [sock]}, daemon=True
        )
        thread.start()
        for _ in range(120):
            if server.started:
                break
            time.sleep(0.05)
        opener = urllib.request.build_opener(
            urllib.request.ProxyHandler({}),
            urllib.request.HTTPCookieProcessor(CookieJar()),
        )

        def request(path, body=None, content_type="application/json"):
            raw = (
                body
                if isinstance(body, bytes)
                else json.dumps(body).encode()
                if body is not None
                else None
            )
            req = urllib.request.Request(
                origin + "/api/" + path,
                raw,
                {"Content-Type": content_type, "X-Studio": "1", "Origin": origin},
            )
            with opener.open(req, timeout=30) as resp:
                return (
                    json.load(resp)
                    if "application/json" in resp.headers["Content-Type"]
                    else resp.read()
                )

        try:
            request("connect", {"key": key})
            assert b"Data Studio" in opener.open(origin).read()
            yield request
        finally:
            server.should_exit = True
            thread.join(8)


def upload(request, project, filename, data):
    boundary = uuid.uuid4().hex
    body = (
        (
            f'--{boundary}\r\nContent-Disposition: form-data; name="mode"\r\n\r\nreplace\r\n'
            f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\n'
            "Content-Type: application/octet-stream\r\n\r\n"
        ).encode()
        + data
        + f"\r\n--{boundary}--\r\n".encode()
    )
    return request(
        project + "/import", body, "multipart/form-data; boundary=" + boundary
    )["rev"]


def verify():
    rows = [["트래픽", "지역"], ["1", "서울"], ["", "인천"], ["3", "대전"]]
    text = io.StringIO()
    csv.writer(text).writerows(rows)
    wb = Workbook()
    for row in rows:
        wb.active.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    with TemporaryDirectory() as folder:
        with local(folder) as request:
            for name, raw in [
                ("한국.csv", text.getvalue().encode("cp949")),
                ("분석.xlsx", buf.getvalue()),
            ]:
                path = "projects/" + str(request("projects", {"name": name})["id"])
                rev = upload(request, path, name, raw)
                assert request(path)["quality"]["missing"] == 1
                rev = request(
                    path + "/edit", {"kind": "edit", "value": "7", "rev": rev}
                )["rev"]
                rev = request(path + "/edit", {"kind": "mean", "rev": rev})["rev"]
                for engine in ("Python", "R"):
                    run = request(
                        path + "/run",
                        {
                            "job": uuid.uuid4().hex,
                            "rev": rev,
                            "spec": {"engine": engine, "method": "summary", "x": 0},
                        },
                    )
                    assert run["result"]["metrics"]["mean"] == 5
                    print(name.split(".")[-1], engine, run["result"]["version"], "OK")
        with local(folder) as request:
            for p in request("projects")["projects"]:
                path = "projects/" + str(p["id"])
                history = request(path)["history"]
                assert len(history) == 2
                binary = request(
                    path + "/export?fmt=xlsx&result=" + str(history[0]["id"])
                )
                assert ("mean", 5) in [
                    row[:2] for row in load_workbook(io.BytesIO(binary)).active.values
                ]
    print("Server restart, history and Excel readback OK")


if __name__ == "__main__":
    verify()
