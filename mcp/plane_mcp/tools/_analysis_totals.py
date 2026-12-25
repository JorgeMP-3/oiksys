"""Adapt MCP reporting periods to the existing bounded project metrics contract."""
from datetime import date, datetime, timezone
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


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
