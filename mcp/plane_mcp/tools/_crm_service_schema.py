"""Closed MCP input for the CRM write contract."""
import re
import unicodedata
from datetime import date
from decimal import Decimal
from functools import lru_cache
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator


class Closed(BaseModel):
    model_config = ConfigDict(extra='forbid', hide_input_in_errors=True)


Revision = Annotated[int, Field(strict=True, ge=0)]

Client = Annotated[str, Field(strict=True, pattern=r'^cl_[0-9a-hjkmnp-tv-z]{26}$')]
CanonicalUUID = Annotated[str, Field(strict=True, pattern=r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')]
def business_text(value):
    value = re.sub(r' +', ' ', unicodedata.normalize('NFC', value).strip(' '))
    if (not value or len(value) > 120
            or any(not (c.isalpha() or c.isdigit() or c in " ., ;:-_/()'&+=#") for c in value)):
        raise ValueError('invalid business text')
    patterns = (r'@', r'(?:https?://|www\.|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,63}\b)',
        r'(?<![0-9])(?:\+?[0-9][ .()-]*){9,15}(?![0-9])', r'\bbearer +\S+',
        r'\b(?:api[ ._-]*key|access[ ._-]*token|token|secret|pass[ ._-]*word|contraseña)[ ._-]*[:=][ ]*\S+',
        r'\bsk-[a-z0-9]{16,}\b', r'\b[a-z0-9_-]{4,}\.[a-z0-9_-]{4,}\.[a-z0-9_-]{4,}\b')
    if any(re.search(pattern, value, re.IGNORECASE) for pattern in patterns):
        raise ValueError('invalid business text')
    return value


BusinessText = Annotated[str, Field(strict=True), AfterValidator(business_text)]
Flag = Annotated[bool, Field(strict=True)]
MetaID = Annotated[str, Field(strict=True, pattern=r'^[0-9]{16,20}$')]
LeadID = Annotated[str, Field(strict=True, pattern=r'^[A-Za-z0-9._:-]{1,256}$')]
# Decimal text avoids a binary-float round trip at the MCP boundary; CRM receives a JSON number.
Amount = Annotated[str, Field(strict=True, pattern=r'^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,2})?$')]


@lru_cache
def source_model(providers):
    """The source of an installation with these providers. The order of the fields is the one the CRM receives."""
    class Source(Closed):
        provider: Literal[providers]
        external_source_id: Annotated[str, Field(strict=True, pattern=r'^[a-z0-9][a-z0-9-]{0,127}$')]
        source_name: BusinessText
        timezone_name: Literal['Europe/Madrid', 'Atlantic/Canary', 'UTC']
    return Source


class Coverage(Closed):
    complete: Flag
    scope: Literal['visible_page', 'consecutive_pages', 'lead_cohort']
    since: date | None
    until: date | None

    @model_validator(mode='after')
    def valid_window(self):
        if ((self.since is None) != (self.until is None) or self.since and self.since > self.until
                or self.complete and (self.scope != 'lead_cohort' or self.since is None)):
            raise ValueError('invalid coverage')
        return self


class Row(Closed):
    crm_lead_id: LeadID | None
    identity_robust: Flag
    unit: Literal['lead', 'cliente']
    lead_date: date | None
    sale: Flag | None
    appointment: Flag | None
    attended: Flag | None
    provisional: Flag | None
    amount: Amount | None
    ad_id: MetaID | None
    leadgen_id: MetaID | None
    status_label: BusinessText | None
    campaign_name: BusinessText | None
    model: BusinessText | None

    @model_validator(mode='after')
    def valid_row(self):
        if self.crm_lead_id is not None and (not self.identity_robust or self.unit != 'lead'):
            raise ValueError('lead identity must be robust and belong to a lead')
        if self.attended is True and self.appointment is not True:
            raise ValueError('attendance requires appointment')
        if self.amount is not None and Decimal(self.amount) > Decimal('9999999999.99'):
            raise ValueError('invalid amount')
        return self

    def wire(self):
        row = self.model_dump(mode='json')
        row.pop('identity_robust')
        row.pop('unit')
        if row['amount'] is not None:
            amount = Decimal(row['amount'])
            row['amount'] = int(amount) if amount == amount.to_integral_value() else float(amount)
        return row
