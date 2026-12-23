"""Adapt MCP reporting periods to the existing bounded project metrics contract."""
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from mcp.server.mcpserver.exceptions import ToolError
from pydantic import BaseModel, ConfigDict, Field

from plane_mcp.tools._m3 import compact

Period = Literal["today", "yesterday", "last_7_days", "last_30_days", "month", "custom", "lifetime"]


class TotalsFilters(BaseModel):
    model_config = ConfigDict(extra="forbid")
    period: Period | None = None
    from_date: date | None = Field(default=None, alias="from")
    to_date: date | None = Field(default=None, alias="to")
    account_id: UUID | None = None
    definition_id: UUID | None = None
    data_origin: Literal["real", "synthetic", "unknown"] | None = None
    view: Literal["all", "spend", "unlinked"] | None = None
    search: Annotated[str | None, Field(max_length=200)] = None
    effective_status: Annotated[str | None, Field(max_length=40)] = None
    campaign_id: Annotated[str | None, Field(max_length=255)] = None
    adset_id: Annotated[str | None, Field(max_length=255)] = None
    inventory_state: Annotated[str | None, Field(max_length=40)] = None
    include_context: Literal["0", "1"] | None = None


def utc_now():
    return datetime.now(timezone.utc)


async def read_totals(bridge, base, ad_id, filters, detail):
    params = filters.model_dump(by_alias=True, exclude_none=True, mode="json") if filters else {}
    path = base + (f"ads/{ad_id}/" if ad_id else "") + "totals/"
    if ad_id:
        return compact(await bridge.api(path, params, area="analysis"), detail)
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
            raise ToolError("lifetime requires ad_id; for a project use from/to (at most 366 days) or get_analysis_dealer_results by month.")
        inventory = await bridge.api(base + "ads/", {"limit": 1}, area="analysis")
        accounts = inventory.get("accounts", [])
        if params.get("account_id"):
            accounts = [a for a in accounts if a.get("id") == params["account_id"]]
            if not accounts:
                raise ToolError("account_id does not identify an active accessible account in this project.")
        zones = {a.get("timezone_name") for a in accounts}
        if len(zones) > 1:
            raise ToolError("The project mixes timezones; provide account_id or an explicit from/to window for totals.")
        # With no accounts there are no facts; the wall also uses the UTC day.
        zone = next(iter(zones), "UTC")
        try:
            today = utc_now().astimezone(ZoneInfo(zone)).date()
        except (ZoneInfoNotFoundError, TypeError, ValueError):
            raise ToolError("The account has no valid timezone; use an explicit from/to window.") from None
        end = today - timedelta(days=1) if key == "yesterday" else today
        start = (end.replace(day=1) if key == "month" else
                 end - timedelta(days={"last_7_days": 6, "last_30_days": 29}.get(key, 0)))
        params.update({"from": str(start), "to": str(end)})
        period = {"key": key, "from": str(start), "to": str(end), "timezone": zone}
    value = await bridge.api(path, params, area="analysis")
    return compact({"period": period, **value} if period else value, detail)
