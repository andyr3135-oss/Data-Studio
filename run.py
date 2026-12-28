"""Run one local instance. Never write the connection URL into logs or files."""

import os
import secrets
import socket
import threading
import time
import webbrowser
from pathlib import Path
import uvicorn
from apps.backend.main import create

ROOT = Path(__file__).resolve().parent


def main():
    if not (ROOT / "apps/frontend/dist/index.html").exists():
        raise SystemExit("Build frontend first")
    port = int(os.environ.get("DATA_STUDIO_PORT", 8765))
    if not 1024 <= port <= 65535:
        raise SystemExit("Invalid port")
    default = (
        Path(os.environ["LOCALAPPDATA"]) / "DataStudio"
        if os.name == "nt"
        else ROOT / ".data"
    )
    folder = Path(os.getenv("DATA_STUDIO_HOME", default))
    key = secrets.token_urlsafe(32)
    host = "127.0.0.1"
    with socket.socket() as sock:
        if os.name == "nt":
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        sock.bind((host, port))
        url = f"http://{host}:{port}/#access={key}"
        app = create(folder, port, key)
        app.state.pioc.start()
        server = uvicorn.Server(
            uvicorn.Config(
                app, host=host, port=port, access_log=False, log_level="warning"
            )
        )
        runtime = ROOT / ".runtime"
        runtime.mkdir(exist_ok=True, mode=0o700)
        pid = runtime / "server.pid"
        stop = runtime / f"stop-{os.getpid()}"
        reopen = runtime / f"open-{os.getpid()}"
        stop.unlink(missing_ok=True)
        reopen.unlink(missing_ok=True)

        def monitor():
            while not server.started and not server.should_exit:
                time.sleep(0.1)
            pid.write_text(str(os.getpid()))

            def show():
                if os.getenv("STUDIO_NO_BROWSER") != "1":
                    webbrowser.open(url)
                if os.isatty(1):
                    print("Private local URL:", url, flush=True)

            show()
            while not server.should_exit:
                if stop.exists():
                    server.should_exit = True
                if reopen.exists():
                    reopen.unlink(missing_ok=True)
                    show()
                time.sleep(0.25)

        threading.Thread(target=monitor, daemon=True).start()
        try:
            server.run(sockets=[sock])
        finally:
            if pid.exists() and pid.read_text() == str(os.getpid()):
                pid.unlink()
            stop.unlink(missing_ok=True)
            reopen.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
