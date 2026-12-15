"""Assemble the public single-file index.html; no network, tests or secret content."""
from pathlib import Path
import argparse
import base64
import json
import re

ROOT = Path(__file__).resolve().parents[1]

def data_uri_png(path: Path) -> str:
    return 'data:image/png;base64,' + base64.b64encode(path.read_bytes()).decode('ascii')

def build(preview=False, output_path=None):
    web = ROOT / 'web'
    read = lambda name: (web / name).read_text(encoding='utf-8')
    favicon_uri = data_uri_png(ROOT / 'favicon.png')
    brand_uri = data_uri_png(web / 'brand-icon.png')
    og_logo = 'https://coolnut-academy.github.io/MomentLab-Classroom/Logo.png'
    owner_text = 'นายสาธิต ศิริวัชน์ โรงเรียนห้องสอนศึกษา ในพระอุปถัมภ์ฯ'
    page = (
        '<!doctype html>\n'
        '<html lang="th" data-theme="light"><head>'
        '<meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        '<meta name="theme-color" content="#ffffff">'
        f'<meta name="author" content="{owner_text}">'
        f'<meta name="description" content="Moment Lab Classroom · เว็บแอปห้องเรียนฟิสิกส์ 2 (ม.4) เรื่อง โมเมนต์ของแรงและสมดุลต่อการหมุน โดย {owner_text}">'
        '<meta property="og:title" content="Moment Lab Classroom · โมเมนต์ของแรง">'
        f'<meta property="og:description" content="เว็บแอปห้องเรียนฟิสิกส์ 2 (ม.4) เรื่อง โมเมนต์ของแรงและสมดุลต่อการหมุน พัฒนาโดย {owner_text}">'
        f'<meta property="og:image" content="{og_logo}">'
        '<title>Moment Lab Classroom · โมเมนต์ของแรง</title>\n'
        f'<link rel="icon" type="image/png" sizes="64x64" href="{favicon_uri}">'
        '<link rel="apple-touch-icon" sizes="180x180" href="apple-touch-icon.png">\n'
        '<link rel="preconnect" href="https://fonts.googleapis.com">'
        '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>'
        '<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=Prompt:wght@500;600;700;800&display=swap" rel="stylesheet">\n'
        '<style>\n'
        f':root{{--ml-brand-logo:url("{brand_uri}");}}\n'
    )
    page += read('base.css') + '\n' + read('extra.css') + '\n' + read('v2.css')
    page += '\n</style></head><body>\n' + read('icons.html') + '\n' + read('body.html')
    app = read('app.js')
    if preview:
        app = re.sub(r'const DEPLOYED_URL = [^;]+;', "const DEPLOYED_URL = '';", app, count=1)
        app = 'window.__ML_SYNTHETIC_PREVIEW__ = true;\n' + app
    else:
        linked = ROOT / '.private/linked-webapp.json'
        if linked.exists():
            url = json.loads(linked.read_text(encoding='utf-8'))['url']
            app = re.sub(r'const DEPLOYED_URL = [^;]+;', lambda _: 'const DEPLOYED_URL = ' + json.dumps(url) + ';', app, count=1)
    page += '\n<script>\n' + read('beam.js') + '\n' + read('v2-client.js') + '\n' + read('v2-demo.js') + '\n' + app + '\n</script>\n</body></html>\n'
    target = Path(output_path) if output_path else (ROOT / 'index.html')
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(page, encoding='utf-8')
    return page

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--preview', action='store_true', help='Build non-redirecting synthetic preview HTML')
    parser.add_argument('--output', default='', help='Optional output file path')
    args = parser.parse_args()
    build(preview=args.preview, output_path=args.output or None)
    print(f'Built {args.output or "index.html"} (preview={args.preview}). No tests run.')
