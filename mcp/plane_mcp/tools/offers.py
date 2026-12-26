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
        """Read the offer sheet of a piece: the figures as they are written, in Spanish, with their provenance and doubt_fields highlighted, the backend's calculations, the headline for the layout and the attachments of the piece. The literal headline and legal come from the backend and from the same revision of the sheet; a confirmed provided_legal is used literally. They are read again once if the sheet changes. offer_changed_during_read asks you to call get_offer_sheet again. legal_status is `generado`, `aportado`, sin_plantilla, faltan_datos, condicion_no_cumplida or `descuadre`. validity keeps the inclusive validity in Europe/Madrid (expired=null without a date); comparison keeps the differences field by field between the provided and the generated text, or null if one is missing. Do not publish a legal with mismatches that nobody has reviewed. For rentals («renting»), check the services included, the VAT and the possible surcharges. The backend gives rental_total and, if the distance is stated, cost_per_km, without asking for TIN/TAE. Inactive templates that wait for validation generate no legal for a piece. Never calculate figures or write another headline or legal in the agent. Example: get_offer_sheet(..., work_item_id='uuid')."""
        return await read_offer_for_pieces(bridge, workspace_slug, project_id, work_item_id)

    @server.tool(annotations=READ, structured_output=True)
    async def get_offer_legal(workspace_slug: Slug, project_id: Id, work_item_id: Id) -> dict[str, Any]:
        """Read only the legal in force, the literal highlighted line and their status from the backend (offer-legal.v1), without returning the sheet or the attachments. legal_source is provided or generated; generated keeps the result of the template to compare. offer_revision identifies the sheet used (0 if there is none); revision identifies the template. legal_status: `generado`, `aportado`, sin_plantilla, faltan_datos, condicion_no_cumplida or `descuadre`; missing/unmet/checks explain the status. comparison (if there is a provided and a generated text) marks the labelled figures field by field: match, mismatch, only_provided or only_generated, and identical if the text is the same. validity={valid_until, expired, today} in Europe/Madrid, inclusive; without a date, expired=null (unknown), never in force. Do not publish a legal with mismatches that nobody has reviewed. Never write or recalculate the text in the agent."""
        path = item(workspace_slug, project_id, work_item_id) + 'offer/legal/'
        return present_legal(await bridge.api(path, area='work'))

    @server.tool(annotations=WRITE, structured_output=True)
    async def use_generated_offer_legal(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Use the legal generated by the template as the provided legal, without writing text or calculating figures. First it returns a preview with the previous literal, the generated one, validity, comparison and its manual/doubt provenance. Show it to the person: it replaces the provided one and stays in doubt, never confirmed nor approved for publication. After they confirm, repeat the same arguments with confirm_token, which works once and is tied to the revision of the sheet and to the result of the template; if they change, ask for another preview. It requires work:write and the native permission to edit, also for the preview. It returns action_id and undoable; undo_change restores only the previous legal and its provenance if the revision is still the same. A 409 requires another preview; a lost answer stays pending reconciliation, without an automatic retry."""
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
        """Fill in part of the offer sheet of a piece; null deletes. provided_legal takes up to 4000 characters: when writing, the backend turns line breaks and tabs into spaces, collapses repeated spaces and trims the ends. If that changed it, it returns status=doubt and the note whitespace_normalized: true; show that literal to the person before confirming it. Its provenance takes manual, attachment, url or description, with doubt/confirmed. Confirming or editing it increases revision. The warnings about figures and characters never rewrite the text. Every value requires an explicit provenance: an attached PDF with attachment_id and page or quote; web with url; manual with source=manual. Use status=doubt if there is any doubt. To confirm a doubt without changing its figure, use fields={} and provenance with the original source and status=confirmed; leave out by/at (the server's audit). expected_revision comes from get_offer_sheet; a 409 requires reading get_offer_sheet again before reviewing the change. It returns calculations, action_id and an undo that depends on that revision; undo keeps an empty sheet after the first write and records its own actor and time. Example: fields={"monthly_payment":"252.10"}, provenance={"monthly_payment":{"source":"attachment","attachment_id":"uuid","page":1,"status":"confirmed"}}, expected_revision=1."""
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
        """Check figures proposed for the offer sheet without saving them or mixing them with saved data. calculations finds mismatches, including a wrong TAE or differences between provided_legal and the figures of the sheet. The optional provenance allows it to point at probable_origins: inputs in doubt shared by several derived figures that do not match. incomplete says what is missing. It never rewrites the provided legal. For rentals («renting»), the backend calculates rental_total and, if the distance is stated, cost_per_km, without asking for TIN/TAE. Never calculate figures in the agent. The optional offer_type uses the type of the sheet or piece; pass it to try another type. Example: fields={"cash_price":"120.00","units":2}."""
        bridge.check('work', 'read')
        path = item(workspace_slug, project_id, work_item_id) + 'offer/'
        kind = offer_type
        if kind is None:
            kind = (await bridge.api(path, area='work'))['offer_type']
        if not kind:
            raise ToolError('Pass offer_type to check a piece without an offer type')
        return await bridge.api(path + 'check/', area='work', method='POST', read_only_post=True,
                                json={'offer_type': kind, 'data': fields, **({'provenance': provenance} if provenance is not None else {})})

    @server.tool(annotations=WRITE, structured_output=True)
    async def import_offer_from_description(workspace_slug: Slug, project_id: Id, work_item_id: Id,
        apply: Annotated[bool, Field(strict=True)] = False,
        expected_revision: Revision | None = None,
        expected_description_hash: Annotated[str, Field(pattern=r'^[0-9a-f]{64}$')] | None = None,
        overwrite: Annotated[list[Annotated[str, Field(max_length=64)]], Field(max_length=40)] = [],
        offer_type: OfferType | None = None) -> dict[str, Any]:
        """Import the offer sheet from the description of a piece, without AI. First apply=false: it shows the proposal, unparsed, ignored, protected fields and calculations. Review the proposal before applying it; every imported value stays manual/doubt. apply=true requires expected_revision and expected_description_hash from the preview. It does not overwrite existing fields unless overwrite names them. It never looks for the price or the commission in the legal, and never calculate figures in the agent. The preview uses the read consent of work; applying, the write consent, with action_id and undo by revision. Example: import_offer_from_description(..., apply=False); after the review, apply=True, expected_revision=1, expected_description_hash='<hash of the preview>', overwrite=['monthly_payment']."""
        bridge.check('work', 'write' if apply else 'read')
        if set(overwrite) - OfferFields.__annotations__.keys():
            raise ToolError('overwrite only takes fields of the offer sheet')
        if apply and (expected_revision is None or expected_description_hash is None):
            raise ToolError('Review the preview first; apply requires expected_revision and expected_description_hash')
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
        """Extract without AI the fields of an offer from a PDF attached to this piece, if the server recognizes the format. First apply=false: review fields, page, quote, derivation notes, unparsed and ignored. A format that is not recognized extracts nothing. Everything enters as attachment/doubt; the backend masks personal data. apply=true requires expected_revision and expected_attachment_hash from the preview; it does not overwrite values unless overwrite names them. Applying records action_id and undo by revision. Do not download the PDF or send it or its text to a model, do not fill in what is missing and do not calculate figures in the agent."""
        bridge.check('work', 'write' if apply else 'read')
        if set(overwrite) - OfferFields.__annotations__.keys():
            raise ToolError('overwrite only takes fields of the offer sheet')
        if apply and (expected_revision is None or expected_attachment_hash is None):
            raise ToolError('Review the preview first; apply requires expected_revision and expected_attachment_hash')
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
        """Prepare without AI the briefing draft of a piece from where it came (a ClickUp task, an email or a WhatsApp message of Reception): it reads the description and the PDFs of the piece, also those in the replies of the thread, with the same importers as import_offer_from_description and extract_offer_from_attachment. No source goes first: what all of them agree on is filled in as doubt, only in empty fields; what differs, also from the saved sheet, comes back in conflicts with each value and its quote, so that the person decides. It returns sources (the status of each source), calculations from the backend and briefing: text of the description and headline/legal from the backend, with confirmed=false. First apply=false; apply=true requires expected_revision and expected_sources_hash from the preview and never overwrites. Show the conflicts and the literals to the person: never confirm, complete or calculate them in the agent. Applying records action_id and undo by revision."""
        bridge.check('work', 'write' if apply else 'read')
        if apply and (expected_revision is None or expected_sources_hash is None):
            raise ToolError('Review the preview first; apply requires expected_revision and expected_sources_hash')
        payload = {'apply': apply}
        for key, value in [('expected_revision', expected_revision), ('expected_sources_hash', expected_sources_hash), ('offer_type', offer_type)]:
            if value is not None:
                payload[key] = value
        return await import_offer(bridge, tool='prepare_briefing_draft',
            path=item(workspace_slug, project_id, work_item_id) + 'offer/', route='briefing-draft/',
            payload=payload, work_item_id=work_item_id)
