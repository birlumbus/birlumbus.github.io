"""Bundle a local, double-clickable HTML document without a server or CDN."""
import base64
import json
from pathlib import Path
import re
import sys

d = Path(__file__).resolve().parents[2] / 'public/world-generator/atlas'
worker = (d / 'terrain.js').read_text()
sources = json.loads(re.search(r'const SOURCES\s*=\s*(\[[^\]]+\])', worker).group(1))
assets = {seed: base64.b64encode((d / f'{seed}.bin').read_bytes()).decode() for seed in sources}
worker = 'self.inlineData=' + json.dumps(assets) + ';\n' + worker
js = (d / 'atlas.js').read_text()
worker_js = "new Worker(URL.createObjectURL(new Blob([" + json.dumps(worker) + "],{type:'text/javascript'})))"
js, replacements = re.subn(r"""new Worker\(['"]terrain\.js['"]\)""", lambda _: worker_js, js)
assert replacements == 1 and '</script' not in js.lower()
html = (d / 'index.html').read_text()
html = html.replace('<link rel="stylesheet" href="atlas.css">', '<style>' + (d / 'atlas.css').read_text() + '</style>')
html = html.replace('<script src="atlas.js"></script>', '<script>' + js + '</script>')
html = html.replace('<a href="/" aria-label="Back to portfolio">←</a>', '')
html = html.replace('href="../"', 'href="https://birlumbus.github.io/world-generator/"')
assert 'self.inlineData=' in html and '<style>' in html
Path(sys.argv[1]).write_text(html)
