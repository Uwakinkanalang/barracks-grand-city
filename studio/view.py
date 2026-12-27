"""Shows a character in the browser. Only this computer can open the page."""
import functools, http.server, os, sys, urllib.parse, webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class Page(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.glb': 'model/gltf-binary'}

    def translate_path(self, path):
        """Only the studio and the 3D library are served, never the game's saves or anything else in the folder."""
        at = Path(super().translate_path(path)).resolve()
        return str(at) if any(at.is_relative_to(ROOT / p) for p in ('studio', 'node_modules/three')) and at.is_file() else str(ROOT / 'studio' / 'nothing-here')

    def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def log_message(self, *_): pass


def serve(port=0): return http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Page, directory=str(ROOT)))


if __name__ == '__main__':
    if not (ROOT / 'node_modules' / 'three').exists(): sys.exit('The 3D library is missing. Run "npm install" in the game folder once.')
    server = serve(); url = f'http://127.0.0.1:{server.server_port}/studio/viewer.html?name=' + urllib.parse.quote(sys.argv[1] if len(sys.argv) > 1 else 'sample')
    print('The character is open at', url, flush=True)
    if not os.environ.get('STUDIO_QUIET'): webbrowser.open(url)
    try: server.serve_forever()
    except KeyboardInterrupt: pass
