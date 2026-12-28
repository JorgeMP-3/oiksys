"""MCP Apps: `ui://` widgets that present what a tool already returns.

The widget is an addition: the tool keeps its text and structured result unchanged, so a client without
MCP Apps support sees exactly what it saw before. The HTML is built in `web/` from the pinned `@oiksys/ui`
with its JS and CSS inline, and declares no CSP domains: the host's default policy leaves it no network.
It never calls tools and carries no credentials; only the visible name is filled in when it is read.
"""
from html import escape
from pathlib import Path

from mcp.server.apps import APP_MIME_TYPE, Apps
from mcp.server.mcpserver.exceptions import ResourceError
from mcp.server.mcpserver.resources import FunctionResource

from plane_mcp import branding

WIDGETS = Path(__file__).parent / 'widgets'
BRAND_PLACEHOLDER = '__OIKSYS_MARCA__'
WORK_ITEMS = 'ui://oiksys/piezas.html'
ANUNCIOS = 'ui://oiksys/anuncios.html'
RESULTS = 'ui://oiksys/resultados.html'
AREA = {WORK_ITEMS: 'plane', ANUNCIOS: 'anuncios', RESULTS: 'anuncios'}
# Tools whose result a widget presents; the result itself does not change.
TOOLS = {
    'whats_happening': WORK_ITEMS,
    'get_analysis_wall': ANUNCIOS,
    'get_analysis_dealer_results': RESULTS,
}


def ui(tool):
    """The `_meta` a tool carries when a widget presents its result, or None."""
    uri = TOOLS.get(tool)
    return {'ui': {'resourceUri': uri}} if uri else None


def _reader(filename):
    async def read():
        try:
            html = (WIDGETS / filename).read_text(encoding='utf-8')
        except OSError:
            raise ResourceError('Widget unavailable') from None
        if html.count(BRAND_PLACEHOLDER) < 1:
            raise ResourceError('Widget unavailable')
        return html.replace(BRAND_PLACEHOLDER, escape(branding.NAME, quote=True))
    return read


def extension():
    apps = Apps()
    apps.add_resource(FunctionResource(
        uri=WORK_ITEMS, name='piezas', title='Piezas de Plane',
        description='Tabla de piezas con su estado y responsables, solo con lo que devuelve la herramienta.',
        mime_type=APP_MIME_TYPE, meta={'ui': {'prefersBorder': True}}, fn=_reader('piezas.html')))
    apps.add_resource(FunctionResource(
        uri=ANUNCIOS, name='anuncios', title='Anuncios',
        description='Tabla de anuncios con gasto, leads, CPL y veredicto, solo con lo que devuelve la herramienta.',
        mime_type=APP_MIME_TYPE, meta={'ui': {'prefersBorder': True}}, fn=_reader('anuncios.html')))
    apps.add_resource(FunctionResource(
        uri=RESULTS, name='resultados', title='Resultados del cliente',
        description='Pedidos y leads, gasto y CPL de Meta del mes y del anterior, solo con lo que devuelve la herramienta.',
        mime_type=APP_MIME_TYPE, meta={'ui': {'prefersBorder': True}}, fn=_reader('resultados.html')))
    return apps
