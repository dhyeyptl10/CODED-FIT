"""Run the production HTTP contract on loopback with shop assets. Save no image."""
import base64
import json
import socket
import threading
import time
from pathlib import Path
from urllib.request import Request, ProxyHandler, build_opener

import uvicorn

from cfvton.images import from_data_url
from cfvton.server import app

ASSETS = Path(__file__).resolve().parents[1] / 'frontend/public/images/editorial'


def photo(name):
    return 'data:image/jpeg;base64,' + base64.b64encode((ASSETS / name).read_bytes()).decode()


def main():
    http = build_opener(ProxyHandler({}))
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0))
        url = 'http://127.0.0.1:' + str(listener.getsockname()[1])
        server = uvicorn.Server(uvicorn.Config(app, log_level='warning', access_log=False))
        worker = threading.Thread(target=server.run, kwargs={'sockets': [listener]}, daemon=True)
        worker.start()
        try:
            deadline = time.monotonic() + 150
            while worker.is_alive() and time.monotonic() < deadline:
                if server.started:
                    with http.open(url + '/health', timeout=10) as response:
                        status = json.load(response)
                    if status.get('error'):
                        raise RuntimeError('Engine failed to load')
                    if status['ready']:
                        break
                time.sleep(0.5)
            else:
                raise RuntimeError('GPU startup timed out')
            if not status['gpu'] or status['baseModel'] != 'fashn-vton-1.5':
                raise RuntimeError('Expected the GPU fit engine')
            body = {'person': photo('tshirt-look.jpg'), 'garment': photo('graphic-tee.jpg'), 'area': 'upper'}
            request = Request(url + '/tryon', json.dumps(body).encode(), {'Content-Type': 'application/json'})
            with http.open(request, timeout=240) as response:
                result = json.load(response)
            image = from_data_url(result['image'])
            if result['image'] in body.values() or min(image.size) < 100 or result['model'] != status['model']:
                raise RuntimeError('Invalid inference output')
            print('GPU fitting passed', status['gpu'], result['model'], image.size, result['seconds'], 'seconds')
        finally:
            server.should_exit = True
            worker.join(timeout=10)


if __name__ == '__main__':
    main()
