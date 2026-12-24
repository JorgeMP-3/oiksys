"""Typed envelopes for existing native Grapheus commands; Plane owns readiness."""
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StrictInt, model_validator

Revision = Annotated[str, Field(min_length=1, max_length=80)]
FieldText = Annotated[str, Field(min_length=1, max_length=2048)]
FormatName = Annotated[str, Field(min_length=1, max_length=64, pattern=r'^[A-Za-z0-9_-][A-Za-z0-9_.-]*$')]


class Envelope(BaseModel):
    model_config = ConfigDict(extra='forbid')


class InspectionSubject(Envelope):
    kind: Literal['candidate', 'attachment', 'video']
    asset_id: UUID
    expected_sha256: Annotated[str, Field(pattern=r'^[a-f0-9]{64}$')]
    execution_id: UUID | None = None

    @model_validator(mode='after')
    def exact_subject(self):
        if ((self.kind == 'candidate') != (self.execution_id is not None)
                or self.kind != 'candidate' and 'execution_id' in self.model_fields_set):
            raise ValueError('execution_id is required only for a candidate')
        return self


class TracerFields(Envelope):
    headline: Annotated[str, Field(min_length=1, max_length=36)]
    amount: Annotated[str, Field(min_length=1, max_length=18)]
    legal: Annotated[str, Field(min_length=1, max_length=100)]


class TracerBody(Envelope):
    expected_revision: Revision = Field(description='Current issue_revision from get_grapheus_briefing; keep its full precision.')
    fields: TracerFields


class OfferPriceSource(Envelope):
    source: Annotated[str, Field(min_length=1, max_length=80)]
    format: Literal['integer', 'decimals', 'money']


class OfferPriceLiteral(Envelope):
    literal: Annotated[str, Field(min_length=1, max_length=128)]


class BriefingBody(Envelope):
    request_id: UUID
    expected_revision: Annotated[StrictInt, Field(ge=0)]
    expected_issue_revision: Revision
    resource_version_id: UUID | None
    format: FormatName
    briefing_text: Annotated[str, Field(max_length=4000)]
    confirmed_fields: Annotated[dict[str, FieldText], Field(max_length=32)]
    attachment_ids: Annotated[list[UUID], Field(max_length=10)]
    resource_version_ids: Annotated[list[UUID], Field(max_length=19)] = []
    resource_kit_version_id: UUID | None = None
    resource_default_selection: dict | None = None
    offer_price_mapping: Annotated[dict[str, OfferPriceSource | OfferPriceLiteral], Field(max_length=32)] = {}
    analysis_version: Literal['grapheus-brief-analysis.v1', 'grapheus-brief-analysis.v2'] | None = None
    reference_ids: Annotated[list[UUID], Field(max_length=8)] = []
    missing_originals: Annotated[list[Annotated[str, Field(min_length=1, max_length=256)]], Field(max_length=10)] = []
    confirmed_facts: dict[str, FieldText] = {}


class BriefingCommand(Envelope):
    request_id: UUID
    expected_revision: Annotated[StrictInt, Field(ge=1)]
    action: Literal['ready_for_design', 'return_to_briefing']


class ProposalBriefing(Envelope):
    objective: Annotated[str, Field(min_length=1, max_length=2000)]
    audience: Annotated[str, Field(min_length=1, max_length=2000)]
    message: Annotated[str, Field(min_length=1, max_length=2000)]
    constraints: Annotated[list[Annotated[str, Field(min_length=1, max_length=500)]], Field(max_length=20)] = []


class ProposalTransition(Envelope):
    from_state: Literal['Briefing'] = Field(alias='from')
    to: Literal['Diseño']


class ProposalBody(Envelope):
    expected_revision: Revision
    pipeline_version: Literal['grapheus-s1.synthetic.v1', 'grapheus-s3.context.synthetic.v1', 'grapheus-image.runtime.v1']
    provider: Literal['synthetic', 'openai']
    transition: ProposalTransition
    briefing: ProposalBriefing
    briefing_hash: Annotated[str, Field(pattern=r'^[a-f0-9]{64}$')]
    asset_ids: Annotated[list[UUID], Field(max_length=10)]
    library_entry_ids: Annotated[list[UUID], Field(max_length=20)] = []


def payload(model):
    # The SDK validates tool inputs; direct extension callers use the same seam.
    return model.model_dump(mode='json', by_alias=True, exclude_unset=True)
