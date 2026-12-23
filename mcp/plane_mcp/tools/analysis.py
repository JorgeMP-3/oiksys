"""Analysis tools use the person's v1 surface, never the gateway principal."""
import base64
from mcp_types import CallToolResult, ImageContent

from typing import Annotated, Any, Literal
from datetime import date

from pydantic import Field
from mcp.server.mcpserver.exceptions import ToolError
from plane_mcp.mcp_server import READ, SET, REMOVE
from plane_mcp.tools._m2 import destructive, ConfirmToken
from plane_mcp.tools._common import Slug, Id, ClientRef, Data, Limit, uuid
from plane_mcp.tools._m3 import Cursor, analysis, compact, query, read, write
from plane_mcp.tools._analysis_totals import TotalsFilters, read_totals
from plane_mcp.tools._analysis_link import link_ad
from plane_mcp.tools._analysis_compact import read_report
from plane_mcp.plane import PlaneError
from plane_mcp.tools._analysis_filters import InventoryFilters, WallFilters, WallSeriesFilters, AdFields, MetricFields, parameters
from plane_mcp import anuncios, actions, confirm
from plane_mcp.tools import _anuncios_links
from plane_mcp.tools import _anuncios_reads as from_anuncios
from plane_mcp.tools import _anuncios_writes as to_anuncios

ProjectIds = Annotated[list[ClientRef], Field(min_length=1, max_length=20, description="OikSys client IDs (cl_); current Plane project UUIDs are deprecated aliases for Ads reads.")]
CatalogCursor = Annotated[str | None, Field(max_length=4096)]
Revision = Annotated[int, Field(ge=0)]
Month = Annotated[str | None, Field(pattern=r"^\d{4}-\d{2}$")]
FILTERS = {"period", "from", "to", "account_id", "definition_id", "data_origin", "provider", "group_by", "view",
           "effective_status", "search", "campaign_id", "adset_id", "inventory_state", "include_context",
           "granularity", "timezone", "cohort", "brand", "link_state", "order", "ai", "group", "verdict", "include", "ad"}


def register(server, bridge):
    @server.tool(annotations=READ, structured_output=True)
    async def get_winning_ads(workspace_slug: Slug, project_id: ClientRef,
            brand: Annotated[str | None, Field(min_length=1, max_length=32, pattern=r'^[a-z]+$')] = None,
            format: Literal['all','square','vertical','horizontal'] = 'all',
            period: Literal['last_30_closed_days'] = 'last_30_closed_days') -> dict[str, Any]:
        """Anuncios que funcionaron: «funcionó en» this account-local closed 30-day period, using the calibrated numeric rule and shared wall/P1 reference. Read one currently accessible project with existing analysis:read consent; never other clients. Preserve policy, cohorts, availability, insufficiency reasons, unresolved settings link and more; these are ad metrics, not causal creative lessons. A current image has unconfirmed temporal attribution unless native history proves intervals. Images use get_analysis_ad_image with the returned index/variant; versioned region descriptors remain descriptors, not invented image-tool arguments. One free personal-token GET: no inference, paid visual request, Meta call, assignment or job is triggered. Feature flag is off by default; deploy the native winning-ads reader first."""
        params = {'format':format,'period':period}
        if brand is not None:
            params['brand'] = brand
        if anuncios.enabled('get_winning_ads'):
            return await from_anuncios.winning_ads(bridge, workspace_slug, project_id, params)
        return await bridge.api(analysis(workspace_slug, project_id) + 'winning-ads/', params, area='analysis')

    @server.tool(annotations=READ, structured_output=True)
    async def get_analysis_ingestion_health(workspace_slug: Slug, project_id: ClientRef,
            account_id: Id | None = None,
            data_origin: Literal['real', 'synthetic', 'unknown'] = 'real') -> dict[str, Any]:
        """Read ingestion health for accessible enabled project accounts: daily families, retained hourly receipts, device/platform availability and lead mismatches, budget snapshots towards 28 closed local dates, and stored image coverage. Counts, dates, states and internal IDs only. Real data by default; origins never mix. Budget date completeness differs from current-ad readiness and does not enable Jev history use. Image availability counts DB derivatives, without checking storage bytes. Requires Analysis read consent and current native project access. One personal-token GET; no Meta, inference or writes. Deploy the native ingestion-health endpoint first. Narrow to account_id on read_limit_exceeded."""
        if anuncios.enabled("get_analysis_ingestion_health"):
            return await from_anuncios.ingestion_health(bridge, project_id, account_id, data_origin)
        params = {'data_origin': data_origin}
        if account_id:
            params['account_id'] = uuid(account_id)
        return await bridge.api(analysis(workspace_slug, project_id) + 'ingestion-health/', params, area='analysis')

    @server.tool(annotations=READ, structured_output=True)
    async def get_analysis_creative_patterns(workspace_slug: Slug, project_id: ClientRef,
            business_line: Annotated[str, Field(min_length=1, max_length=80)], from_date: date, to_date: date,
            feature: Literal['economic_message','economic.total_price','economic.from_price','economic.monthly_payment',
                'economic.discount','visible_conditions.warranty','visible_conditions.financing','visible_conditions.down_payment',
                'visible_conditions.maintenance','visible_conditions.offer_deadline','vehicle','scene','cta','clarity'],
            account_id: Id | None = None, definition_id: Id | None = None,
            temporal_basis: Literal['confirmed_version','observed'] = 'confirmed_version',
            label_basis: Literal['effective','original'] = 'effective',
            sample_kind: Literal['balanced','hard_cases','inventory'] = 'balanced',
            data_origin: Literal['real','synthetic','unknown'] = 'real',
            rubric_sha256: Annotated[str | None, Field(pattern=r'^[a-f0-9]{64}$')] = None,
            view: Literal['patterns','examples'] = 'patterns',
            cohort_id: Annotated[str | None, Field(pattern=r'^[a-f0-9]{64}$')] = None,
            group_id: Annotated[str | None, Field(pattern=r'^[a-f0-9]{64}$')] = None,
            evidence_hash: Annotated[str | None, Field(pattern=r'^[a-f0-9]{64}$')] = None,
            cursor: Cursor = None, limit: Limit = 20,
            detail: bool = False) -> dict[str, Any]:
        """Read descriptive creative patterns for exactly one business line. Association in this sample is never causal; no ranking, winner or budget advice. Requires Analysis read consent and current project access, behind the visual flag. Returns native CPL of sums, separate cohorts, sizes, excluded spend, coverage, evidence hash and method_pending intervals. No inference, queue or write. Closed dates and up to 366 days; narrow the query on read_limit_exceeded. view=examples requires cohort_id, group_id and evidence_hash from the same reading; follow its opaque cursor with identical filters (limit 1–50). A changed reading returns stale_patterns; read the root again. detail preserves the same evidence; compact omits only per-ad excluded-row context, with explicit counts. All native examples/cursors survive."""
        if not 0 <= (to_date-from_date).days < 366:
            raise ToolError('Use a closed window of at most 366 days')
        params = {'business_line':business_line,'from':from_date.isoformat(),'to':to_date.isoformat(),'feature':feature,
            'temporal_basis':temporal_basis,'label_basis':label_basis,'sample_kind':sample_kind,'data_origin':data_origin}
        if account_id: params['account_id'] = uuid(account_id)
        if definition_id: params['definition_id'] = uuid(definition_id)
        if rubric_sha256: params['rubric_sha256'] = rubric_sha256
        suffix=''
        if view=='examples':
            if not all((cohort_id,group_id,evidence_hash)):
                raise ToolError('Example pages require cohort_id, group_id and evidence_hash')
            params.update(cohort_id=cohort_id,group_id=group_id,evidence_hash=evidence_hash,limit=limit)
            if cursor:params['cursor']=cursor
            suffix='examples/'
        elif any((cohort_id,group_id,evidence_hash,cursor)):
            raise ToolError('Example identifiers and cursors require view=examples')
        if anuncios.enabled('get_analysis_creative_patterns'):
            value = await from_anuncios.creative_patterns(bridge, project_id, params, examples=view=='examples')
        else:
            value = await bridge.api(analysis(workspace_slug, project_id)+'creative-patterns/'+suffix,params,area='analysis')
        if not detail:
            from copy import deepcopy
            value = deepcopy(value)
            for cohort in value.get('cohorts',[]):
                rows = cohort.pop('individual_context',None)
                if rows is not None: cohort['individual_context_read'] = {'omitted_rows':len(rows),'detail':True}
        return value

    @server.tool(annotations=SET, structured_output=True)
    async def dismiss_analysis_proposal(workspace_slug: Slug, project_id: Id, proposal_id: Id,
            reason: Literal["already_known", "seasonal", "client_requested", "other"],
            reason_text: Annotated[str | None, Field(max_length=1000)] = None) -> dict[str, Any]:
        """Dismiss an open shadow proposal with a required reason. Optional reason_text accompanies other only (max 1000 characters). Requires Analysis write consent and current native edit permission. Changes only the proposal decision, never Meta. Repeating the same reason and text preserves the original person/time; a different decision or closed proposal returns a conflict. Undo is unavailable."""
        if reason_text and reason != "other":
            raise ToolError("reason_text is only available for other")
        if anuncios.enabled("dismiss_analysis_proposal"):
            return await to_anuncios.dismiss_proposal(bridge, project_id, proposal_id,
                {"reason": reason, **({"reason_text": reason_text} if reason_text is not None else {})})
        return await write(bridge, analysis(workspace_slug, project_id) + "proposals/" + uuid(proposal_id) + "/dismiss/",
            tool="dismiss_analysis_proposal", area="analysis", method="POST", body={"reason": reason, **({"reason_text": reason_text} if reason_text is not None else {})})

    @server.tool(annotations=READ, structured_output=True)
    async def list_analysis_proposals(workspace_slug: Slug, project_id: ClientRef,
            state: Literal["proposed", "dismissed", "expired", "superseded", "applying", "confirmed", "executed", "failed", "not_applicable"] = "proposed",
            account_id: Id | None = None, limit: Limit = 50, cursor: Cursor = None) -> dict[str, Any]:
        """Read shadow proposals and their frozen effective-verdict evidence. Default: open proposed changes; never generates, applies or confirms a Meta write. P2 reduces (-2000 bps), P3 increases (+2000 bps); budget ownership is checked by the Meta write preview. Missing account policy blocks application. Requires Analysis read consent and current project access; native feature flag is off by default. Preserve next_cursor to read the next page."""
        if cursor is not None and (not cursor.isascii() or not cursor.isdecimal() or int(cursor) > 100000):
            raise ToolError("Invalid proposal cursor")
        params = {"state": state, "limit": limit}
        if account_id:
            params["account_id"] = uuid(account_id)
        if cursor:
            params["cursor"] = cursor
        if anuncios.enabled("list_analysis_proposals"):
            return await from_anuncios.proposals(bridge, project_id, params)
        return await bridge.api(analysis(workspace_slug, project_id) + "proposals/", params, area="analysis")

    @server.tool(annotations=READ, structured_output=True)
    async def get_analysis_heatmap(workspace_slug: Slug, project_id: ClientRef, filters: WallFilters | None = None,
            metric: Literal["spend", "impressions", "clicks", "ctr", "cpm"] = "spend", detail: bool = False) -> dict[str, Any]:
        """Read the wall selection's last 14 retained days of provider hours in each account's local calendar. Hourly leads and CPL are unavailable; daily totals are never distributed. Filters select ads using native wall permissions and personal thresholds; their period does not change the hourly retention window. Default: separate currency/definition/origin groups, totals by weekday/hour, top five hours and top two weekdays ranked by spend. metric chooses the displayed value; CTR/CPM use summed facts. Unknown values stay null, observed zero stays zero. detail=true retains all 168 cells per group with observed days/account-days and DST ambiguity, not a guarantee of complete coverage. Weekday Monday=0. One personal-token read; no inference or writes. Deploy the native heatmap endpoint first."""
        from plane_mcp.tools._analysis_heatmap import summarize_heatmap
        if anuncios.enabled("get_analysis_heatmap"):
            value = await from_anuncios.heatmap(bridge, project_id, parameters(filters))
        else:
            value = await bridge.api(analysis(workspace_slug, project_id) + "wall/heatmap/", parameters(filters), area="analysis")
        return summarize_heatmap(value, metric, detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_analysis_accuracy(workspace_slug: Slug, project_id: ClientRef | None = None, detail: bool = False) -> dict[str, Any]:
        """Measure Jev accuracy using native hits/cases/percent by verdict and overall. Omit project_id for accessible workspace projects. Reconstructs 28 prediction days against seven subsequent closed days. Cases are ad-days; null percent means no evaluable cases. detail=true includes exclusions and distinct-ad counts. No inference or writes."""
        if anuncios.enabled("get_analysis_accuracy"):
            return await from_anuncios.accuracy(bridge, project_id, detail)
        value = await bridge.api(analysis(workspace_slug, project_id) + "wall/accuracy/", area="analysis")
        fields = ("hits", "cases", "percent", "ads", "excluded") if detail else ("hits", "cases", "percent")
        def scores(readers):
            return {reader: {field: score[field] for field in fields} for reader, score in readers.items() if reader == "jev"}
        labels = {"jev": "Jev"}
        return {**{key: value[key] for key in ("schema", "prediction_days", "outcome_days", "configuration", "reconstructed")},
            **({"corrections": {key:n for key,n in value["corrections"].items() if key == "jev"}} if "corrections" in value else {}),
            "reader_labels": {reader: labels.get(reader, reader) for reader in value["readers"] if reader == "jev"},
            "projects": [{**{key: project.get(key) for key in ("project_id", "from", "to")},
                          **({"corrections": {key:n for key,n in project["corrections"].items() if key == "jev"}} if "corrections" in project else {})} for project in value["projects"]],
            "rows": [{"verdict": row["verdict"], "readers": scores(row["readers"])} for row in value["rows"]],
            "readers": scores(value["readers"])}

    @server.tool(annotations=READ, structured_output=False)
    async def get_analysis_ad_image(workspace_slug: Slug, project_id: ClientRef, ad_id: Id,
            index: Annotated[int, Field(ge=0, le=49)] | Literal["cover"] = 0,
            variant: Literal["list", "detail"] = "detail") -> CallToolResult:
        """See a Plane-stored creative derivative as MCP ImageContent (PNG/JPEG/WebP, at most 1,000,000 bytes). Read get_analysis_ad for creative.images indices or use index=cover for the ad cover. Example: get_analysis_ad_image(..., ad_id="<ad UUID>", index=0, variant="detail"). Requires Analysis read consent and current native project access. Missing derivatives return 404; no provider URL is fetched or exposed. One native request."""
        if anuncios.enabled("get_analysis_ad_image"):
            mime, raw = await from_anuncios.image(bridge, project_id, ad_id, index, variant)
        else:
            path = analysis(workspace_slug, project_id) + "ads/" + uuid(ad_id) + f"/images/{index}/{variant}/"
            mime, raw = await bridge.image(path)
        return CallToolResult(content=[ImageContent(type="image", data=base64.b64encode(raw).decode(), mime_type=mime)])

    @server.tool(annotations=READ, structured_output=True)
    async def list_analysis_clients(workspace_slug: Slug, limit: Limit = 50, cursor: CatalogCursor = None, detail: bool = False) -> dict[str, Any]:
        """List permitted Analysis clients and modes. Follow the opaque next_cursor."""
        if cursor is not None and (not cursor.isascii() or not cursor.isdecimal()):
            raise ToolError("Invalid client cursor")
        offset = int(cursor or "0")
        if anuncios.enabled("list_analysis_clients"):
            value = await from_anuncios.clients(bridge)
        else:
            value = await bridge.api(analysis(workspace_slug) + "projects/", area="analysis")
        clients = value.get("projects", [])
        return compact({"results": clients[offset:offset + limit], "next_cursor": str(offset + limit) if len(clients) > offset + limit else None}, detail)

    @server.tool(annotations=READ, structured_output=True)
    async def list_analysis_ads(workspace_slug: Slug, project_id: ClientRef, filters: InventoryFilters | None = None, limit: Limit = 50, cursor: Cursor = None, detail: bool = False, fields: AdFields = None) -> dict[str, Any]:
        """List compact inventory, retaining every ad id and next_cursor. Metrics require explicit from/to; missing metrics are null. Example: filters={"from":"2026-10-01","to":"2026-10-14","view":"spend"}, fields=["name","spend","leads","cpl","account_id"]. Default omits creative images. client is the inline name (null when absent); context indexes shared currency/definition/window provenance. fields selects compact columns; detail=true returns bounded native metadata and cannot be combined with fields."""
        fetch = (lambda params: from_anuncios.inventory(bridge, project_id, params)) if anuncios.enabled("list_analysis_ads") else None
        return await read_report(bridge, analysis(workspace_slug, None if anuncios.enabled("list_analysis_ads") and project_id.startswith("cl_") else project_id) + "ads/", "ads", params=parameters(filters, limit=limit, cursor=cursor), fields=fields, detail=detail, workspace_slug=workspace_slug, fetch=fetch)

    @server.tool(annotations=READ, structured_output=True)
    async def get_analysis_ad(workspace_slug: Slug, project_id: ClientRef, ad_id: Id, detail: bool = False, fields: AdFields = None) -> dict[str, Any]:
        """Read an ad's inventory, account and work-item link. Example: fields=["name","grapheus"]. fields selects compact columns inside ad, retaining id and the native schema/project/mode envelope; omit fields to keep existing inventory/account metadata. grapheus answers which ads already have a new Grapheus piece in progress or delivered: native state, updated_at and work-item url, or null without a reading. production means the piece is approved, not published on Meta; phases are not translated or inferred. One existing native read. Use totals/series/wall tools for metrics and verdicts. detail=true returns bounded native metadata and cannot be combined with fields. brand is only served with Anuncios: the campaign brand of the portal, with campaign_brand_source when Anuncios says where it comes from (null is «Sin marca»); Analysis does not serve it on this read, so the column is omitted."""
        fetch = (lambda params: from_anuncios.ad(bridge, project_id, ad_id)) if anuncios.enabled("get_analysis_ad") else None
        return await read_report(bridge, analysis(workspace_slug, None if anuncios.enabled("get_analysis_ad") and project_id.startswith("cl_") else project_id) + "ads/" + uuid(ad_id) + "/", "ad", fields=fields, detail=detail, workspace_slug=workspace_slug, fetch=fetch)

    @server.tool(annotations=READ, structured_output=True)
    async def get_analysis_totals(workspace_slug: Slug, project_id: ClientRef, ad_id: Id | None = None, filters: TotalsFilters | None = None, detail: bool = False) -> dict[str, Any]:
        """Read project/ad totals, preserving separate account/definition/origin groups. Default: current month in the selected accounts' calendar. Mixed timezones require account_id or explicit from/to; lifetime requires ad_id. Example filters: {"period":"last_7_days","account_id":"<account UUID>"}, or {"from":"2026-10-01","to":"2026-10-14"}. At most one metadata lookup and one totals request; levels are never added together."""
        if anuncios.enabled("get_analysis_totals"):
            from plane_mcp.tools import _analysis_totals
            return await from_anuncios.totals(bridge, project_id, uuid(ad_id) if ad_id else None, filters, detail,
                                              lambda: _analysis_totals.utc_now())
        return await read_totals(bridge, analysis(workspace_slug, project_id), uuid(ad_id) if ad_id else None, filters, detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_analysis_series(workspace_slug: Slug, project_id: ClientRef, ad_id: Id | None = None, filters: TotalsFilters | None = None, detail: bool = False, fields: MetricFields = None) -> dict[str, Any]:
        """Read compact daily metrics without dropping dates or adding ad/campaign/account levels. Project series require explicit from/to; ad series also accept period. Example: filters={"from":"2026-10-01","to":"2026-10-14"}, fields=["spend","leads","cpl","ctr"]. Unknown metrics remain null; coverage appears only when incomplete. context indexes shared provenance; ad series with include_context="1" expose the effective verdict as analysis_context when enabled, with full effective_verdict; missing Jev readings remain explicitly unavailable. Hourly buckets retain their native time boundaries. detail=true returns bounded native metadata; fields is compact-only."""
        suffix = ("ads/" + uuid(ad_id) + "/" if ad_id else "") + "series/"
        fetch = (lambda params: from_anuncios.series(bridge, project_id, uuid(ad_id) if ad_id else None, params)) if anuncios.enabled("get_analysis_series") else None
        return await read_report(bridge, analysis(workspace_slug, None if anuncios.enabled("get_analysis_series") and project_id.startswith("cl_") else project_id) + suffix, "series", params=parameters(filters), fields=fields, detail=detail, fetch=fetch)

    @server.tool(annotations=READ, structured_output=True)
    async def get_analysis_wall(workspace_slug: Slug, project_id: ClientRef, filters: WallFilters | None = None, limit: Limit = 50, cursor: Cursor = None, detail: bool = False, fields: AdFields = None) -> dict[str, Any]:
        """Read compact wall cards with spend/leads/CPL, native cpl_change_pct, effective verdict and AI judgement/action. verdict is the class the person sees; when Plane supplies its projection, effective_verdict retains Jev source/probability/distribution/uncertainty/read_at/run; Jev is the sole verdict reader. What to review today. Example: filters={"order":"attention","verdict":"bad"}, fields=["name","spend","verdict","attention","ad_url"], limit=10. Other Jev verdicts: good, warn, insufficient; unknown means no Jev reading. attention preserves the native amount at stake, reference, quiet, verdict/cause and an English reason; retired change history remains null. This is a wall page: order=attention sorts all cards, does not hide quiet ads or reproduce browser-local Reviewed marks. ad_url opens the ad in the configured Plane public site. Select fields=["name","grapheus"] to see which ads already have a new Grapheus piece in progress or delivered: native state, updated_at and work-item url, or null without a reading. production means the piece is approved, not published on Meta; phases are not translated or inferred. No extra request. client is the inline name (null when absent); context indexes metric provenance. ai.context separately indexes the reported reading window/timezone; ai_provenance_note identifies missing reading provenance. Multiple metric groups remain separate, never summed. include="card_series" retains compact daily card_series with shared provenance, independent of card fields. Follow next_cursor unchanged; detail=true returns bounded native metadata, without fields. With Anuncios, filters.brand and fields=["brand"] are the campaign brand of the portal wall, so count matches its brand chip."""
        fetch = (lambda params: from_anuncios.wall(bridge, project_id, params)) if anuncios.enabled("get_analysis_wall") else None
        return await read_report(bridge, analysis(workspace_slug, None if anuncios.enabled("get_analysis_wall") and project_id.startswith("cl_") else project_id) + "wall/", "wall", params=parameters(filters, limit=limit, cursor=cursor), fields=fields, detail=detail, workspace_slug=workspace_slug, fetch=fetch)

    @server.tool(annotations=READ, structured_output=True)
    async def get_analysis_wall_readings(workspace_slug: Slug, project_id: ClientRef, filters: WallFilters | None = None, limit: Limit = 50, cursor: Cursor = None, detail: bool = False, fields: AdFields = None) -> dict[str, Any]:
        """Read compact review cards under the caller's native thresholds. verdict is the effective class, with Jev effective_verdict provenance. Example: filters={"ai":"disagree","verdict":"bad"}, fields=["name","verdict","ai.judgement","ai.action"]. id is always retained; client is inline; context indexes metric provenance. ai.context separately indexes the reported reading window/timezone; ai_provenance_note identifies missing reading provenance. Follow next_cursor; detail=true returns bounded native metadata and cannot be combined with fields."""
        fetch = (lambda params: from_anuncios.wall_readings(bridge, project_id, params)) if anuncios.enabled("get_analysis_wall_readings") else None
        return await read_report(bridge, analysis(workspace_slug, None if anuncios.enabled("get_analysis_wall_readings") and project_id.startswith("cl_") else project_id) + "wall/readings/", "wall", params=parameters(filters, limit=limit, cursor=cursor), fields=fields, detail=detail, workspace_slug=workspace_slug, fetch=fetch)

    @server.tool(annotations=READ, structured_output=True)
    async def get_analysis_wall_series(workspace_slug: Slug, project_id: ClientRef, filters: WallSeriesFilters | None = None, detail: bool = False, fields: MetricFields = None) -> dict[str, Any]:
        """Read compact daily wall series, retaining every native date and separate metric group. Example: filters={"period":"last_7_days","by":"account"}, fields=["spend","leads","cpl"]. context indexes shared account/currency/definition/window provenance. Only incomplete coverage is shown; hourly buckets retain native boundaries. detail=true returns bounded native metadata; fields is compact-only."""
        fetch = (lambda params: from_anuncios.wall_series(bridge, project_id, params)) if anuncios.enabled("get_analysis_wall_series") else None
        return await read_report(bridge, analysis(workspace_slug, None if anuncios.enabled("get_analysis_wall_series") and project_id.startswith("cl_") else project_id) + "wall/series/", "series", params=parameters(filters), fields=fields, detail=detail, fetch=fetch)

    @server.tool(annotations=READ, structured_output=True)
    async def get_analysis_workspace_wall(workspace_slug: Slug, project_ids: ProjectIds, view: Literal["wall", "readings", "series"] = "wall", filters: WallSeriesFilters | None = None, limit: Limit = 50, cursor: Cursor = None, detail: bool = False, fields: AdFields | MetricFields = None) -> dict[str, Any]:
        """Join at most twenty accessible clients with compact cards or daily series. Cards expose the effective verdict class and its full native provenance, with Jev as the sole verdict reader. Any inaccessible client denies the whole request. Example: view="readings", filters={"ai":"disagree","group":"client"}, fields=["name","spend","verdict","ai.action"]. client is inline; context indexes metric provenance. ai.context separately indexes the reported reading window/timezone; ai_provenance_note identifies missing reading provenance. view="wall" with include="card_series" preserves compact daily card_series independent of card fields. next_cursor is unchanged. For series use metric fields and by=project/account/concept; no series cursor. detail=true returns bounded native metadata, without fields."""
        params = parameters(filters, limit=limit, cursor=cursor)
        if view != "series" and params.get("by"):
            raise ToolError("by is only available with view=series.")
        if view == "series" and cursor:
            raise ToolError("Series do not accept a cursor; narrow period or from/to.")
        params["project_id"] = [from_anuncios.client_ref(value) if anuncios.enabled("get_analysis_workspace_wall") else uuid(value) for value in project_ids]
        suffix = "wall/" + (view + "/" if view != "wall" else "")
        fetch = ((lambda params: from_anuncios.workspace_wall(bridge, project_ids, view, params))
                 if anuncios.enabled("get_analysis_workspace_wall") else None)
        return await read_report(bridge, analysis(workspace_slug) + suffix, "series" if view == "series" else "wall", params=params, fields=fields, detail=detail, workspace_slug=workspace_slug, fetch=fetch)

    @server.tool(annotations=READ, structured_output=True)
    async def list_analysis_history(workspace_slug: Slug, project_id: ClientRef, filters: Data | None = None, detail: bool = False) -> dict[str, Any]:
        """Read saved campaign history with account/date filters. Long historical series explicitly report truncation."""
        params = query(filters, FILTERS)
        if anuncios.enabled("list_analysis_history"):
            return compact(await from_anuncios.history(bridge, project_id, params), detail)
        return await read(bridge, analysis(workspace_slug, project_id) + "history/", area="analysis", params=params, detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_analysis_dealer_results(workspace_slug: Slug, project_id: ClientRef, month: Month = None, detail: bool = False, fields: MetricFields = None) -> dict[str, Any]:
        """Read dealer orders and separate account/ad/campaign metrics. With Anuncios, campaign and account totals, connector and reconciliation are unavailable; orders_status describes CRM availability. Example: month="2026-10", fields=["spend","leads","cpl"]."""
        params = {"month": month} if month else None
        if anuncios.enabled("get_analysis_dealer_results"):
            async def fetch(query):
                return await from_anuncios.dealer_results(bridge, project_id, query)
            return await read_report(bridge, analysis(workspace_slug, None if anuncios.enabled("get_analysis_dealer_results") and project_id.startswith("cl_") else project_id) + "dealer-results/", "dealer", params=params, fields=fields, detail=detail, fetch=fetch)
        return await read_report(bridge, analysis(workspace_slug, None if anuncios.enabled("get_analysis_dealer_results") and project_id.startswith("cl_") else project_id) + "dealer-results/", "dealer", params=params, fields=fields, detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_analysis_crm_gap_alert(workspace_slug: Slug, project_id: ClientRef, from_date: date, to_date: date) -> dict[str, Any]:
        """Read the «Meta ≠ CRM» alert: paid Meta leads missing from the CRM's RRSS channel, per brand × VN/VO line and for the project, judged against the project's absolute and relative thresholds. Every figure comes from the canonical CRM report's rrss_minus_meta; nothing is recalculated. status is alert, clear or not_calculable with its reason (partial CRM cohort, incomplete Meta coverage, timezone mismatch, several CRM sources); a missing value stays null, never zero. Nothing is sent by email or Telegram. A disabled flag or hidden project returns unavailable. With Anuncios, the schema and client_id identify that source and the thresholds are the ones imported from Analysis (its defaults before the import). Example: from_date="2026-10-14", to_date="2026-10-20"."""
        if not 0 <= (to_date - from_date).days < 366:
            raise ToolError('Use a closed window of at most 366 days')
        if anuncios.enabled("get_analysis_crm_gap_alert"):
            return await anuncios.get(bridge, from_anuncios.client_path(project_id, "crm", "gap-alert"),
                                      {"from": from_date.isoformat(), "to": to_date.isoformat()})
        try:
            return await bridge.api(analysis(workspace_slug, project_id) + 'crm/gap-alert/',
                {'from': from_date.isoformat(), 'to': to_date.isoformat()}, area='analysis')
        except PlaneError as exc:
            # The same 404 hides a disabled flag and a project the person cannot read.
            if exc.status_code == 404:
                return {'status': 'unavailable', 'message': 'The Meta ≠ CRM alert is not available for this project.'}
            raise

    @server.tool(annotations=READ, structured_output=True)
    async def get_analysis_ad_link(workspace_slug: Slug, project_id: Id, ad_id: Id, detail: bool = False) -> dict[str, Any]:
        """Read the linked work item and revision. Anuncios supplies only its ID, not Plane metadata or creative confirmation."""
        if anuncios.enabled("get_analysis_ad_link"):
            cid = await _anuncios_links.client_id(bridge, project_id)
            return compact(await _anuncios_links.request(bridge, "GET", cid, ad_id), detail)
        return await read(bridge, analysis(workspace_slug, project_id) + "ads/" + uuid(ad_id) + "/link/", area="analysis", detail=detail)

    @server.tool(annotations=READ, structured_output=True)
    async def get_analysis_verdict_settings(workspace_slug: Slug, project_id: ClientRef, detail: bool = False) -> dict[str, Any]:
        """Read personal and project thresholds, their effective values and project edit permission."""
        if anuncios.enabled("get_analysis_verdict_settings"):
            return compact(await from_anuncios.verdict_settings(bridge, project_id), detail)
        return await read(bridge, analysis(workspace_slug, project_id) + "verdict-settings/", area="analysis", detail=detail)

    @server.tool(annotations=SET, structured_output=True)
    async def link_analysis_ad(workspace_slug: Slug, project_id: Id, ad_id: Id, work_item_id: Id, expected_revision: Revision, request_id: Id) -> dict[str, Any]:
        """Link an ad to a work item in its project. Read get_analysis_ad_link first, then use its current_revision as expected_revision and a UUID request_id. A 409 reports the authorized current_revision; never blindly retry. Identical replays reuse the action_id within this connection and still check Plane. Undo removes only this association while its target and revision still match; it does not restore a previous mapping. Changed arguments need a new request_id. Example: ad_id="<ad UUID>", work_item_id="<item UUID>", expected_revision=2, request_id="<new UUID>". With Anuncios, the work item is identified by ID only; creative confirmation remains human-only."""
        cid = await _anuncios_links.client_id(bridge, project_id) if anuncios.enabled("link_analysis_ad") else None
        return await link_ad(bridge, analysis(workspace_slug, project_id) + "ads/" + uuid(ad_id) + "/link/", uuid(ad_id),
            {"action": "link", "request_id": uuid(request_id), "expected_revision": expected_revision, "work_item_id": uuid(work_item_id)}, client_id=cid, project_id=uuid(project_id) if cid else None)

    @server.tool(annotations=REMOVE, structured_output=True)
    async def unlink_analysis_ad(workspace_slug: Slug, project_id: Id, ad_id: Id, expected_revision: Revision,
                                 request_id: Id, confirm_token: ConfirmToken = None) -> dict[str, Any]:
        """Unlink an ad from its piece; both survive. Requires allow_delete, preview and confirm_token after approval. Read get_analysis_ad_link for expected_revision; keep the UUID request_id and all arguments identical on confirmation. Native revision conflicts remain 409; an already-unlinked ad stays unlinked and native revision/events still apply. Undoable=false. With Anuncios, an already unlinked ad reports an error without writing."""
        bridge.check("analysis", "delete")
        path = analysis(workspace_slug, project_id) + "ads/" + uuid(ad_id) + "/link/"
        if anuncios.enabled("unlink_analysis_ad"):
            cid = await _anuncios_links.client_id(bridge, project_id)
            before = await _anuncios_links.request(bridge, "GET", cid, ad_id)
            previous = {key: before.get(key) for key in ("work_item", "revision", "current_revision")}
            item = (before.get("work_item") or {}).get("id")
            if before["current_revision"] != expected_revision:
                raise ToolError('Conflict (409): revision changed. Read get_analysis_ad_link again.')
            if item is None:
                raise ToolError('The ad is already unlinked; there is nothing to remove.')
            args = {"path": path, "client_id": cid, "ad_id": uuid(ad_id), "work_item_id": item,
                    "expected_revision": expected_revision, "request_id": uuid(request_id)}
            preview = {"operation": "unlink_analysis_ad", "target": before, "undoable": False}
            async def apply():
                call = bridge.check("analysis", "delete")
                action_id = actions.begin(call, tool="unlink_analysis_ad", area="analysis",
                                          summary="unlink_analysis_ad: " + uuid(ad_id), entity_id=uuid(ad_id))
                try:
                    result = await _anuncios_links.request(bridge, "DELETE", cid, ad_id, item=item,
                        revision=expected_revision, request_id=_anuncios_links.confirmation_key(confirm_token))
                except anuncios.AnunciosError as exc:
                    if exc.refused:
                        actions.finish(action_id, status='failed', clear_undo=True, error=exc)
                    raise
                actions.finish(action_id)
                return {"result": compact(result), "action_id": action_id, "undoable": False,
                        "previous": previous, "undo_reason": "Unlink cannot be undone."}
            return await bridge.structural("unlink_analysis_ad", args, confirm_token, area="analysis", access="delete",
                                           preview=preview, state=confirm.state_of(before), apply=apply)
        before = await bridge.api(path, area="analysis")
        previous = {key: before.get(key) for key in ("work_item", "link_revision", "link_state")}
        result = await destructive(bridge, path=path, tool="unlink_analysis_ad", area="analysis", current=before,
            confirm_token=confirm_token, method='POST', preview_target=compact(before), full_result=True,
            summary='unlink_analysis_ad: ' + uuid(ad_id) + '; previous state: ' + str(previous),
            payload={"action": "unlink", "request_id": uuid(request_id), "expected_revision": expected_revision})
        if result.get('status') != 'preview':
            result['result'] = compact(result['result'])
            result['previous'] = previous
            result['undo_reason'] = 'Unlink uses a revision-checked POST; undo is unavailable.'
        return result

    @server.tool(annotations=SET, structured_output=True)
    async def update_analysis_verdict_settings(workspace_slug: Slug, project_id: Id, scope: Literal["mine", "project"], values: Data) -> dict[str, Any]:
        """Update verdict thresholds; null resets a value. Anuncios supports project scope only, not personal settings. PUT undo is unavailable in M1."""
        bridge.check("analysis", "write")
        from plane_mcp.tools._common import clean_fields
        changes = clean_fields(values, {"cpl_target", "burning_multiplier", "warn_multiplier", "cpl_target_vn", "cpl_target_vo", "cpl_target_posventa"})
        if anuncios.enabled("update_analysis_verdict_settings"):
            if scope != "project":
                raise ToolError("Anuncios does not store personal verdict settings; scope must be project.")
            current = await from_anuncios.verdict_settings(bridge, project_id)
            return await to_anuncios.verdict_settings(bridge, project_id, current["project"], changes)
        path = analysis(workspace_slug, project_id) + "verdict-settings/"
        current = await bridge.api(path, area="analysis")
        previous = current[scope]
        return await write(bridge, path, tool="update_analysis_verdict_settings", area="analysis", method="PUT",
                           body={"scope": scope, "values": {**previous, **changes}}, before={"scope": scope, "values": previous})
