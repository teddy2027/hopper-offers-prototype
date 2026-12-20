#!/usr/bin/env python3
"""Bundle src/ + build/snapshot.json + build/results.json into one offline HTML file.
Usage: python3 build.py  ->  dist/card-offers.html"""
import base64, json, os
ROOT = os.path.dirname(os.path.abspath(__file__))

def read(*p):
    return open(os.path.join(ROOT, *p), encoding='utf-8').read()

def safe_json(path):
    data = json.loads(read(*path))
    s = json.dumps(data, separators=(',', ':'), ensure_ascii=False)
    return s.replace('<', '\\u003c')  # cannot close the <script> element

def safe_js(src):
    assert '</script' not in src.lower(), 'script would terminate early'
    return src

def fonts():
    # Open Font License fonts (src/fonts/OFL-*.txt), embedded so the file needs no network.
    faces = [('Display', 'CormorantGaramond-latin.woff2', '500 700'), ('Text', 'Inter-latin.woff2', '400 700')]
    out = []
    for fam, f, w in faces:
        b = base64.b64encode(open(os.path.join(ROOT, 'src', 'fonts', f), 'rb').read()).decode()
        out.append("@font-face{font-family:'%s';font-style:normal;font-weight:%s;font-display:block;src:url(data:font/woff2;base64,%s) format('woff2');}" % (fam, w, b))
    return '\n'.join(out) + '\n'

html = read('src', 'layout.html')
for token, value in [
    ('/*__STYLES__*/', fonts() + read('src', 'styles.css')),
    ('/*__SNAPSHOT__*/', safe_json(('build', 'snapshot.json'))),
    ('/*__RESULTS__*/', safe_json(('build', 'results.json'))),
    ('/*__RANKER__*/', safe_js(read('src', 'ranker.js'))),
    ('/*__APP__*/', safe_js(read('src', 'app.js'))),
]:
    assert html.count(token) == 1, token
    html = html.replace(token, value)
os.makedirs(os.path.join(ROOT, 'dist'), exist_ok=True)
out = os.path.join(ROOT, 'dist', 'card-offers.html')
open(out, 'w', encoding='utf-8').write(html)
print(f'wrote {out} ({len(html.encode()) / 1024:.0f} KB)')
