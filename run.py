import os
import secrets
import threading
from pathlib import Path
import webbrowser
import socket
import uvicorn
from apps.backend.main import create

if __name__=='__main__':
    root=Path(__file__).resolve().parent
    if not (root/'apps/frontend/dist/index.html').exists():raise SystemExit('Build frontend first')
    port=int(os.environ.get('DATA_STUDIO_PORT',8765))
    folder=Path(os.getenv('DATA_STUDIO_HOME',root/'.data'))
    key=secrets.token_urlsafe(32)
    host='127.0.0.1'
    sock=socket.socket()
    sock.bind((host,port))
    url=f'http://{host}:{port}/#access={key}'
    app=create(folder,port,key)
    if os.environ.get('STUDIO_NO_BROWSER')!='1':
        threading.Timer(1.4,lambda:webbrowser.open(url)).start()
    if os.isatty(1):print('Local access URL (private)',url,flush=True)
    uvicorn.Server(
        uvicorn.Config(app,host=host,port=port,access_log=False,log_level='warning')).run(sockets=[sock])
