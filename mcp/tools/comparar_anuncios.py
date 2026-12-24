"""Compares the connector's `analysis*` reads through Analysis and through Anuncios.

It calls two connectors of the same image, one with `ANUNCIOS_TOOLS` off (the Analysis route) and another with the reads
on (the Anuncios route), with the token of a synthetic person who can only read. For each read that can be routed it
makes the same call on both sides, follows every page and says `igual`, `difiere <fields>`, `parcial (<reason>)` or
`error`.

Rules (docs/runbooks/comparar-analysis-anuncios.md explains them):

- **Strict.** A field only one side gives, or `null` against absent, is a difference. The only exceptions are in
  `EXCEPCIONES`, by tool and field, each with its reason.
- **No data in the output.** It only names the fields in `CAMPOS[tool]`; any other key (a client, a date, an ID) comes
  out as `<clave>`. Errors give their class, never their text.
- **Complete or `parcial`.** It follows `next_cursor` to the end. If it cannot (too many pages, a repeated cursor, a
  nested cursor it does not follow or a shortened output), the verdict is `parcial`, never `igual`.
- **Exact except for amounts.** Only the fields in `IMPORTES` are rounded to the cent; the rest is compared as it is
  (times, as instants). Lists are matched by their identity and, without one, compared as a multiset in a canonical
  order.

It does not write: it only calls the reads in `plane_mcp.anuncios.READS`, and before each one it checks in `tools/list`
on both sides that the tool is announced as read-only. The 9 writes come out as `excluida`, and a tool without a route
to Anuncios as `sin ruta` with its destination.

Usage (see the runbook; only with authorization and never against a real person's connection):
    python tools/comparar_anuncios.py --analysis URL --analysis-token-file F --anuncios URL --anuncios-token-file F \\
        --workspace SLUG --proyecto UUID [--anuncio UUID] [--linea KEY] [--desde YYYY-MM-DD --hasta YYYY-MM-DD]
"""
import argparse
import base64
import hashlib
import json
import re
import sys
from datetime import date, datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from pathlib import Path
from uuid import UUID

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from plane_mcp.anuncios import ANALYSIS_ONLY, READS, WRITES  # noqa: E402  the same list the connector routes

PROTOCOL = '2025-11-25'
CLAVE = '<clave>'
MAX_RUTAS = 20
MAX_PAGINAS = 40
LIMITE = 25
CENTIMO = Decimal('0.01')
NUMERO = re.compile(r'^-?\d+(\.\d+)?$')
HORA = re.compile(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}')
CURSOR = re.compile(r'(^|_)cursor$')

# The analysis* tools that do not go through Anuncios, with their destination. They are not compared.
SIN_RUTA = {}

# The arguments of each read -------------------------------------------------------------------------------------------

# Those asked page by page with `cursor`; the value is the list that grows from page to page.
PAGINADAS = {
    'list_analysis_clients': 'results', 'list_analysis_ads': 'results', 'get_analysis_wall': 'results',
    'get_analysis_wall_readings': 'results', 'get_analysis_workspace_wall': 'results',
    'list_analysis_proposals': 'results', 'list_analysis_comments': 'results',
}
# Those that accept `detail`: asked with detail=true. Both sides run the same image, so the compact view comes from the
# same data through the same code; the detail is the whole data, without shortened texts.
CON_DETALLE = frozenset({
    'list_analysis_clients', 'list_analysis_ads', 'get_analysis_ad', 'get_analysis_totals', 'get_analysis_series',
    'get_analysis_wall', 'get_analysis_wall_readings', 'get_analysis_wall_series', 'get_analysis_workspace_wall',
    'get_analysis_heatmap', 'get_analysis_accuracy', 'get_analysis_verdict_settings', 'get_analysis_creative_patterns',
    'get_analysis_dealer_results', 'get_analysis_ad_link', 'list_analysis_history',
})


class Contexto:
    def __init__(self, workspace, proyecto, anuncio=None, linea=None, rasgo='economic_message', desde=None, hasta=None,
                 limite=LIMITE):
        self.workspace, self.proyecto, self.anuncio, self.linea, self.rasgo = workspace, proyecto, anuncio, linea, rasgo
        self.hasta = hasta or datetime.now(timezone.utc).date() - timedelta(days=1)
        self.desde = desde or self.hasta - timedelta(days=29)
        if self.desde > self.hasta or (self.hasta - self.desde).days >= 366:
            raise ValueError('la ventana va de --desde a --hasta, cerrada y de 366 días como mucho')
        if not 1 <= limite <= 50:
            raise ValueError('--limite va de 1 a 50')
        self.limite = limite


def llamadas(c):
    """The arguments of the first page of each read that can be routed, or why it is skipped. The same for both sides."""
    base = {'workspace_slug': c.workspace, 'project_id': c.proyecto}
    ventana = {'from': c.desde.isoformat(), 'to': c.hasta.isoformat()}
    periodo = {'period': 'last_30_days'}
    sin_anuncio = 'omitida (falta --anuncio)'
    ad, n = c.anuncio, c.limite
    calls = {
        'list_analysis_clients': {'workspace_slug': c.workspace, 'limit': n},
        'list_analysis_ads': {**base, 'limit': n},
        'get_analysis_ad': {**base, 'ad_id': ad} if ad else sin_anuncio,
        'get_analysis_ad_image': {**base, 'ad_id': ad, 'index': 0, 'variant': 'list'} if ad else sin_anuncio,
        'get_analysis_totals': {**base, 'filters': ventana},
        'get_analysis_series': {**base, 'filters': ventana},
        'get_analysis_wall': {**base, 'filters': periodo, 'limit': n},
        'get_analysis_wall_readings': {**base, 'filters': periodo, 'limit': n},
        'get_analysis_wall_series': {**base, 'filters': periodo},
        'get_analysis_workspace_wall': {'workspace_slug': c.workspace, 'project_ids': [c.proyecto], 'view': 'wall',
                                        'filters': periodo, 'limit': n},
        'get_analysis_heatmap': {**base, 'filters': periodo},
        'get_analysis_accuracy': base,
        'get_winning_ads': base,
        'list_analysis_history': {**base, 'filters': ventana},
        'get_analysis_dealer_results': {**base, 'month': c.hasta.strftime('%Y-%m')},
        'get_analysis_crm_gap_alert': {**base, 'from_date': c.desde.isoformat(), 'to_date': c.hasta.isoformat()},
        'get_analysis_ad_link': {**base, 'ad_id': ad} if ad else sin_anuncio,
        'get_analysis_ingestion_health': base,
        'list_analysis_proposals': {**base, 'limit': n},
        'get_analysis_verdict_settings': base,
        'list_analysis_comments': {**base, 'limit': n},
        'get_analysis_creative_patterns': ({**base, 'business_line': c.linea, 'from_date': c.desde.isoformat(),
                                            'to_date': c.hasta.isoformat(), 'feature': c.rasgo}
                                           if c.linea else 'omitida (falta --linea)'),
    }
    return {name: {**args, 'detail': True} if isinstance(args, dict) and name in CON_DETALLE else args
            for name, args in calls.items()}


# The fields that can be named, by tool They come from the connector's projections (`_analysis_compact`,
# `_analysis_heatmap`, `_anuncios_reads`) and from the contracts the parity tests reproduce (test_a8_anuncios,
# test_f117*, test_f122, test_f123). A key that is not here comes out as `<clave>`: if it is a real field, add it here.

SOBRE = frozenset({
    'schema', 'schema_version', 'mode', 'project_id', 'project_ids', 'project_name', 'client', 'client_id', 'count',
    'group_count', 'next_cursor', 'has_more', 'changed', 'mixed_timezones', 'by', 'filters', 'period', 'periods',
    'from', 'to', 'ad_id', 'connector', 'configured', 'unqueried_accounts', 'size_note', 'truncated_fields',
    'ai_provenance_note', 'notice', 'status', 'reason', 'results', 'groups', 'items', 'id', 'name', 'key',
    'timezone', 'timezone_name', 'comparison_from', 'comparison_to', 'observed_at', 'measured_at', 'can_write',
    'can_edit', 'can_decide', 'omitted', 'individual_context_read', 'omitted_rows', 'detail',
    # the filters the answers return (`filters`)
    'account_id', 'definition_id', 'data_origin', 'provider', 'group_by', 'view', 'effective_status', 'search',
    'campaign_id', 'adset_id', 'inventory_state', 'include_context', 'granularity', 'cohort', 'brand', 'link_state',
    'order', 'ai', 'group', 'verdict', 'include', 'ad', 'limit', 'cursor',
})
CUENTAS = frozenset({
    'accounts', 'account', 'account_ids', 'external_account_id', 'currency', 'inventory_generation', 'projects',
    'definition', 'definitions', 'attribution_window', 'action_report_time', 'lead_rule_version', 'calendars',
    'concept', 'contexts', 'windows', 'window', 'account_windows', 'context', 'analysis_context',
})
METRICAS = frozenset({
    'metrics', 'current', 'previous', 'change', 'spend', 'leads', 'cpl', 'ctr', 'impressions', 'clicks', 'cpm',
    'spend_percent', 'leads_percent', 'cpl_percent', 'cpl_change_pct', 'coverage', 'previous_coverage',
    'requested_days', 'queried_days', 'days_with_rows', 'failed_days', 'partial_days', 'retained_rows',
    'delivery_coverage', 'query', 'delivery', 'totals', 'campaign', 'series', 'days', 'date', 'levels', 'hours',
    'hour', 'hour_label', 'hour_start', 'utc_offset', 'ambiguous', 'ambiguity', 'local_hour', 'start', 'end',
    'utc_start', 'utc_end', 'offset', 'fold', 'step_days', 'hourly_status', 'hourly_coverage',
    'metric_availability', 'last_metrics_at', 'data_until', 'last_successful_sync', 'reconciliation', 'attention',
    'at_stake', 'reference', 'reference_line', 'quiet', 'kpis', 'ads', 'by_verdict', 'cohort_counts', 'delivering',
    'not_delivering', 'rejected', 'facets', 'card_series',
})
VEREDICTO = frozenset({
    'class', 'cause', 'trend', 'rule_version', 'model', 'source', 'confidence', 'probabilities', 'good', 'bad',
    'watch', 'warn', 'uncertain', 'doubt_threshold', 'run_id', 'at', 'read_at', 'age_seconds', 'missing_reason',
    'effective_verdict', 'judgement', 'action', 'agreement', 'advice', 'reader', 'label',
})
ANUNCIO = frozenset({
    'external_ad_id', 'work_item', 'link_revision', 'work_discrepancy', 'thumbnail', 'url', 'list', 'width',
    'height', 'creative', 'composition', 'format', 'image_count', 'images', 'index', 'cover', 'created_time',
    'business_line', 'activity', 'grapheus', 'state', 'updated_at', 'ad_url', 'comment_count', 'budget_context',
    'can_link', 'ad_preview_enabled',
})
MURO = SOBRE | CUENTAS | METRICAS | VEREDICTO | ANUNCIO

CAMPOS = {
    'get_winning_ads': SOBRE | CUENTAS | METRICAS | ANUNCIO | {
        'classification_unit', 'policy', 'cohorts', 'winners', 'losers', 'insufficient', 'unresolved',
        'unsupported_activity', 'availability', 'numeric', 'visual', 'more', 'label', 'scope', 'href',
        'media', 'formats', 'image', 'tool', 'arguments', 'variant', 'creative_attribution', 'reference',
        'basis', 'activity', 'state', 'reasons', 'explanations', 'coverage', 'cpl_upper80', 'ratio'},
    'list_analysis_history': SOBRE | CUENTAS | METRICAS | {
        'kind', 'unresolved_rows', 'definition_status', 'last_observed_at', 'rows', 'reach', 'frequency',
        'reach_unavailable', 'non_additive_reason'},
    'list_analysis_clients': SOBRE | {'projects'},
    'list_analysis_ads': MURO,
    'get_analysis_ad': MURO,
    'get_analysis_ad_image': frozenset({'imagen', 'mime', 'bytes'}),
    'get_analysis_totals': SOBRE | CUENTAS | METRICAS,
    'get_analysis_series': SOBRE | CUENTAS | METRICAS,
    'get_analysis_wall': MURO,
    'get_analysis_wall_readings': MURO,
    'get_analysis_wall_series': SOBRE | CUENTAS | METRICAS,
    'get_analysis_workspace_wall': MURO,
    'get_analysis_heatmap': SOBRE | CUENTAS | METRICAS | {
        'retention_days', 'metric', 'totals_by_day', 'totals_by_hour', 'top_hours_by_spend', 'top_days_by_spend',
        'weekday', 'value', 'observed_cells', 'cells', 'rows'},
    'get_analysis_dealer_results': SOBRE | CUENTAS | METRICAS | {'month', 'orders', 'orders_status', 'pedidos', 'source'},
    'get_analysis_crm_gap_alert': SOBRE | METRICAS | {'thresholds', 'absolute', 'relative', 'project', 'lines', 'vehicle', 'meta_unallocated', 'can_edit_thresholds'},
    'get_analysis_ad_link': SOBRE | ANUNCIO | {'revision', 'current_revision', 'work_item_unavailable', 'creative_confirmation'},
    'get_analysis_accuracy': SOBRE | {
        'prediction_days', 'outcome_days', 'configuration', 'reconstructed', 'corrections', 'reader_labels', 'jev',
        'rows', 'readers', 'hits', 'cases', 'percent', 'ads', 'excluded', 'not_measured', 'projects'},
    'get_analysis_ingestion_health': SOBRE | CUENTAS | {
        'families', 'family', 'daily', 'hourly', 'receipts', 'retained', 'devices', 'platforms', 'availability',
        'lead_mismatches', 'budgets', 'budget_snapshots', 'closed_dates', 'expected', 'present', 'missing', 'images',
        'stored', 'total', 'with_images', 'without_images', 'last_date', 'first_date', 'dates', 'state'},
    'list_analysis_proposals': SOBRE | {
        'proposal_id', 'state', 'rule', 'change_bps', 'revision', 'generated_on', 'created_at', 'decided_at',
        'evidence', 'decisions', 'evidence_hash', 'expires_at', 'decision', 'decided_by', 'actor'} | VEREDICTO,
    'get_analysis_verdict_settings': SOBRE | {
        'mine', 'project', 'project_provenance', 'source', 'exported_at', 'edited_at', 'effective', 'sources',
        'rule_defaults', 'bounds', 'jev', 'can_edit_project', 'min', 'max', 'cpl_target', 'cpl_target_vn',
        'cpl_target_vo', 'cpl_target_posventa', 'burning_multiplier', 'warn_multiplier', 'jev_proposal_threshold'},
    'list_analysis_comments': SOBRE | {
        'comment_id', 'correction', 'author', 'source', 'body', 'created_at', 'edited_at', 'can_edit'},
    'get_analysis_creative_patterns': SOBRE | {
        'scope', 'business_line', 'evidence_hash', 'ranking_allowed', 'policy', 'interval', 'evidence', 'reasons',
        'cohorts', 'coverage', 'eligible_ad_days', 'total_spend', 'metrics', 'cpl', 'cpl_reason', 'leads', 'spend',
        'examples', 'ad_name', 'individual_context', 'feature', 'value', 'size', 'excluded_spend', 'cohort_id',
        'group_id'},
}

# Rounding: only amounts, to the cent. The rest is compared exactly.
IMPORTES = frozenset({'spend', 'cpl', 'cpm', 'at_stake', 'reference', 'total_spend', 'excluded_spend', 'cpl_target',
                      'cpl_target_vn', 'cpl_target_vo', 'cpl_target_posventa'})
REDONDEO = {name: IMPORTES for name in READS}
# The heatmap is asked with metric=spend: its `value` is the spend (`_analysis_heatmap.summarize_heatmap`).
REDONDEO['get_analysis_heatmap'] = IMPORTES | {'value'}

# The exceptions: by tool and by field (the path as it comes out), with their reason `ignorar`: neither its presence nor
# its value is compared. `solo-anuncios`: it can be missing in Analysis; if both give it, it is compared. Nothing else:
# a field Anuncios does not give yet is not an exception, it is a difference to explain.

ESQUEMA = ('ignorar', 'cada lado nombra su esquema (analysis.* frente a oiksys-ads.*); A8 lo da por hecho '
                      '(test_a8_anuncios)')
SOBRE_MODO = ('solo-anuncios', "Anuncios añade el sobre mode='ads' (_anuncios_reads.envelope); Analysis solo lo da en "
                               'el muro y la ficha. Si los dos lo dan, se compara')
AVISO = ('ignorar', 'aviso del MCP sobre el tamaño en bytes de la página, no un dato')
MINIATURA = ('ignorar', 'Analysis apunta a su almacén y Anuncios deja url=None con reason=served_by_anuncios '
                        '(test_a8_anuncios.test_ad_same_shape); la imagen se compara aparte, por bytes, en '
                        'get_analysis_ad_image')

EXCEPCIONES = {name: {} for name in READS}
for _name in READS - {'get_analysis_ad_image'}:
    EXCEPCIONES[_name]['size_note'] = AVISO
for _name in READS - {'get_analysis_creative_patterns', 'get_analysis_ad_image'}:
    EXCEPCIONES[_name]['schema'] = ESQUEMA
for _name in ('get_analysis_ad', 'get_analysis_totals', 'get_analysis_series', 'get_analysis_wall',
              'get_analysis_wall_readings', 'get_analysis_wall_series', 'list_analysis_ads',
              'get_analysis_ingestion_health', 'list_analysis_proposals', 'get_analysis_verdict_settings',
              'list_analysis_comments'):
    EXCEPCIONES[_name]['mode'] = SOBRE_MODO
EXCEPCIONES['list_analysis_proposals']['schema_version'] = ESQUEMA
EXCEPCIONES['list_analysis_comments']['schema_version'] = ESQUEMA
EXCEPCIONES['get_analysis_ad'].update({
    'ad.thumbnail': MINIATURA, 'ad.creative.images[].list': MINIATURA, 'ad.creative.images[].detail': MINIATURA})
EXCEPCIONES['get_analysis_creative_patterns']['cohorts[].groups[].examples.items[].ad_name'] = (
    'solo-anuncios', 'Anuncios añade el nombre del anuncio a cada ejemplo (test_f123_anuncios); el resto del ejemplo '
                     'se compara')
del _name

# Keys that match the elements of a list, in order of preference.
IDENTIDAD = ('id', 'ad_id', 'project_id', 'client_id', 'account_id', 'proposal_id', 'comment_id', 'date', 'key',
             'index', 'hour', 'weekday', 'reader', 'verdict')


# Comparison -----------------------------------------------------------------------------------------------------------

class Diferencias:
    def __init__(self):
        self.rutas, self.excepciones = set(), set()

    def __bool__(self):
        return bool(self.rutas)


class Regla:
    """What is needed to compare a tool: its names, its amounts and its exceptions."""

    def __init__(self, herramienta):
        self.campos = CAMPOS.get(herramienta, frozenset())
        self.importes = REDONDEO.get(herramienta, IMPORTES)
        self.excepciones = EXCEPCIONES.get(herramienta, {})

    def nombre(self, key):
        return key if isinstance(key, str) and key in self.campos else CLAVE

    def excepcion(self, path):
        return self.excepciones.get(path, (None, None))[0]


def _sub(path, name):
    return f'{path}.{name}' if path else name


def _escalar(value, path, regla):
    """A comparable value: amounts to the cent; times as an instant in UTC; the rest, as it is and with its type."""
    field = path.rsplit('.', 1)[-1].removesuffix('[]')
    if isinstance(value, bool) or value is None:
        return ('b' if isinstance(value, bool) else 'z', value)
    if field in regla.importes and (isinstance(value, (int, float)) or isinstance(value, str) and NUMERO.match(value)):
        try:
            return ('importe', Decimal(str(value)).quantize(CENTIMO, rounding=ROUND_HALF_UP))
        except InvalidOperation:
            pass
    if isinstance(value, str) and HORA.match(value):
        try:
            moment = datetime.fromisoformat(value.replace('Z', '+00:00'))
        except ValueError:
            return ('s', value)
        return ('hora', (moment.astimezone(timezone.utc) if moment.tzinfo else moment).isoformat())
    if isinstance(value, (int, float)):
        return ('n', value)
    return ('s', value)


def _canonico(value, path, regla):
    """The canonical form of an element of a list without identity, to sort it and count it as a multiset.

    What has an exception stays out: inside a list without identity it cannot be known which element lacks it."""
    if isinstance(value, dict):
        out = {}
        for key, item in value.items():
            sub = _sub(path, regla.nombre(key))
            if regla.excepcion(sub) is None:
                out[str(key)] = _canonico(item, sub, regla)
        return out
    if isinstance(value, list):
        return sorted((_canonico(item, path + '[]', regla) for item in value), key=_orden)
    kind, scalar = _escalar(value, path, regla)
    return [kind, str(scalar)]


def _orden(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=False)


def _identidad(left, right):
    elements = left + right
    if not elements or not all(isinstance(e, dict) for e in elements):
        return None
    for key in IDENTIDAD:
        for side in (left, right):
            if any(key not in e for e in side):
                break
            values = [e[key] for e in side]
            if any(v is None or isinstance(v, (dict, list, bool)) for v in values) or len(set(map(str, values))) != len(values):
                break
        else:
            return key
    return None


def comparar(analysis, anuncios, herramienta=None, *, regla=None, path=''):
    out = Diferencias()
    _comparar(analysis, anuncios, path, out, regla or Regla(herramienta))
    return out


def _comparar(a, b, path, out, regla):
    if isinstance(a, dict) and isinstance(b, dict):
        for key in sorted(set(a) | set(b), key=str):
            sub = _sub(path, regla.nombre(key))
            kind = regla.excepcion(sub)
            if kind == 'ignorar':  # only said if it has covered a difference
                if (key in a) != (key in b) or comparar(a[key], b[key], regla=regla, path=sub):
                    out.excepciones.add(sub)
                continue
            if key not in b:
                out.rutas.add(sub + ':solo-analysis')
            elif key not in a:
                if kind == 'solo-anuncios':
                    out.excepciones.add(sub)
                else:
                    out.rutas.add(sub + ':solo-anuncios')
            else:
                _comparar(a[key], b[key], sub, out, regla)
        return
    if isinstance(a, list) and isinstance(b, list):
        sub = path + '[]'
        key = _identidad(a, b)
        if key:
            left, right = {str(e[key]): e for e in a}, {str(e[key]): e for e in b}
            if set(left) != set(right):
                out.rutas.add(sub + ':elementos')
            for ident in sorted(set(left) & set(right)):
                _comparar(left[ident], right[ident], sub, out, regla)
        else:
            left = sorted((_orden(_canonico(e, sub, regla)) for e in a))
            right = sorted((_orden(_canonico(e, sub, regla)) for e in b))
            if left != right:
                out.rutas.add(sub + ':elementos')
        return
    if isinstance(a, (dict, list)) or isinstance(b, (dict, list)):
        out.rutas.add((path or '.') + ':tipo')
        return
    if _escalar(a, path, regla) != _escalar(b, path, regla):
        out.rutas.add(path or '.')


def _lista(paths):
    paths = sorted(paths)
    shown = ', '.join(paths[:MAX_RUTAS])
    return shown + (f' … (+{len(paths) - MAX_RUTAS})' if len(paths) > MAX_RUTAS else '')


def veredicto(diferencias, parcial=()):
    """`igual`, `difiere …` or `parcial (…)`. An incomplete comparison is never `igual`."""
    if parcial:
        line = f'parcial ({_lista(parcial)})'
        if diferencias:
            line += f'; difiere {_lista(diferencias.rutas)}'
    elif diferencias:
        line = f'difiere {_lista(diferencias.rutas)}'
    else:
        line = 'igual'
    if diferencias.excepciones:
        line += f' [excepciones: {_lista(diferencias.excepciones)}]'
    return line


# Cobertura -----------------------------------------------------------------------------------------------------

def cursores(value, regla, path=''):
    """The paths of the cursors left unfollowed (or a true `has_more`) in an answer already walked."""
    found = set()
    if isinstance(value, dict):
        for key, item in value.items():
            sub = _sub(path, regla.nombre(key))
            if isinstance(key, str) and ((CURSOR.search(key) and item not in (None, '')) or
                                         (key == 'has_more' and item is True)):
                found.add(sub)
            else:
                found |= cursores(item, regla, sub)
    elif isinstance(value, list):
        for item in value:
            found |= cursores(item, regla, path + '[]')
    return found


def recortes(value):
    """If the connector shortened the output (`truncated_fields`), the comparison is not complete."""
    if isinstance(value, dict) and value.get('truncated_fields'):
        return {'salida recortada, baja --limite'}
    return set()


# A read-only MCP client -----------------------------------------------------------------------------------------------

class ErrorLado(Exception):
    """A failure on one side. Only its class (http, jsonrpc, herramienta, red…), never the text it brings."""


class Lado:
    """A connector. `post(body)` sends a JSON-RPC and returns the HTTP response (httpx or the tests' TestClient)."""

    def __init__(self, nombre, post):
        self.nombre, self._post, self._lecturas, self._id = nombre, post, None, 0

    def _rpc(self, method, params):
        self._id += 1
        try:
            response = self._post({'jsonrpc': '2.0', 'id': self._id, 'method': method, 'params': params})
        except httpx.HTTPError:
            raise ErrorLado('red') from None
        if response.status_code != 200:
            raise ErrorLado(f'http {response.status_code}')
        try:
            body = response.json()
        except ValueError:
            raise ErrorLado('respuesta no JSON') from None
        if not isinstance(body, dict) or 'error' in body or not isinstance(body.get('result'), dict):
            code = body.get('error', {}).get('code') if isinstance(body, dict) and isinstance(body.get('error'), dict) else None
            raise ErrorLado(f'jsonrpc {code}' if isinstance(code, int) else 'jsonrpc')
        return body['result']

    def lecturas(self):
        """The tools this connector announces as read-only (`readOnlyHint`)."""
        if self._lecturas is None:
            names, cursor = set(), None
            for _ in range(50):
                result = self._rpc('tools/list', {'cursor': cursor} if cursor else {})
                for tool in result.get('tools') or []:
                    if isinstance(tool, dict) and (tool.get('annotations') or {}).get('readOnlyHint') is True:
                        names.add(tool.get('name'))
                cursor = result.get('nextCursor')
                if not cursor:
                    break
            self._lecturas = frozenset(names)
        return self._lecturas

    def llamar(self, name, arguments):
        if name not in READS:
            raise ErrorLado('no es una lectura enrutable')  # a write is never called
        if name not in self.lecturas():
            raise ErrorLado('no se anuncia de solo lectura')
        result = self._rpc('tools/call', {'name': name, 'arguments': arguments})
        if result.get('isError'):
            raise ErrorLado('herramienta')
        if isinstance(result.get('structuredContent'), dict):
            return result['structuredContent']
        images = [c for c in result.get('content') or [] if isinstance(c, dict) and c.get('type') == 'image']
        if images:  # get_analysis_ad_image: the type and the bytes are compared, without keeping them
            return {'imagen': [{'mime': c.get('mimeType'),
                                'bytes': hashlib.sha256(base64.b64decode(c.get('data') or '')).hexdigest()}
                               for c in images]}
        raise ErrorLado('respuesta sin contenido estructurado')

    def leer(self, name, arguments):
        """The whole read: all its pages, with the paged list joined, and the reasons why it is not complete."""
        first = self.llamar(name, arguments)
        lista = PAGINADAS.get(name)
        if not lista:
            return first, recortes(first)
        rows, seen, value, parcial = [], set(), first, set()
        for page in range(MAX_PAGINAS):
            parcial |= recortes(value)
            page_rows = value.get(lista)
            if not isinstance(page_rows, list):
                parcial.add('lista de página inválida')
                break
            rows.extend(page_rows)
            nested = {k: v for k, v in value.items() if k not in ('next_cursor', 'has_more')}
            parcial |= {f'cursor sin seguir en {path}' for path in cursores(nested, Regla(name))}
            cursor = value.get('next_cursor')
            if cursor in (None, ''):
                if value.get('has_more') is True:
                    parcial.add('hay más páginas sin cursor')
                break
            if not isinstance(cursor, str) or cursor in seen:
                parcial.add('cursor repetido')
                break
            seen.add(cursor)
            if page + 1 == MAX_PAGINAS:
                parcial.add(f'más de {MAX_PAGINAS} páginas')
                break
            value = self.llamar(name, {**arguments, 'cursor': cursor})
        # The envelope is the first page's; the cursors have already been followed and shortening already counts as
        # `parcial`.
        merged = {k: v for k, v in first.items() if k not in ('next_cursor', 'has_more', 'truncated_fields')}
        merged[lista] = rows
        return merged, parcial


def http_lado(nombre, url, token_file):
    token = Path(token_file).read_text(encoding='utf-8').strip()
    if not token or any(ch.isspace() for ch in token):
        raise SystemExit(f'el token de {nombre} está vacío o tiene espacios')
    headers = {'Authorization': 'Bearer ' + token, 'Accept': 'application/json, text/event-stream',
               'Content-Type': 'application/json', 'MCP-Protocol-Version': PROTOCOL}
    http = httpx.Client(timeout=60, trust_env=False, follow_redirects=False)
    return Lado(nombre, lambda body: http.post(url, headers=headers, json=body))


# Running it -----------------------------------------------------------------------------------------------------------

def sin_datos(name, value):
    if not isinstance(value, dict):
        return False
    if not value:
        return True
    if name in PAGINADAS:
        return isinstance(value.get(PAGINADAS[name]), list) and not value[PAGINADAS[name]]
    if name == 'get_analysis_dealer_results':
        return all(isinstance(value.get(k), dict) and value[k].get('orders') is None and
                   not (value[k].get('metrics') or {}).get('groups') and not value[k].get('groups')
                   for k in ('current', 'previous'))
    if name == 'get_analysis_crm_gap_alert':
        return value.get('status') in ('not_calculable', 'unavailable')
    return False


def comparar_lectura(name, analysis_value, anuncios_value, parcial=()):
    """The verdict of a read already made on both sides."""
    regla = Regla(name)
    pending = set(parcial)
    for side, value in (('analysis', analysis_value), ('anuncios', anuncios_value)):
        pending |= {f'{side}: {motivo}' for motivo in recortes(value)}
        pending |= {f'{side}: cursor sin seguir en {path}' for path in cursores(value, regla)}
    # `truncated_fields` already counts as partial; the rest is compared.
    left, right = ({k: v for k, v in value.items() if k != 'truncated_fields'} if isinstance(value, dict) else value
                   for value in (analysis_value, anuncios_value))
    differences = comparar(left, right, name)
    if not pending and not differences and sin_datos(name, left) and sin_datos(name, right):
        return 'sin datos'
    return veredicto(differences, sorted(pending))


def ejecutar(analysis, anuncios, contexto):
    """A line for each analysis* tool: the reads compared, the writes excluded and the tools without a route."""
    lines = []
    for name, arguments in sorted(llamadas(contexto).items()):
        if isinstance(arguments, str):
            lines.append((name, arguments))
            continue
        results, errors, parcial = {}, [], set()
        for side in (analysis, anuncios):
            try:
                results[side.nombre], motivos = side.leer(name, arguments)
            except ErrorLado as exc:
                errors.append(f'{side.nombre}: {exc}')
            else:
                parcial |= {f'{side.nombre}: {m}' for m in motivos}
        if errors:
            lines.append((name, 'error ' + '; '.join(errors)))
        else:
            lines.append((name, comparar_lectura(name, results[analysis.nombre], results[anuncios.nombre], parcial)))
    lines += [(name, 'excluida (escritura)') for name in sorted(WRITES)]
    lines += [(name, 'excluida (Meta)') for name in sorted(ANALYSIS_ONLY)]
    lines += [(name, f'sin ruta ({destino})') for name, destino in sorted(SIN_RUTA.items())]
    return lines


def main(argv=None):
    parser = argparse.ArgumentParser(description='Compara las lecturas analysis* del MCP por Analysis y por Anuncios.')
    parser.add_argument('--analysis', required=True, help='URL /mcp del MCP con ANUNCIOS_TOOLS apagado')
    parser.add_argument('--analysis-token-file', required=True)
    parser.add_argument('--anuncios', required=True, help='URL /mcp del MCP con las lecturas encendidas')
    parser.add_argument('--anuncios-token-file', required=True)
    parser.add_argument('--identidad-sintetica-confirmada', action='store_true',
                        help='afirma que ambos tokens pertenecen a la identidad sintética, nunca a una persona real')
    parser.add_argument('--workspace', required=True)
    parser.add_argument('--proyecto', required=True, type=lambda v: str(UUID(v)))
    parser.add_argument('--anuncio', type=lambda v: str(UUID(v)))
    parser.add_argument('--linea', help='línea de negocio para get_analysis_creative_patterns')
    parser.add_argument('--rasgo', default='economic_message')
    parser.add_argument('--desde', type=date.fromisoformat)
    parser.add_argument('--hasta', type=date.fromisoformat)
    parser.add_argument('--limite', type=int, default=LIMITE, help='filas por página de las lecturas paginadas (1-50)')
    args = parser.parse_args(argv)
    if not args.identidad_sintetica_confirmada:
        parser.error('confirma que ambos tokens pertenecen a la identidad sintética')
    if args.analysis.rstrip('/') == args.anuncios.rstrip('/'):
        parser.error('--analysis y --anuncios tienen que ser dos MCP distintos')
    try:
        contexto = Contexto(args.workspace, args.proyecto, args.anuncio, args.linea, args.rasgo, args.desde, args.hasta,
                            args.limite)
    except ValueError as exc:
        parser.error(str(exc))
    lines = ejecutar(http_lado('analysis', args.analysis, args.analysis_token_file),
                     http_lado('anuncios', args.anuncios, args.anuncios_token_file), contexto)
    for name, line in lines:
        print(f'{name}: {line}')
    counts = {}
    for _, line in lines:
        kind = 'sin datos' if line == 'sin datos' else ('sin ruta' if line.startswith('sin ruta') else line.split(' ', 1)[0])
        counts[kind] = counts.get(kind, 0) + 1
    print('resumen: ' + ', '.join(f'{k} {v}' for k, v in sorted(counts.items())))
    # 0 only if everything compared is igual: difiere, parcial and error give 1.
    return 0 if set(counts) <= {'igual', 'excluida', 'omitida', 'sin ruta'} else 1


if __name__ == '__main__':
    sys.exit(main())
