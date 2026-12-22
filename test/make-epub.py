"""Writes test/fixtures/lamplighter.epub: an EPUB 3 with a cover, title page, copyright page, contents,
three chapters (one with a figure and caption, one with a tiny ornament and an SVG-wrapped picture)
and back matter."""
import json
import sys
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

out = Path(sys.argv[1])
book = json.loads(sys.argv[2])


def page(title, body, etype=''):
    t = f' epub:type="{etype}"' if etype else ''
    return f'''<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>{escape(title)}</title></head>
<body{t}>{body}</body></html>'''


docs = [
    ('cover.xhtml', 'Cover', '<div><img src="images/cover.png" alt="Cover"/></div>', 'cover'),
    ('title.xhtml', 'Title', '<h1>The Lamplighter</h1><p>Mara Quill</p>', ''),
    ('legal.xhtml', 'Copyright', '<p>Copyright © 2024 by Mara Quill. All rights reserved.</p><p>ISBN 978-1-23456-789-7</p><p>Published by Fogbound Press</p>', ''),
]
for i, ch in enumerate(book['chapters'], 1):
    body = f'<h1>{escape(ch["title"])}</h1>'
    for k, p in enumerate(ch['paras']):
        body += f'<p>{escape(p)}</p>'
        if i == 1 and k == 3:
            body += '<figure><img src="images/chart.png" alt="Bar chart"/><figcaption>Figure 1. Lamps relit on Hollow Street each month of the winter.</figcaption></figure>'
        if i == 2 and k == 1:
            body += '<p class="orn"><img src="images/ornament.png" alt=""/></p>'
        if i == 2 and k == 4:
            body += ('<div><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 840 560">'
                     '<image width="840" height="560" xlink:href="images/photo.png"/></svg></div>')
    docs.append((f'ch{i}.xhtml', ch['title'], body, 'bodymatter chapter'))
docs.append(('about.xhtml', 'About the Author', '<h2>About the Author</h2><p>Mara Quill lives by a river and keeps an oil lamp in the window. This is her first book, and she is at work on a second, about a ferryman.</p>', ''))
docs.append(('more.xhtml', 'Also by Mara Quill', '<h2>Also by Mara Quill</h2><p>The Ferryman’s Daughter</p><p>Salt and Lantern</p>', ''))

nav = page('Contents', '<nav epub:type="toc"><h1>Contents</h1><ol>' + ''.join(
    f'<li><a href="{f}">{escape(t)}</a></li>' for f, t, _, _ in docs) + '</ol></nav>'
    '<nav epub:type="landmarks"><ol><li><a epub:type="cover" href="cover.xhtml">Cover</a></li>'
    '<li><a epub:type="bodymatter" href="ch1.xhtml">Start</a></li></ol></nav>')

items = ''.join(f'<item id="d{k}" href="{f}" media-type="application/xhtml+xml"/>' for k, (f, *_ ) in enumerate(docs))
items += '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>'
for name in ('cover', 'chart', 'photo', 'ornament'):
    props = ' properties="cover-image"' if name == 'cover' else ''
    items += f'<item id="img-{name}" href="images/{name}.png" media-type="image/png"{props}/>'
spine = ''.join(f'<itemref idref="d{k}"/>' for k in range(len(docs)))
opf = f'''<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:test:lamplighter</dc:identifier>
<dc:title>The Lamplighter</dc:title><dc:creator>Mara Quill</dc:creator><dc:language>en</dc:language></metadata>
<manifest>{items}</manifest><spine>{spine}</spine>
<guide><reference type="copyright-page" title="Copyright" href="legal.xhtml"/></guide></package>'''

with zipfile.ZipFile(out / 'lamplighter.epub', 'w') as z:
    z.writestr(zipfile.ZipInfo('mimetype'), 'application/epub+zip', compress_type=zipfile.ZIP_STORED)
    z.writestr('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>', compress_type=zipfile.ZIP_DEFLATED)
    z.writestr('OEBPS/content.opf', opf, compress_type=zipfile.ZIP_DEFLATED)
    z.writestr('OEBPS/nav.xhtml', nav, compress_type=zipfile.ZIP_DEFLATED)
    for f, t, body, etype in docs:
        z.writestr(f'OEBPS/{f}', page(t, body, etype), compress_type=zipfile.ZIP_DEFLATED)
    for name in ('cover', 'chart', 'photo', 'ornament'):
        z.write(out / f'{name}.png', f'OEBPS/images/{name}.png', compress_type=zipfile.ZIP_DEFLATED)
