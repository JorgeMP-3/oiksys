"""The analysis* reads served by Anuncios (`oiksys-ads.v1`), in the shape the agent already sees.

Each function asks Anuncios for what the tool asked Analysis and translates the answer to the native Analysis shape that
the usual projections consume (`project_report`, `summarize_heatmap`, `compact`). What Anuncios does not know is not
invented: it stays absent or `null`, never zero. A filter Anuncios does not serve is an explicit error.
"""
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp import anuncios
from plane_mcp.tools._common import uuid
from plane_mcp.oiksys_permissions import _client_id
from plane_mcp.tools._m3 import compact

# What each Anuncios read understands (`lecturas.py`), besides the period.
PERIOD = frozenset({"period", "from", "to"})
TOTALS = PERIOD | {"account_id"}
WALL = PERIOD | {"cohort", "account_id", "effective_status", "search", "verdict", "brand", "campaign_brand", "order",
                 "limit", "cursor", "campaign_id", "adset_id", "ai"}
HEATMAP = WALL - {"order", "limit", "cursor"}
PRIMARY_READER = "claude"  # as in Analysis and Anuncios: only the main reader gives the agreement with Jev
JEV_SCALE = {"good": "good", "warn": "watch", "bad": "bad"}
MAX_ACCURACY_CLIENTS = 50


def client_path(project_id, *parts):
    return "/" + "/".join([client_ref(project_id), *parts])


def client_ref(value):
    found = _client_id(value)
    if not found:
        raise ToolError('Expected an OikSys client ID or a current Plane project UUID.')
    return found


def params_for(values, allowed, tool):
    """The parameters Anuncios serves; one it does not serve is an error, never discarded in silence."""
    values = {k: v for k, v in (values or {}).items() if v is not None and v != ""}
    if values.get("include") == "attention_history":
        del values["include"]  # the connector adds it when `attention` is asked for; Anuncios does not publish it and it stays null
    if "brand" in values and "brand" in allowed:
        # «Brand» is the campaign's, like the portal's chip; the line's is still in `business_line`. This way the same
        # filter gives the same number in the portal and in the connector.
        values["campaign_brand"] = values.pop("brand")
    unsupported = sorted(set(values) - allowed)
    if unsupported:
        raise ToolError(f"{tool} reads from Anuncios, which does not serve these filters yet: "
                        + ", ".join(unsupported) + ". Remove them and read again.")
    if ("from" in values or "to" in values) and "period" not in values:
        values["period"] = "custom"
    return {k: str(v) for k, v in values.items()}


def window(group, periods):
    """The period of a group, with its timezone if all its accounts share one (like the `period` of Analysis)."""
    accounts = group.get("account_ids") or []
    own = [p for p in periods or [] if p.get("account_id") in accounts]
    period = dict(group.get("period") or {})
    if len(own) == 1:
        return {**period, **{k: v for k, v in own[0].items() if k != "account_id"}}
    zones = {p.get("timezone") for p in own}
    if len(zones) == 1:
        period["timezone"] = zones.pop()
    return period


def metric_group(group, periods, verdict=None, *, card=False):
    """MetricGroup of Anuncios → group of the Analysis wall (without `attention`: Anuncios does not publish it).

    In a card (`card`), the group is the one of the ad's account and, as in Analysis, it does not repeat `account_ids`.
    """
    period = window(group, periods)
    result = {k: v for k, v in group.items() if k != "period" and not (card and k == "account_ids")}
    result["period"] = period
    if period.get("timezone"):
        result["definition"] = {"timezone_name": period["timezone"]}
    if verdict is not None:
        result["verdict"] = verdict
    return result


def agreement(verdict, judgement):
    jev = JEV_SCALE.get((verdict or {}).get("class"))
    if jev is None or judgement not in ("good", "watch", "bad"):
        return "missing"
    return "agree" if judgement == jev else "disagree"


def brand_of(row):
    """The card's brand, the same the portal shows: the campaign's (`campaign_brand`) even if its line is not
    recognized; if Anuncios does not give it yet, the one of `business_line`. `campaign_brand_source` says where it
    comes from."""
    found = row.get("campaign_brand")
    if isinstance(found, dict) and found.get("key"):
        source = found.get("source") or row.get("campaign_brand_source")
        return {"brand": found["key"], **({"campaign_brand_source": source} if source else {})}
    line = row.get("business_line") if isinstance(row.get("business_line"), dict) else {}
    return {"brand": (line.get("brand") or {}).get("key")}


def wall_echo(value):
    """The echo of the wall with the campaign's brand in `brand`, as the connector filters it: `filters` and
    `facets.brands`."""
    result = dict(value)
    if isinstance(value.get("filters"), dict) and "campaign_brand" in value["filters"]:
        filters = dict(value["filters"])
        filters["brand"] = filters.pop("campaign_brand")
        result["filters"] = filters
    if isinstance(value.get("facets"), dict) and "campaign_brands" in value["facets"]:
        facets = dict(value["facets"])
        facets["brands"] = facets.pop("campaign_brands")
        result["facets"] = facets
    return result


def ad_row(row, periods):
    """Ad of Anuncios → row of the Analysis wall: Jev's effective verdict, the main reader's `ai` and groups."""
    verdict = {"cause": None, "trend": None, **(row.get("verdict") or {})}
    primary = next((a for a in row.get("advice") or [] if a.get("reader") == PRIMARY_READER), None)
    ai = None
    if primary:
        ai = {"judgement": primary.get("judgement"), "reason": primary.get("reason"), "action": primary.get("action"),
              "confidence": primary.get("confidence"), "at": primary.get("read_at"), "model": primary.get("model"),
              "agreement": agreement(verdict, primary.get("judgement")), "run_id": primary.get("run_id")}
    result = {k: v for k, v in row.items() if k not in ("verdict", "metrics", "thumbnail")}
    result.update(brand_of(row))
    result.update(
        verdict=verdict, effective_verdict=verdict, ai=ai,
        # The link with the work order belongs to `oiksys-ads.vinculos.v1`: Anuncios does not give it through this
        # channel.
        link_state="unavailable",
        thumbnail={"url": None, "reason": "served_by_anuncios" if row.get("thumbnail") else "image_unresolved"},
        metrics=[metric_group(g, periods, verdict, card=True) for g in row.get("metrics") or []])
    creative = row.get("creative")
    if isinstance(creative, dict):
        count = creative.get("image_count") or 0
        result["creative"] = {**creative, "images": [{"index": i} for i in range(count if isinstance(count, int) else 0)]}
    return result


def accounts(value):
    return [{**{k: v for k, v in a.items() if k != "timezone"}, "timezone_name": a.get("timezone")}
            for a in value.get("accounts") or [] if isinstance(a, dict)]


def envelope(value, project_id):
    # `schema` is still Anuncios's (`oiksys-ads.*`): it shows where each read comes from.
    return {"project_id": client_ref(project_id), "mode": "ads"}


# Herramientas -----------------------------------------------------------------------------------------------


async def winning_ads(bridge, workspace_slug, project_id, params):
    value = await anuncios.get(bridge, client_path(project_id, "winning-ads"), params)
    for cohort in value.get("cohorts", []):
        for group in ("winners", "losers"):
            for ad in cohort.get(group, []):
                for media in ad.get("media", []):
                    index = media.get("index")
                    variant = (media.get("image") or {}).get("variant")
                    if type(index) is not int or not 0 <= index <= 49 or variant not in ("list", "detail"):
                        raise ToolError("Anuncios returned an invalid creative image reference.")
                    media["image"] = {"tool": "get_analysis_ad_image", "arguments": {
                        "workspace_slug": workspace_slug, "project_id": client_ref(project_id),
                        "ad_id": uuid(ad.get("id")), "index": index, "variant": variant}}
    return {**value, "project_id": client_ref(project_id)}


async def history(bridge, project_id, params):
    unsupported = sorted(set(params) - {"from", "to", "account_id"})
    if unsupported:
        raise ToolError("Anuncios history does not support these filters: " + ", ".join(unsupported))
    value = await anuncios.get(bridge, client_path(project_id, "history"), params)
    return {**value, "project_id": client_ref(project_id)}


async def clients(bridge):
    value = await anuncios.get(bridge, "")
    projects = []
    for item in value.get("clients") or []:
        if not isinstance(item, dict):
            continue
        # Anuncios only says whether the client is on the wall (`ads`); it does not tell `shadow` from `legacy`: no
        # `mode`.
        projects.append({"id": item.get("id"), "name": item.get("name"),
                         **({"mode": "ads"} if item.get("wall_enabled") is True else {})})
    return {"schema": value.get("schema"), "projects": projects}


async def ad(bridge, project_id, ad_id):
    value = await anuncios.get(bridge, client_path(project_id, "ads", uuid(ad_id)))
    row = ad_row(value.get("ad") or {}, value.get("periods"))
    # As in Analysis, the single ad is inventory: its metrics and verdict are read with totals, series and wall. The
    # brand stays: it is the campaign's, the one the portal's page shows.
    for key in ("metrics", "verdict", "effective_verdict", "ai", "advice", "cohort"):
        row.pop(key, None)
    account = value.get("account") or {}
    return {"schema": value.get("schema"), **envelope(value, project_id),
            "account": {**{k: v for k, v in account.items() if k != "timezone"}, "timezone_name": account.get("timezone")},
            "ad": row}


def totals_groups(groups, periods):
    """Anuncios adds up ad rows: that is the `ad` level. Campaign and account are neither added up nor assumed."""
    result = []
    for group in groups or []:
        period = window(group, periods)
        ids = group.get("account_ids") or []
        result.append({
            # As in Analysis, a group of one account carries `account_id`; if Anuncios joins several, all are named.
            **({"account_id": ids[0]} if len(ids) == 1 else {"account_ids": ids}), "currency": group.get("currency"),
            "data_origin": group.get("data_origin"), "timezone_name": period.get("timezone"),
            "definition": {"id": group.get("definition_id"), **({"timezone_name": period["timezone"]} if period.get("timezone") else {})},
            "period": period,
            "totals": {"ad": group.get("current"), "campaign": None, "account": None},
            "coverage": {"ad": group.get("coverage")}})
    return result


async def dealer_results(bridge, project_id, params):
    value = await anuncios.get(bridge, client_path(project_id, "dealer-results"), params)
    result = {"schema": value.get("schema"), "project_id": project_id,
              "project_name": value.get("name"), "accounts": value.get("accounts", []),
              "orders_status": value.get("orders_status")}
    for key in ("current", "previous"):
        block = value.get(key) or {}
        result[key] = {"month": block.get("month"), "orders": block.get("orders"),
                       "metrics": {"from": block.get("from"), "to": block.get("to"),
                                   "groups": totals_groups(block.get("groups"), block.get("periods"))}}
    return result


async def totals(bridge, project_id, ad_id, filters, detail, utc_now):
    params = filters.model_dump(by_alias=True, exclude_none=True, mode="json") if filters else {}
    if ad_id:
        query = params_for(params, PERIOD, "get_analysis_totals with ad_id")
        value = await anuncios.get(bridge, client_path(project_id, "ads", ad_id), query)
        row = value.get("ad") or {}
        periods = value.get("periods") or []
        return compact({"schema": value.get("schema"), **envelope(value, project_id), "ad_id": ad_id,
                        "period": next((p for p in periods if p.get("account_id") == row.get("account_id")), None),
                        "groups": totals_groups(row.get("metrics"), periods)}, detail)
    params_for(params, TOTALS, "get_analysis_totals")
    key = params.pop("period", None)
    start, end = params.get("from"), params.get("to")
    period = None
    if start or end:
        if not start or not end or key not in (None, "custom"):
            raise ToolError("Provide from and to together, with period=custom or without period.")
        if not 0 <= (date.fromisoformat(end) - date.fromisoformat(start)).days < 366:
            raise ToolError("Project totals require from <= to and at most 366 days.")
    else:
        key = key or "month"
        if key == "custom":
            raise ToolError("period=custom requires from and to (YYYY-MM-DD).")
        if key == "lifetime":
            raise ToolError("lifetime requires ad_id; for a project use from/to (at most 366 days).")
        inventory = await anuncios.get(bridge, client_path(project_id, "ads"), {"limit": "1"})
        found = accounts(inventory)
        if params.get("account_id"):
            found = [a for a in found if a.get("id") == params["account_id"]]
            if not found:
                raise ToolError("account_id does not identify an active accessible account in this project.")
        zones = {a.get("timezone_name") for a in found}
        if len(zones) > 1:
            raise ToolError("The project mixes timezones; provide account_id or an explicit from/to window for totals.")
        zone = next(iter(zones), "UTC")
        try:
            today = utc_now().astimezone(ZoneInfo(zone)).date()
        except (ZoneInfoNotFoundError, TypeError, ValueError):
            raise ToolError("The account has no valid timezone; use an explicit from/to window.") from None
        end = today - timedelta(days=1) if key == "yesterday" else today
        start = (end.replace(day=1) if key == "month" else
                 end - timedelta(days={"last_7_days": 6, "last_30_days": 29}.get(key, 0)))
        start, end = str(start), str(end)
        period = {"key": key, "from": start, "to": end, "timezone": zone}
    query = {"period": "custom", "from": start, "to": end, **({"account_id": params["account_id"]} if params.get("account_id") else {})}
    value = await anuncios.get(bridge, client_path(project_id, "totals"), query)
    native = {"schema": value.get("schema"), **envelope(value, project_id), "ad_id": None, "from": start, "to": end,
              "groups": totals_groups(value.get("groups"), value.get("periods"))}
    return compact({"period": period, **native} if period else native, detail)


# Anuncios adds up ad rows. In a client's series, Analysis also gives the campaign and account levels: here they go as
# `unqueried`, never as zero or as the sum of the ads.
UNQUERIED = {"metrics": None, "coverage": "unqueried"}


def series_groups(groups, periods, step, *, project):
    result = []
    for group in groups or []:
        days = [{"date": p.get("date"), "levels": {
                    "ad": {"metrics": {k: p.get(k) for k in ("spend", "leads", "cpl")}},
                    "campaign": UNQUERIED if project else None, "account": UNQUERIED if project else None}}
                for p in group.get("points") or []]
        native = metric_group({k: v for k, v in group.items() if k != "points"}, periods)
        native["definition"] = {"id": group.get("definition_id"), **native.get("definition", {})}
        ids = native.pop("account_ids", None) or []
        native.update({"account_id": ids[0]} if len(ids) == 1 else {"account_ids": ids})
        # With windows of 400 days or more Anuncios adds up by weeks, and that is said; by days, as in Analysis, there
        # is no need.
        result.append({**native, **({"step_days": step} if step not in (None, 1) else {}), "series": days})
    return result


async def series(bridge, project_id, ad_id, params):
    query = params_for(params, TOTALS, "get_analysis_series")
    path = client_path(project_id, *(("ads", ad_id) if ad_id else ()), "series")
    value = await anuncios.get(bridge, path, query)
    periods = value.get("periods")
    if periods is None:
        # The Anuncios series does not repeat the periods: each account's timezone comes from its inventory.
        inventory = await anuncios.get(bridge, client_path(project_id, "ads"), {"limit": "1"})
        periods = [{"account_id": a.get("id"), "timezone": a.get("timezone")} for a in inventory.get("accounts") or []]
    return {"schema": value.get("schema"), **envelope(value, project_id), "ad_id": value.get("ad_id"),
            **({"from": query.get("from"), "to": query.get("to")} if query.get("period") == "custom" else {}),
            "groups": series_groups(value.get("groups"), periods, value.get("step_days"), project=ad_id is None)}


async def wall(bridge, project_id, params):
    query = params_for(params, WALL, "get_analysis_wall")
    value = wall_echo(await anuncios.get(bridge, client_path(project_id, "ads"), query))
    periods = value.get("periods") or []
    found = accounts(value)
    return {**{k: v for k, v in value.items() if k not in ("client_id", "results", "totals", "accounts")},
            **envelope(value, project_id), "accounts": found,
            "mixed_timezones": len({a.get("timezone_name") for a in found}) > 1,
            "totals": [metric_group(g, periods) for g in value.get("totals") or []],
            "results": [ad_row(row, periods) for row in value.get("results") or []]}


async def heatmap(bridge, project_id, params):
    query = params_for(params, HEATMAP, "get_analysis_heatmap")
    value = wall_echo(await anuncios.get(bridge, client_path(project_id, "heatmap"), query))
    groups = [{**{k: v for k, v in g.items() if k != "definition_id"}, "definition": {"id": g.get("definition_id")}}
              for g in value.get("groups") or []]
    return {**{k: v for k, v in value.items() if k not in ("client_id", "groups")}, **envelope(value, project_id),
            "groups": groups}


def _percent(hits, cases):
    if not cases:
        return None
    return float((Decimal(hits) * 100 / Decimal(cases)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def _count(value):
    return type(value) is int and value >= 0


def _cell(value):
    """A complete Jev cell: whole counts, hits ≤ cases, a percentage or null, and exclusions counted."""
    return (isinstance(value, dict) and all(_count(value.get(k)) for k in ("hits", "cases", "ads"))
            and value["hits"] <= value["cases"]
            and (value.get("percent") is None or type(value.get("percent")) in (int, float))
            and isinstance(value.get("excluded"), dict)
            and all(isinstance(k, str) and _count(n) for k, n in value["excluded"].items()))


def _measured(value):
    """Does Anuncios bring a measurement that can be added up? Not with an `ok` without Jev's cell or with incomplete
    rows: it is reported as not measured instead of turning what is missing into zeros."""
    readers, rows = value.get("readers"), value.get("rows")
    return (value.get("status") == "ok" and isinstance(readers, dict) and _cell(readers.get("jev"))
            and isinstance(rows, list) and bool(rows)
            and all(isinstance(r, dict) and isinstance(r.get("verdict"), str) and isinstance(r.get("readers"), dict)
                    and _cell(r["readers"].get("jev")) for r in rows))


def _add(total, cell):
    for key in ("hits", "cases", "ads"):
        total[key] += cell[key]  # already validated: never something absent turned into zero
    for reason, n in cell["excluded"].items():
        total["excluded"][reason] = total["excluded"].get(reason, 0) + n


async def accuracy(bridge, project_id, detail):
    """How often Jev is right. Without project_id, one call for each client on the wall and the sum of their cases, as
    in Analysis."""
    if project_id:
        targets = [client_ref(project_id)]
    else:
        listing = await anuncios.get(bridge, "")
        targets = [c.get("id") for c in listing.get("clients") or [] if isinstance(c, dict) and c.get("wall_enabled") is True]
        if len(targets) > MAX_ACCURACY_CLIENTS:
            raise ToolError("Too many clients for one accuracy read; indica project_id.")
    fields = ("hits", "cases", "percent", "ads", "excluded") if detail else ("hits", "cases", "percent")
    measured, projects, first, counted = [], [], None, set()
    for target in targets:
        value = await anuncios.get(bridge, client_path(target, "accuracy"))
        first = first or value
        ok = _measured(value)
        malformed = value.get("status") == "ok" and not ok
        projects.append({"project_id": target, "from": value.get("from"), "to": value.get("to"),
                         "status": "invalid_response" if malformed else value.get("status"),
                         "reason": "incomplete_jev_cells" if malformed else value.get("reason"),
                         "measured_at": value.get("measured_at")})
        if ok:
            measured.append(value)
            counted.add(target)
    readers = rows = None
    if len(measured) == 1:
        # One client: the Anuncios figures as they are, without recalculating the percentage.
        def own(bucket):
            return {k: (bucket or {}).get(k) for k in fields}
        readers = {"jev": own(measured[0]["readers"].get("jev"))}
        rows = [{"verdict": row.get("verdict"), "readers": {"jev": own((row.get("readers") or {}).get("jev"))}}
                for row in measured[0]["rows"]]
    elif measured:
        def empty():
            return {"hits": 0, "cases": 0, "ads": 0, "excluded": {}}
        total, by_verdict = empty(), {}
        for value in measured:
            _add(total, value["readers"]["jev"])
            for row in value["rows"]:
                _add(by_verdict.setdefault(row["verdict"], empty()), row["readers"]["jev"])

        def cell(bucket):
            bucket = {**bucket, "percent": _percent(bucket["hits"], bucket["cases"])}
            return {k: bucket[k] for k in fields}
        readers = {"jev": cell(total)}
        rows = [{"verdict": verdict, "readers": {"jev": cell(bucket)}} for verdict, bucket in by_verdict.items()]
    # An aggregate without every client is not global: `partial`, with those missing and a warning, never `ok`.
    missing = [p["project_id"] for p in projects if p["project_id"] not in counted]
    if not measured:
        # Without figures there is no measurement, even if Anuncios says `ok`: never an `ok` with `readers: null`.
        status = (projects[0]["status"] if len(projects) == 1 and projects[0]["status"] not in ("ok", "invalid_response")
                  else "not_measurable")
    else:
        status = "partial" if missing else "ok"
    first = first or {}
    return {"schema": first.get("schema", "oiksys-ads.acierto.v1"),
            "prediction_days": first.get("prediction_days", 28), "outcome_days": first.get("outcome_days", 7),
            "configuration": "current_project", "reconstructed": first.get("reconstructed", True),
            "status": status, **({"reason": projects[0]["reason"]} if not measured and len(projects) == 1 else {}),
            **({"not_measured": missing, "notice": f"Partial: {len(measured)} of {len(projects)} clients could be "
                "measured. rows and readers count only those; the clients in not_measured are not included, "
                "which is not a 0 %. See projects[] for each reason."} if measured and missing else {}),
            "reader_labels": {"jev": "Jev"}, "projects": projects, "rows": rows, "readers": readers}


async def image(bridge, project_id, ad_id, index, variant):
    position = 0 if index == "cover" else index
    return await anuncios.get(bridge, client_path(project_id, "ads", uuid(ad_id), "images", str(position), variant), image=True)


# Series, health and proposals -----------------------------------------------------------------------------------------

# The series of the Anuncios wall (`wall_series`): the wall's filters without paging, plus `by`. For one client there is
# no `by=project` to split (Analysis only splits it with several); `by=concept` belongs to the work orders.
WALL_SERIES = (WALL - {"order", "limit", "cursor"}) | {"by"}
READINGS_KEYS = ("id", "name", "account_id", "project_id", "cohort", "metrics", "verdict", "effective_verdict", "ai",
                 "comment_count", "external_ad_id", "brand", "campaign_brand_source")


async def _periods(bridge, project_id, value):
    """The periods of the answer or, if it does not repeat them, each account's timezone taken from its inventory."""
    if value.get("periods") is not None:
        return value["periods"]
    inventory = await anuncios.get(bridge, client_path(project_id, "ads"), {"limit": "1"})
    return [{"account_id": a.get("id"), "timezone": a.get("timezone")} for a in inventory.get("accounts") or []]


async def wall_series(bridge, project_id, params):
    params = dict(params or {})
    if params.get("by") == "concept":
        raise ToolError("get_analysis_wall_series reads from Anuncios, which does not split by concept yet "
                        "(the work-item link belongs to the encargos service). Remove by=concept and read again.")
    if params.get("by") in ("project", ""):
        params.pop("by")  # a single client: the series by client is the summed series, as in Analysis
    query = params_for(params, WALL_SERIES, "get_analysis_wall_series")
    value = wall_echo(await anuncios.get(bridge, client_path(project_id, "wall", "series"), query))
    periods = value.get("periods")
    if periods is None:
        # The wall's series does not repeat the periods: the timezone comes from the inventory and the window from the
        # filters Anuncios applied. It does not give the comparison: `null`, never assumed.
        chosen = value.get("filters") or {}
        periods = [{**p, "key": chosen.get("period"), "from": chosen.get("from"), "to": chosen.get("to"),
                    "comparison_from": None, "comparison_to": None}
                   for p in await _periods(bridge, project_id, {})]
    by = query.get("by")
    groups = []
    for group in value.get("groups") or []:
        native = metric_group({k: v for k, v in group.items() if k != "points"}, periods)
        native["definition"] = {"id": group.get("definition_id"), **native.get("definition", {})}
        ids = native.get("account_ids") or []
        if by == "account" and len(ids) == 1:
            native["account_id"] = ids[0]
        # `rows` is a count of Analysis rows that Anuncios does not publish: absent, never zero.
        days = [{"date": p.get("date"), **{k: p.get(k) for k in ("spend", "leads", "cpl")}} for p in group.get("points") or []]
        groups.append({**native, **({"step_days": value["step_days"]} if value.get("step_days") not in (None, 1) else {}),
                       "days": days})
    return {"schema": value.get("schema"), **envelope(value, project_id), **({"by": by} if by else {}),
            "count": value.get("count"), "filters": value.get("filters"), "periods": periods, "groups": groups}


async def wall_readings(bridge, project_id, params):
    """«To review»: the same selection of the wall as in Analysis (`wall/readings/` is the wall with shortened cards).

    Anuncios serves it in its wall (`/ads`), with the same filters; Anuncios's own `/readings` is another read (Jev's
    pass and each reader's plan), not this one."""
    value = await wall(bridge, project_id, params_for(params, WALL, "get_analysis_wall_readings"))
    for key in ("ai_summary", "facets"):
        value.pop(key, None)  # Analysis does not give them in `readings`
    value["results"] = [{k: row[k] for k in READINGS_KEYS if k in row} for row in value.get("results") or []]
    return value


async def ingestion_health(bridge, project_id, account_id, data_origin):
    """The health of the Anuncios ingestion (`oiksys-ads.ingestion-health.v1`), which replaces the Analysis one.

    It is returned as it is, with its schema, to show where it comes from: counts, dates and states by account, without
    figures. Anuncios only keeps real data: another origin is an error, never an empty read."""
    if data_origin != "real":
        raise ToolError("get_analysis_ingestion_health reads from Anuncios, which only holds real data. "
                        "Use data_origin=real.")
    value = await anuncios.get(bridge, client_path(project_id, "ingestion-health"),
                               {"account_id": uuid(account_id)} if account_id else None)
    return {**{k: v for k, v in value.items() if k != "client_id"}, **envelope(value, project_id), "data_origin": "real"}


async def proposals(bridge, project_id, params):
    """The shadow proposals of Anuncios (`oiksys-ads.propuestas.v1`), with the filters and cursor of Analysis.

    Read-only: deciding on a proposal is still up to the person in their session (`can_decide` is a hint)."""
    value = await anuncios.get(bridge, client_path(project_id, "proposals"), {k: str(v) for k, v in params.items()})
    return {**{k: v for k, v in value.items() if k != "client_id"}, **envelope(value, project_id)}


async def creative_patterns(bridge, project_id, params, *, examples):
    """The creative patterns of Anuncios: `analysis.creative-patterns.v1`, the Analysis shape, returned as it is (the
    examples also bring `ad_name`). Anuncios checks `anuncios · leer` again.

    It does not serve `hard_cases` (the hard sample was not copied): that is an explicit error, never an empty read."""
    if params.get("sample_kind") == "hard_cases":
        raise ToolError("get_analysis_creative_patterns reads from Anuncios, which does not serve "
                        "sample_kind=hard_cases. Use balanced or inventory.")
    path = client_path(project_id, "creative-patterns", *(("examples",) if examples else ()))
    return await anuncios.get(bridge, path, {k: str(v) for k, v in params.items()})


# Settings and comments, through the service's twin GET ----------------------------------------------------------------

VERDICT_FIELDS = ("cpl_target", "cpl_target_vn", "cpl_target_vo", "cpl_target_posventa", "burning_multiplier",
                  "warn_multiplier", "jev_proposal_threshold")


async def verdict_settings(bridge, project_id):
    """The verdict settings of Anuncios (`oiksys-ads.verdict-settings.v1`) in the Analysis shape.

    Anuncios keeps the client's, not each person's: `mine` is `null`. The effective one is the client's and, if there is
    none, the rule's; `sources` says which, as in Analysis. The same translation serves the read and the write with an
    acting person."""
    value = await anuncios.get(bridge, client_path(project_id, "verdict-settings"))
    return verdict_settings_wire(value, project_id)


def verdict_settings_wire(value, project_id):
    if (value.get("schema") != "oiksys-ads.verdict-settings.v1" or
            (value.get("client") is not None and not isinstance(value.get("client"), dict)) or
            not isinstance(value.get("rule_defaults"), dict)):
        raise anuncios.AnunciosError(502, "Anuncios returned invalid verdict settings; verify the result before retrying.")
    client = value.get("client") or {}
    defaults = value.get("rule_defaults") or {}
    project = {field: client.get(field) for field in VERDICT_FIELDS} if value.get("client") is not None else None
    sources = {field: "project" if (project or {}).get(field) is not None else "default" for field in VERDICT_FIELDS}
    return {"schema": value.get("schema"), **envelope(value, project_id), "mine": None, "project": project,
            "project_provenance": {k: client.get(k) for k in ("source", "exported_at", "edited_at")} if project else None,
            "effective": {**{field: (project or {}).get(field) if sources[field] == "project" else defaults.get(field)
                             for field in VERDICT_FIELDS}, "sources": sources},
            "rule_defaults": defaults, "bounds": value.get("bounds"), "jev": value.get("jev"),
            "can_edit_project": bool(value.get("can_edit")) and bool(value.get("can_write"))}


async def comments(bridge, project_id, ad_id, limit, cursor):
    """The comment thread of Anuncios (`oiksys-ads.comments.v1`) in the Analysis shape: `results`, an author with `id`
    and `name`, `can_edit` for their own. Anuncios does not count the total: `count` is missing, never zero."""
    path = client_path(project_id, *(("ads", uuid(ad_id)) if ad_id else ()), "comments")
    value = await anuncios.get(bridge, path, {"limit": str(limit), **({"cursor": cursor} if cursor else {})})
    results = [comment_row(item) for item in value.get("items") or []]
    return {"schema": value.get("schema"), **envelope(value, project_id), "results": results,
            "can_write": value.get("can_write") is True, "next_cursor": value.get("next_cursor")}


def comment_row(item):
    """A comment of Anuncios in the Analysis shape (also the answer when creating or editing one)."""
    author = item.get("author") or {}
    return {**({"correction": item["correction"]} if item.get("correction") else {}),
            "id": item.get("id"), "ad_id": item.get("ad_id"),
            "author": {"id": author.get("id"), "name": author.get("name"), "source": author.get("source")},
            "body": item.get("body"), "created_at": item.get("created_at"),
            "edited_at": item.get("edited_at"), "can_edit": item.get("mine") is True}


# f122 -------------------------------------------------------------------------------------------

# The Analysis inventory (`ads/`) over the Anuncios wall (`/ads`): the filters Anuncios serves. `view`, `group_by`,
# `inventory_state`, `definition_id` and `data_origin` have no equivalent in Anuncios: an error, never discarded.
INVENTORY = frozenset({"from", "to", "account_id", "search", "effective_status", "campaign_id", "adset_id", "limit"})
# The cohorts of the Anuncios wall (`lecturas.cohort`): each ad is in one and only one.
COHORTS = ("delivering", "not_delivering", "rejected")


def _inventory_cursor(raw):
    """The connector's cursor for the inventory: `<cohort>.<Anuncios cursor>`, or `<cohort>.` when starting another one."""
    if raw is None:
        return COHORTS[0], None
    cohort, dot, rest = raw.partition(".")
    if not dot or cohort not in COHORTS:
        raise ToolError("list_analysis_ads rejected the cursor. Restart from the first page without cursor.")
    return cohort, rest or None


async def inventory(bridge, project_id, params):
    """`list_analysis_ads`: every ad of the client, like the Analysis inventory.

    The Anuncios wall shows one cohort at a time (by default, the one delivering). Together, the three are all the ads,
    so they are walked in order with a cursor of the connector that carries the cohort and the Anuncios cursor; a page
    ends where its cohort ends. The order is by name. Without `from`/`to` Analysis gives no figures and neither does
    this, even though Anuncios calculates them for its default period: they stay `null`, never zero."""
    params = dict(params or {})
    if params.get("view") == "all":
        params.pop("view")  # all: what it already does
    cohort, cursor = _inventory_cursor(params.pop("cursor", None))
    query = params_for(params, INVENTORY, "list_analysis_ads")
    dated = "from" in query or "to" in query
    while True:
        value = await wall(bridge, project_id, {**query, "cohort": cohort, "order": "name",
                                                **({"cursor": cursor} if cursor else {})})
        counts = value.get("cohort_counts") or {}
        following = None
        if value.get("next_cursor"):
            following = (cohort, value["next_cursor"])
        else:
            later = [c for c in COHORTS[COHORTS.index(cohort) + 1:] if counts.get(c) != 0]
            following = (later[0], None) if later else None
        if value.get("results") or following is None:
            break
        cohort, cursor = following  # an empty cohort does not give an empty page: it moves on to the next
    known = [counts.get(c) for c in COHORTS]
    results = value.get("results") or []
    if not dated:
        results = [{**row, "metrics": []} for row in results]
    # Like the Analysis inventory: without `mixed_timezones`, which belongs to the wall; the periods, only if there are
    # figures.
    return {"schema": value.get("schema"), **envelope(value, project_id), "accounts": value.get("accounts"),
            **({"periods": value.get("periods")} if dated else {}),
            "count": sum(known) if all(type(n) is int for n in known) else None,
            "group_count": None,  # without `group_by`, like Analysis
            "next_cursor": f"{following[0]}.{following[1] or ''}" if following else None, "results": results}


JOINT_NOT_FOUND = ("Not found in Anuncios (404): at least one of these clients does not exist, is not on the wall, or "
                   "this person cannot read it. Any such client denies the whole request; no data was returned.")


async def _joint(bridge, path, ids, query):
    try:
        return await anuncios.get(bridge, path, {**query, "client_id": ids}, root=True)
    except anuncios.AnunciosError as exc:
        if exc.status_code == 404:
            raise anuncios.AnunciosError(404, JOINT_NOT_FOUND) from None
        raise


def _project(item):
    """`client_id` of Anuncios → `project_id` of Analysis: the Anuncios client is the Plane project."""
    result = {k: v for k, v in item.items() if k != "client_id"}
    if "client_id" in item:
        result["project_id"] = item["client_id"]
    return result


async def workspace_wall(bridge, project_ids, view, params):
    """`get_analysis_workspace_wall`: the Anuncios wall of several clients (`/wall`), with its rules.

    Anuncios validates the selection (from 1 to 20, no repeats) and asks for `anuncios · leer` for each client: one
    without permission gives a 404 to the whole request, as in Analysis. `readings` is the same wall with shortened
    cards; `series`, `/wall/series`, where `by=project` is called `by=client`."""
    ids = [client_ref(value) for value in project_ids]
    params = {k: v for k, v in (params or {}).items() if k != "project_id"}
    tool = "get_analysis_workspace_wall"
    if view == "series":
        if params.get("by") == "concept":
            raise ToolError(f"{tool} reads from Anuncios, which does not split by concept yet (the work-item link "
                            "belongs to the encargos service). Remove by=concept and read again.")
        if params.get("by") == "project":
            params["by"] = "client"
        params.pop("limit", None)  # the series is not paged
        query = params_for(params, WALL_SERIES, tool)
        value = wall_echo(await _joint(bridge, "/wall/series", ids, query))
        # The series does not repeat the periods: those of the wall with the same clients and the same window.
        window = await _joint(bridge, "/wall", ids, {**{k: query[k] for k in PERIOD if k in query}, "limit": "1"})
        periods = window.get("periods") or []
        by = query.get("by")
        groups = []
        for group in value.get("groups") or []:
            native = metric_group(_project({k: v for k, v in group.items() if k != "points"}), periods)
            native["definition"] = {"id": group.get("definition_id"), **native.get("definition", {})}
            ids_ = native.get("account_ids") or []
            if by == "account" and len(ids_) == 1:
                native["account_id"] = ids_[0]
            days = [{"date": p.get("date"), **{k: p.get(k) for k in ("spend", "leads", "cpl")}} for p in group.get("points") or []]
            groups.append({**native, **({"step_days": value["step_days"]} if value.get("step_days") not in (None, 1) else {}),
                           "days": days})
        return {"schema": value.get("schema"), "project_ids": value.get("client_ids") or ids, "mode": "ads",
                **({"by": "project" if by == "client" else by} if by else {}), "count": value.get("count"),
                "filters": value.get("filters"), "periods": periods, "groups": groups}
    query = params_for(params, WALL, tool)
    value = wall_echo(await _joint(bridge, "/wall", ids, query))
    periods = value.get("periods") or []
    found = [_project(a) for a in accounts(value)]
    facets = dict(value.get("facets") or {})
    if "clients" in facets:
        facets["projects"] = facets.pop("clients")
    result = {**{k: v for k, v in value.items()
                 if k not in ("client_id", "client_ids", "clients", "results", "totals", "accounts", "facets")},
              "project_ids": value.get("client_ids") or ids, "mode": "ads",
              "projects": [{"id": c.get("id"), "name": c.get("name")} for c in value.get("clients") or []],
              "accounts": found, "mixed_timezones": len({a.get("timezone_name") for a in found}) > 1,
              "totals": [metric_group(g, periods) for g in value.get("totals") or []], "facets": facets,
              "results": [_project(ad_row(row, periods)) for row in value.get("results") or []]}
    if view == "readings":
        for key in ("ai_summary", "facets"):
            result.pop(key, None)  # Analysis does not give them in `readings`
        result["results"] = [{k: row[k] for k in READINGS_KEYS if k in row} for row in result["results"]]
    return result
