#!/usr/bin/env python3
"""Bundle app.html + css + js into one self-contained file: labscale-standalone.html"""
import re, pathlib
root = pathlib.Path(__file__).parent
html = (root / 'app.html').read_text()
css = (root / 'css/app.css').read_text()
html = re.sub(r'<link rel="stylesheet" href="css/app.css">', lambda m: '<style>' + css + '</style>', html)
def inline(m):
    js = (root / m.group(1)).read_text().replace('</script', '<\\/script')
    return '<script>' + js + '</script>'
html = re.sub(r'<script src="(js/[^"]+)"></script>', inline, html)
# shared LabScale shell (tool switcher, settings): inline its CSS and JS; tool links then point to labscale.org
shell_css = (root / 'kit/shell.css').read_text()
html = re.sub(r'<script src="kit/shell.js"></script>', lambda m: '<style data-lsx="1">' + shell_css + '</style>' + inline(re.match(r'(.*)', 'kit/shell.js')), html)
import base64
svg = base64.b64encode((root / 'graphscale.svg').read_bytes()).decode()
uri = 'data:image/svg+xml;base64,' + svg
html = html.replace('src="graphscale.svg"', 'src="' + uri + '"').replace('href="graphscale.svg"', 'href="' + uri + '"')
html = re.sub(r'<link rel="(icon|apple-touch-icon)" href="graphscale-(32|180)\.png"[^>]*>\n?', '', html)
(root / 'labscale-standalone.html').write_text(html)
print('wrote labscale-standalone.html', len(html), 'bytes')
