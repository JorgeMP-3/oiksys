"""The pages of the connector that the build does not make: an error the browser cannot take back to the application.

They wear the stylesheet of the consent page (mcp/web), so whoever connects an assistant sees one thing all the way.
"""

import re
from functools import lru_cache
from html import escape
from pathlib import Path

from fastapi.responses import HTMLResponse

BUILT = Path(__file__).parent / 'connect_web'
HEADERS = {'Cache-Control': 'no-store', 'Pragma': 'no-cache', 'Referrer-Policy': 'no-referrer',
           'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
           'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}
# With no-referrer a browser sends `Origin: null` with the form, and the consent needs the exact one. The address of this
# page has nothing to hide: the assertion goes in the fragment, which no Referer carries.
CONSENT_HEADERS = {**HEADERS, 'Referrer-Policy': 'same-origin'}


@lru_cache
def stylesheet() -> str:
    """The link to the stylesheet, as the consent page has it: its name carries the fingerprint of what it holds."""
    try:
        return ''.join(re.findall(r'<link rel="stylesheet"[^>]*>', (BUILT / 'index.html').read_text('utf-8')))
    except FileNotFoundError:   # the code without its image: the page is readable all the same
        return ''


DOOR_FULL = 'Por ahora no hay sitio para conectar más asistentes. Inténtalo más tarde.'
REQUEST_TOO_LARGE = 'Los datos para conectar el asistente son demasiado largos.'


def unknown_client_page() -> HTMLResponse:
    return error_page('OikSys no reconoce este registro.',
                      action='En tu asistente, quita la conexión con OikSys y vuelve a añadirla.')


def error_page(message: str, status_code: int = 400, *, action='Vuelve a conectar desde tu asistente.') -> HTMLResponse:
    return HTMLResponse(
        '<!doctype html><html lang="es"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Conectar asistente</title>'
        + stylesheet() + '</head><body class="ox"><main class="page"><h1>No se ha podido conectar</h1>'
        '<p role="alert">' + escape(message) + '</p><p>' + escape(action) + '</p></main></body></html>',
        status_code=status_code, headers=HEADERS)
