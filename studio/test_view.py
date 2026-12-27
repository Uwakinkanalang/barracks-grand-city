import threading, urllib.error, urllib.request
import view


def test_only_the_studio_and_the_3d_library_are_served():
    s = view.serve(); threading.Thread(target=s.serve_forever, daemon=True).start()
    def get(path):
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{s.server_port}{path}', timeout=5) as r: return r.status, r.headers['Content-Type']
        except urllib.error.HTTPError as e: return e.code, ''
    try:
        assert get('/studio/viewer.html?name=x')[0] == 200 and get('/node_modules/three/build/three.module.js') == (200, 'text/javascript')
        for path in ('/package.json', '/server/data/world.json', '/studio/', '/', '/studio/../package.json', '/studio/%2e%2e/package.json', '/.git/config'): assert get(path)[0] == 404, path
    finally: s.shutdown()
