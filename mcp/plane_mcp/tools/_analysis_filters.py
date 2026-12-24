"""Only filters understood by each native Analysis reader; MCP enums are explicit."""
from typing import Annotated, Literal
from datetime import date
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from plane_mcp.tools._analysis_totals import Period

AdField = Literal["id", "name", "client", "status", "spend", "leads", "cpl", "cpl_change_pct", "verdict",
                  "ai.judgement", "ai.action", "ai.reason", "ai.confidence", "coverage", "work_item", "thumbnail",
                  "account_id", "project_id", "campaign_id", "adset_id", "link_state", "cohort", "external_ad_id", "attention", "ad_url", "grapheus", "brand"]
AdFields = Annotated[list[AdField] | None, Field(min_length=1, max_length=27)]
MetricField = Literal["spend", "leads", "cpl", "ctr", "impressions", "clicks", "cpm", "coverage"]
MetricFields = Annotated[list[MetricField] | None, Field(min_length=1, max_length=8)]


class SelectionFilters(BaseModel):
    model_config = ConfigDict(extra="forbid")
    from_date: date | None = Field(default=None, alias="from")
    to_date: date | None = Field(default=None, alias="to")
    account_id: UUID | None = None
    definition_id: UUID | None = None
    data_origin: Literal["real", "synthetic", "unknown"] | None = None
    search: Annotated[str | None, Field(max_length=200)] = None
    effective_status: Annotated[str | None, Field(max_length=128)] = None


class InventoryFilters(SelectionFilters):
    campaign_id: Annotated[str | None, Field(max_length=255)] = None
    adset_id: Annotated[str | None, Field(max_length=255)] = None
    inventory_state: Annotated[str | None, Field(max_length=40)] = None
    view: Literal["all", "spend", "unlinked"] | None = None
    group_by: Literal["", "campaign_id", "adset_id"] | None = None


class WallFilters(SelectionFilters):
    period: Period | None = None
    effective_status: Annotated[str | None, Field(max_length=128)] = None
    cohort: Literal["delivering", "not_delivering", "rejected"] | None = None
    brand: Annotated[str | None, Field(max_length=255, description=(
        "Brand key (seat, cupra, toyota…) or none for «Sin marca». When Anuncios serves the read it is the campaign "
        "brand shown on the portal wall (campaign_brand_source says where it comes from); with Analysis, the business "
        "line brand."))] = None
    link_state: Literal["", "linked", "unlinked", "unavailable"] | None = None
    order: Literal["spend", "attention", "name", "leads", "cpl", "cpl_desc"] | None = None
    ai: Literal["", "disagree", "agree", "missing"] | None = None
    group: Literal["", "client"] | None = None
    verdict: Literal["", "bad", "warn", "good", "insufficient", "unknown"] | None = None
    include: Literal["card_series"] | None = None
    ad: UUID | None = None


class WallSeriesFilters(WallFilters):
    by: Literal["", "project", "account", "concept"] | None = None


def parameters(filters, *, limit=None, cursor=None):
    values = filters.model_dump(by_alias=True, exclude_none=True, mode="json") if filters else {}
    return {**values, **({"limit": limit} if limit is not None else {}), **({"cursor": cursor} if cursor else {})}
