"""Offer tools use the same versioned sheet as the app."""
from typing import Annotated, Any, Literal
from typing_extensions import TypedDict
from pydantic import ConfigDict, Field
from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp import actions, confirm
from plane_mcp.mcp_server import READ, WRITE
from plane_mcp.tools._common import Slug, Id, item
from plane_mcp.tools._offer_display import present, present_legal
from plane_mcp.tools._offer_actions import import_offer
from plane_mcp.tools._m2 import ConfirmToken

DecimalText = Annotated[str, Field(pattern=r'^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$')]
RateText = Annotated[str, Field(pattern=r'^(0|[1-9][0-9]{0,11})(\.[0-9]{1,4})?$')]
Positive = Annotated[int, Field(strict=True, ge=1, le=100_000_000)]
Nonnegative = Annotated[int, Field(strict=True, ge=0, le=100_000_000)]
Text = Annotated[str, Field(min_length=1, max_length=255)]
Date = Annotated[str, Field(pattern=r'^\d{4}-\d{2}-\d{2}$')]
OfferType = Literal['vn', 'vo', 'renting', 'approved']


class OfferFields(TypedDict, total=False):
    __pydantic_config__ = ConfigDict(extra='forbid')
    brand: Text | None
    model: Text | None
    trim: Text | None
    transmission: Text | None
    fuel: Text | None
    lender: Text | None
    env_label: Text | None
    engine: Text | None
    bonus_by: Text | None
    optional_services: Text | None
    included_services: Text | None
    excess_km_terms: Text | None
    provided_legal: Annotated[str, Field(min_length=1, max_length=4000)] | None
    excess_km_price: RateText | None
    vat_included: Annotated[bool, Field(strict=True)] | None
    power_cv: Nonnegative | None
    power_kw: Nonnegative | None
    term_months: Annotated[int, Field(strict=True, ge=1, le=1200)] | None
    mileage_km: Nonnegative | None
    units: Positive | None
    annual_km: Nonnegative | None
    total_km: Nonnegative | None
    monthly_payment: DecimalText | None
    down_payment: DecimalText | None
    final_payment: DecimalText | None
    financed_amount: DecimalText | None
    opening_fee_amount: DecimalText | None
    cash_price: DecimalText | None
    financed_price: DecimalText | None
    bonus_amount: DecimalText | None
    tin_pct: DecimalText | None
    tae_pct: DecimalText | None
    opening_fee_pct: DecimalText | None
    wltp_consumption_l100km: DecimalText | None
    wltp_co2_gkm: DecimalText | None
    registration_date: Date | None
    valid_until: Date | None
    opening_fee_financed: Annotated[bool, Field(strict=True)] | None


class Source(TypedDict, total=False):
    __pydantic_config__ = ConfigDict(extra='forbid')
    source: Literal['manual', 'attachment', 'url', 'description']
    status: Literal['confirmed', 'doubt']
    attachment_id: Id
    page: Annotated[int, Field(strict=True, ge=1, le=100_000)]
    quote: Annotated[str, Field(max_length=4000)]
    url: Annotated[str, Field(min_length=1, max_length=2048)]
    note: Annotated[str, Field(max_length=4000)]


Provenance = Annotated[dict[str, Source | None], Field(max_length=64)]
Revision = Annotated[int, Field(strict=True, ge=0)]


def sources_for(fields, provenance):
    # Every supplied value needs an explicit attribution, including manual values.
    # This prevents unattributed PDF/web imports; only deletion may omit a source.
    for field, value in fields.items():
        if value is not None and not provenance.get(field):
            raise ToolError(f'{field}: procedencia obligatoria; PDF: attachment_id y página o cita; web: url; manual: source=manual')
    for field, source in provenance.items():
        if source is None:
            if field in fields and fields[field] is not None:
                raise ToolError(f'{field}: cannot remove provenance from a supplied value')
            continue
        if source.get('source') not in ('manual', 'attachment', 'url', *(['description'] if field == 'provided_legal' else [])) or source.get('status') not in ('confirmed', 'doubt'):
            raise ToolError(f'{field}: supply source and status; mark doubtful values doubt')
        if source['source'] == 'attachment' and (not source.get('attachment_id') or not (source.get('page') or source.get('quote', '').strip())):
            raise ToolError(f'{field}: PDF requires attachment_id and page or quote')
        if source['source'] == 'url' and not source.get('url'):
            raise ToolError(f'{field}: web requires url')


async def attachments(bridge, path):
    result, cursor, seen = [], None, set()
    for _ in range(20):
        value = await bridge.api(path + 'attachments/', {'per_page': 50, 'include_pending': 'false',
            **({'cursor': cursor} if cursor else {})}, area='work')
        rows = value.get('results', []) if isinstance(value, dict) else value
        result.extend({'id': row['id'], 'name': (row.get('attributes') or {}).get('name', row.get('name'))}
                      for row in rows if row.get('is_uploaded') is not False)
        cursor = value.get('next_cursor') if isinstance(value, dict) and value.get('next_page_results') else None
        if not cursor:
            return result
        if cursor in seen:
            break
        seen.add(cursor)
    raise ToolError('Attachment pagination incomplete; use list_work_item_attachments to inspect this piece')


async def _read_sheet_and_legal(bridge, path):
    for _ in range(2):
        sheet = await bridge.api(path + 'offer/', area='work')
        legal = await bridge.api(path + 'offer/legal/', area='work')
        if type(legal.get('offer_revision')) is int and legal['offer_revision'] == sheet['revision']:
            return sheet, legal
    raise ToolError('offer_changed_during_read: La ficha cambió mientras se leía su legal. '
                    'Usa get_offer_sheet para volver a leerla antes de maquetar.')


async def read_offer_for_pieces(bridge, workspace_slug, project_id, work_item_id):
    """Read the sheet and legal text at the same revision.

    Uses the caller's bridge, consent and native project permissions throughout.
    Publishable headline/legal text comes only from Plane's legal endpoint.
    """
    path = item(workspace_slug, project_id, work_item_id)
    sheet, legal = await _read_sheet_and_legal(bridge, path)
    return {**present(sheet, legal), 'attachments': await attachments(bridge, path)}


def register(server, bridge):
    @server.tool(annotations=READ, structured_output=True)
    async def get_offer_sheet(workspace_slug: Slug, project_id: Id, work_item_id: Id) -> dict[str, Any]:
        """Lee la ficha de oferta de una pieza: cifras literales en español, procedencia y doubt_fields destacados, calculations del backend, headline para maquetar y adjuntos de la pieza. Headline y legal literales vienen del backend y de la misma revisión de ficha; un provided_legal confirmado se usa literalmente. Se releen una vez si cambia la ficha. offer_changed_during_read pide volver a usar get_offer_sheet. legal_status indica generado, aportado, sin_plantilla, faltan_datos, condicion_no_cumplida o descuadre. validity conserva vigencia inclusiva en Europe/Madrid (expired=null sin fecha); comparison conserva diferencias por campo entre aportado y generado, o null si falta un texto. No publiques un legal con descuadres sin revisar. En alquileres (renting), consulta los servicios incluidos, el IVA y los posibles recargos. El backend aporta rental_total y, si se indica la distancia, cost_per_km, sin pedir TIN/TAE. Las plantillas inactivas pendientes de validar no generan legal de pieza. Nunca calcules cifras ni redactes otra headline o legal en el agente. Example: get_offer_sheet(..., work_item_id='uuid')."""
        return await read_offer_for_pieces(bridge, workspace_slug, project_id, work_item_id)

    @server.tool(annotations=READ, structured_output=True)
    async def get_offer_legal(workspace_slug: Slug, project_id: Id, work_item_id: Id) -> dict[str, Any]:
        """Lee solo el legal efectivo, la línea destacada literal y su estado desde el backend (offer-legal.v1), sin devolver ficha ni adjuntos. legal_source indica provided o generated; generated conserva el resultado de plantilla para comparar. offer_revision identifica la ficha usada (0 si no existe); revision identifica la plantilla. legal_status: generado, aportado, sin_plantilla, faltan_datos, condicion_no_cumplida o descuadre; missing/unmet/checks explican el estado. comparison (si hay aportado y generado) marca campo a campo las cifras etiquetadas: match, mismatch, only_provided u only_generated, e identical si el texto coincide. validity={valid_until, expired, today} en Europe/Madrid, inclusiva; sin fecha, expired=null (desconocido), nunca vigente. No publiques un legal con descuadres sin revisar. Nunca redactes ni recalcules el texto en el agente."""
        path = item(workspace_slug, project_id, work_item_id) + 'offer/legal/'
        return present_legal(await bridge.api(path, area='work'))

    @server.tool(annotations=WRITE, structured_output=True)
    async def use_generated_offer_legal(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Usa el legal generado por la plantilla como legal aportado, sin redactar ni calcular cifras. Primero devuelve preview con el literal anterior, el generado, validity, comparison y su procedencia manual/doubt. Muéstralo a la persona: sustituye el aportado y queda en duda, nunca confirmado ni aprobado para publicar. Tras su confirmación repite los mismos argumentos con confirm_token, de un uso y ligado a la revisión de ficha y al resultado de plantilla; si cambian, pide otro preview. Requiere work:write y permiso nativo para editar, también en el ensayo. Devuelve action_id y undoable; undo_change restaura solo el legal y su procedencia anteriores si la revisión sigue igual. Un 409 exige otro preview; una respuesta perdida queda pendiente de conciliación, sin reintento automático."""
        bridge.check('work', 'write')
        path = item(workspace_slug, project_id, work_item_id)
        sheet, legal = await _read_sheet_and_legal(bridge, path)
        if sheet.get('can_edit') is not True:
            raise ToolError('You cannot edit this offer sheet.')
        generated = legal.get('generated') or {}
        if not generated.get('legal'):
            raise ToolError('No generated legal is available. Review get_offer_legal before requesting a new preview.')
        note = f'generado desde plantilla «{generated["template_id"]}» (revisión {generated["revision"]})'
        payload = {'data': {'provided_legal': generated['legal']},
            'provenance': {'provided_legal': {'source': 'manual', 'status': 'doubt', 'note': note}},
            'expected_revision': sheet['revision']}
        async def apply():
            return await actions.mutation(bridge, tool='use_generated_offer_legal', area='work', method='PATCH',
                path=path + 'offer/', payload=payload, allowed=['data', 'provenance', 'expected_revision'],
                revisioned_offer=True)
        return await bridge.structural('use_generated_offer_legal', {'path': path, 'payload': payload}, confirm_token,
            area='work', access='write', state=confirm.state_of(legal),
            preview={'operation': 'use_generated_offer_legal', 'expected_revision': sheet['revision'],
                'before': {'provided_legal': sheet['data'].get('provided_legal'),
                    'provenance': sheet['provenance'].get('provided_legal')},
                'after': payload, 'legal': present_legal(legal), 'undoable': True}, apply=apply)

    @server.tool(annotations=WRITE, structured_output=True)
    async def update_offer_sheet(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        fields: OfferFields, provenance: Provenance, expected_revision: Revision, offer_type: OfferType | None = None) -> dict[str, Any]:
        """Completa parcialmente la ficha de oferta de una pieza; null borra. provided_legal admite hasta 4000 caracteres: al escribir, el backend convierte saltos y tabulaciones en espacios, colapsa espacios repetidos y recorta extremos. Si cambió, devuelve status=doubt y la nota whitespace_normalized: true; muestra ese literal a la persona antes de confirmarlo. Su procedencia admite manual, attachment, url o description, con doubt/confirmed. Confirmarlo o editarlo incrementa revision. Los avisos de cifras y caracteres nunca reescriben el texto. Cada valor requiere procedencia explícita: PDF adjunto con attachment_id y página o cita; web con url; manual con source=manual. Usa status=doubt si hay duda. Para confirmar una duda sin cambiar su cifra, usa fields={} y provenance con la fuente original y status=confirmed; omite by/at (auditoría del servidor). expected_revision viene de get_offer_sheet; 409 exige releer con get_offer_sheet antes de revisar el cambio. Devuelve cálculos, action_id y undo condicionado a esa revisión; undo conserva ficha vacía tras la primera escritura y registra su propio actor/hora. Example: fields={"monthly_payment":"252.10"}, provenance={"monthly_payment":{"source":"attachment","attachment_id":"uuid","page":1,"status":"confirmed"}}, expected_revision=1."""
        bridge.check('work', 'write')
        sources_for(fields, provenance)
        payload = {'data': fields, 'provenance': provenance, 'expected_revision': expected_revision}
        if offer_type is not None:
            payload['offer_type'] = offer_type
        return await actions.mutation(bridge, tool='update_offer_sheet', area='work', method='PATCH',
            path=item(workspace_slug, project_id, work_item_id) + 'offer/', payload=payload,
            allowed=['data', 'provenance', 'expected_revision', 'offer_type'], revisioned_offer=True)

    @server.tool(annotations=READ, structured_output=True)
    async def check_offer(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        fields: OfferFields, offer_type: OfferType | None = None, provenance: Provenance | None = None) -> dict[str, Any]:
        """Valida cifras propuestas para la ficha de oferta sin guardar ni mezclarlas con datos guardados. calculations detecta descuadres, incluida una TAE incorrecta o diferencias entre provided_legal y las cifras de la ficha. provenance opcional permite señalar probable_origins: entradas en duda compartidas por varios derivados con descuadre. incomplete indica ausencias. Nunca reescribe el legal aportado. En alquileres (renting), el backend calcula rental_total y, si se indica la distancia, cost_per_km, sin pedir TIN/TAE. Nunca calcules cifras en el agente. offer_type opcional usa el tipo de la ficha/pieza; pásalo para probar otro tipo. Ejemplo: fields={"cash_price":"120.00","units":2}."""
        bridge.check('work', 'read')
        path = item(workspace_slug, project_id, work_item_id) + 'offer/'
        kind = offer_type
        if kind is None:
            kind = (await bridge.api(path, area='work'))['offer_type']
        if not kind:
            raise ToolError('Indica offer_type para validar una pieza sin tipo de oferta')
        return await bridge.api(path + 'check/', area='work', method='POST', read_only_post=True,
                                json={'offer_type': kind, 'data': fields, **({'provenance': provenance} if provenance is not None else {})})

    @server.tool(annotations=WRITE, structured_output=True)
    async def import_offer_from_description(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        apply: Annotated[bool, Field(strict=True)] = False,
        expected_revision: Revision | None = None,
        expected_description_hash: Annotated[str, Field(pattern=r'^[0-9a-f]{64}$')] | None = None,
        overwrite: Annotated[list[Annotated[str, Field(max_length=64)]], Field(max_length=40)] = [],
        offer_type: OfferType | None = None) -> dict[str, Any]:
        """Importa la ficha de oferta desde la descripción de una pieza sin IA. Primero apply=false: muestra propuesta, unparsed, ignored, campos protegidos y cálculos. Revisa la propuesta antes de aplicar; todos los valores importados quedan manual/doubt. apply=true requiere expected_revision y expected_description_hash del preview. No pisa campos existentes salvo overwrite explícito. Nunca busca PVP/comisión en el legal ni calcula cifras en el agente. Preview usa consentimiento work de lectura; aplicar escritura, action_id y undo por revisión. Example: import_offer_from_description(..., apply=False); tras revisar, apply=True, expected_revision=1, expected_description_hash='<hash del preview>', overwrite=['monthly_payment']."""
        bridge.check('work', 'write' if apply else 'read')
        if set(overwrite) - OfferFields.__annotations__.keys():
            raise ToolError('overwrite admite solo campos de la ficha de oferta')
        if apply and (expected_revision is None or expected_description_hash is None):
            raise ToolError('Primero revisa el preview; apply requiere expected_revision y expected_description_hash')
        path = item(workspace_slug, project_id, work_item_id) + 'offer/'
        payload = {'apply': apply, 'overwrite': overwrite}
        for key, val in [('expected_revision', expected_revision), ('expected_description_hash', expected_description_hash), ('offer_type', offer_type)]:
            if val is not None:
                payload[key] = val
        return await import_offer(bridge, tool='import_offer_from_description', path=path,
            route='import-description/', payload=payload, work_item_id=work_item_id)

    @server.tool(annotations=WRITE, structured_output=True)
    async def extract_offer_from_attachment(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        attachment_id: Id, apply: Annotated[bool, Field(strict=True)] = False,
        expected_revision: Revision | None = None,
        expected_attachment_hash: Annotated[str, Field(pattern=r'^[0-9a-f]{64}$')] | None = None,
        overwrite: Annotated[list[Annotated[str, Field(max_length=64)]], Field(max_length=40)] = [],
        offer_type: OfferType | None = None) -> dict[str, Any]:
        """Extrae sin IA los campos de una oferta de un PDF adjunto a esta pieza si el servidor reconoce el formato. Primero apply=false: revisa campos, página, cita, notas de derivación, unparsed e ignored. Un formato no reconocido no extrae nada. Todo entra attachment/doubt; los datos personales se enmascaran en el backend. apply=true requiere expected_revision y expected_attachment_hash del preview; no pisa valores salvo overwrite explícito. Aplicar registra action_id y undo por revisión. No descargues ni envíes el PDF ni su texto a un modelo, no completes ausencias ni calcules cifras en el agente."""
        bridge.check('work', 'write' if apply else 'read')
        if set(overwrite) - OfferFields.__annotations__.keys():
            raise ToolError('overwrite admite solo campos de la ficha de oferta')
        if apply and (expected_revision is None or expected_attachment_hash is None):
            raise ToolError('Primero revisa el preview; apply requiere expected_revision y expected_attachment_hash')
        payload = {'attachment_id': attachment_id, 'apply': apply, 'overwrite': overwrite}
        for key, value in [('expected_revision', expected_revision), ('expected_attachment_hash', expected_attachment_hash), ('offer_type', offer_type)]:
            if value is not None:
                payload[key] = value
        return await import_offer(bridge, tool='extract_offer_from_attachment',
            path=item(workspace_slug, project_id, work_item_id) + 'offer/', route='extract-attachment/',
            payload=payload, work_item_id=work_item_id)

    @server.tool(annotations=WRITE, structured_output=True)
    async def prepare_briefing_draft(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        apply: Annotated[bool, Field(strict=True)] = False,
        expected_revision: Revision | None = None,
        expected_sources_hash: Annotated[str, Field(pattern=r'^[0-9a-f]{64}$')] | None = None,
        offer_type: OfferType | None = None) -> dict[str, Any]:
        """Prepara sin IA el borrador de briefing de una pieza desde su origen (tarea de ClickUp, correo o WhatsApp de la Recepción): lee la descripción y los PDF de la pieza, también los de respuestas del hilo, con los mismos importadores que import_offer_from_description y extract_offer_from_attachment. Sin precedencia: lo que todas las fuentes coinciden se prerrellena en doubt solo en campos vacíos; lo que discrepa, también frente a la ficha guardada, vuelve en conflicts con cada valor y su cita para que decida la persona. Devuelve sources (estado de cada fuente), calculations del backend y briefing: texto de la descripción y headline/legal del backend, con confirmed=false. Primero apply=false; apply=true requiere expected_revision y expected_sources_hash del preview y nunca sobrescribe. Muestra los conflictos y los literales a la persona: nunca los confirmes, completes ni calcules en el agente. Aplicar registra action_id y undo por revisión."""
        bridge.check('work', 'write' if apply else 'read')
        if apply and (expected_revision is None or expected_sources_hash is None):
            raise ToolError('Primero revisa el preview; apply requiere expected_revision y expected_sources_hash')
        payload = {'apply': apply}
        for key, value in [('expected_revision', expected_revision), ('expected_sources_hash', expected_sources_hash), ('offer_type', offer_type)]:
            if value is not None:
                payload[key] = value
        return await import_offer(bridge, tool='prepare_briefing_draft',
            path=item(workspace_slug, project_id, work_item_id) + 'offer/', route='briefing-draft/',
            payload=payload, work_item_id=work_item_id)
