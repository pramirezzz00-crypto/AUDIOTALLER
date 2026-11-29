"""Genera static/docs/Manual-AudioTaller.pdf desde docs/manual/manual.html (índice con enlaces y marcadores).

Uso (desde la raíz del repo, con Playwright instalado y Microsoft Edge o Chrome):
    python docs/manual/herramientas/build_pdf.py
"""
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[3]
html = root / 'docs' / 'manual' / 'manual.html'
out = root / 'static' / 'docs' / 'Manual-AudioTaller.pdf'
footer = ('<div style="width:100%;font:8px Segoe UI,Arial;color:#888;padding:0 16mm;display:flex;justify-content:space-between">'
          '<span>Manual de AudioTaller · 0.3.2 beta</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>')
with sync_playwright() as p:
    for channel in ('msedge', 'chrome', None):
        try:
            browser = p.chromium.launch(channel=channel) if channel else p.chromium.launch()
            break
        except Exception:
            continue
    page = browser.new_page()
    page.goto(html.as_uri(), wait_until='networkidle')
    page.pdf(path=str(out), format='A4', print_background=True, outline=True, tagged=True, display_header_footer=True,
             header_template='<div></div>', footer_template=footer, margin=dict(top='18mm', bottom='18mm', left='16mm', right='16mm'))
    browser.close()
print(out, out.stat().st_size // 1024, 'kB')
