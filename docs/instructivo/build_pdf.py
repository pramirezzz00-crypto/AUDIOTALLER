"""Genera static/docs/Instructivo-Portal-del-artista-AudioTaller.pdf desde docs/instructivo/instructivo-portal.html.

El texto para la IA se toma de static/docs/prompt-asistencia-ia-portal.txt (el mismo que copia la app).
Uso (desde la raíz del repo, con Playwright y Microsoft Edge o Chrome):
    python docs/instructivo/build_pdf.py
"""
import base64
import html
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[2]
source = Path(__file__).with_name('instructivo-portal.html')
prompt = (root / 'static' / 'docs' / 'prompt-asistencia-ia-portal.txt').read_text(encoding='utf-8').strip()
prompt_auto = (root / 'static' / 'docs' / 'prompt-ia-automatica-portal.txt').read_text(encoding='utf-8').strip()
page_html = source.read_text(encoding='utf-8').replace('{{PROMPT}}', html.escape(prompt)).replace('{{PROMPT_AUTO}}', html.escape(prompt_auto))
built = Path(__file__).with_name('_instructivo-armado.html')
built.write_text(page_html, encoding='utf-8')
out = root / 'static' / 'docs' / 'Instructivo-Portal-del-artista-AudioTaller.pdf'
logo = base64.b64encode((root / 'static' / 'branding' / 'AudioTaller.png').read_bytes()).decode()
header = ('<div style="width:100%;font:8px Segoe UI,Arial;color:#888;padding:0 15mm;display:flex;justify-content:space-between;align-items:center">'
          '<span>AudioTaller · Instructivo del Portal del artista</span>'
          f'<span style="display:flex;align-items:center;gap:4px;font-weight:600;color:#333"><img src="data:image/png;base64,{logo}" style="width:12px;height:12px">AudioTaller</span></div>')
footer = ('<div style="width:100%;font:8px Segoe UI,Arial;color:#888;padding:0 15mm;text-align:right">'
          'Página <span class="pageNumber"></span> de <span class="totalPages"></span></div>')
try:
    with sync_playwright() as p:
        for channel in ('msedge', 'chrome', None):
            try:
                browser = p.chromium.launch(channel=channel) if channel else p.chromium.launch()
                break
            except Exception:
                continue
        page = browser.new_page()
        page.goto(built.as_uri(), wait_until='networkidle')
        page.pdf(path=str(out), format='A4', print_background=True, outline=True, tagged=True, display_header_footer=True,
                 header_template=header, footer_template=footer, margin=dict(top='16mm', bottom='18mm', left='15mm', right='15mm'))
        browser.close()
finally:
    built.unlink(missing_ok=True)
print(out, out.stat().st_size // 1024, 'kB')
