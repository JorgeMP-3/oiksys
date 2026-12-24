"""Validate the read-only extension without projecting human confirmation tokens."""
import hashlib
import json
from typing import Annotated, Literal
from uuid import UUID

from mcp.server.mcpserver.exceptions import ToolError
from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, ValidationError

Sha = Annotated[str, Field(pattern=r'^[0-9a-f]{64}$')]
Text = Annotated[str, Field(min_length=1, max_length=255)]


class Closed(BaseModel):
    model_config = ConfigDict(extra='forbid')


class Pair(Closed):
    brand: Text
    model: Text


class Source(Closed):
    kit: Text
    style: Text
    style_label: Text
    relative_path: Annotated[str, Field(max_length=1000, pattern=r'^grapheus/[^/]+/ilustraciones/coches/')]
    brand: Text
    index_sha256: Sha


class Suggestion(Closed):
    rule: Literal['k3-name.v1']
    index_sha256: Sha
    sources: Annotated[list[Source], Field(min_length=1, max_length=32)]
    pair: Pair | None
    reason: Literal['ambiguous_name', 'generic_name'] | None
    sha256: Sha


class OfferPair(Closed):
    work_item_id: UUID
    revision: Annotated[StrictInt, Field(ge=0)]
    sha256: Sha


class Kit(Closed):
    version_id: UUID
    resource_set_hash: Sha


class Evidence(Closed):
    kits: list[Kit]


class Provenance(Closed):
    kind: Literal['manual', 'accepted_k3_name']
    suggestion: Suggestion | None
    offer_pair: OfferPair | None
    evidence: Evidence


class Declaration(Closed):
    id: UUID
    resource_version_id: UUID
    confirmed_by: UUID
    request_id: UUID
    policy_version: Literal['grapheus.vehicle-reference.v1']
    source_sha256: Sha
    brand: Text
    model: Text
    provenance: Provenance
    confirmed_at: str
    revoked_by: UUID | None
    revoked_at: str | None
    revocation_reason: Annotated[str, Field(max_length=2000)]
    sha256: Sha


class Permissions(Closed):
    can_read: StrictBool


class Read(Closed):
    schema_version: Literal['grapheus.vehicle-reference.v1']
    resource_version_id: UUID
    source_sha256: Sha
    declaration: Declaration | None
    history: list[Declaration]
    suggestion: Suggestion | None
    reason: Literal['reference_unavailable'] | None
    context_sha256: Sha
    permissions: Permissions


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True).encode()).hexdigest()


def checked(value, version, source_sha256):
    try:
        Read.model_validate(value)
        if value['resource_version_id'] != version or value['source_sha256'] != source_sha256:
            raise ValueError()
        rows = [*value['history'], *([value['declaration']] if value['declaration'] else [])]
        for row in rows:
            if (row['resource_version_id'] != version or row['source_sha256'] != source_sha256
                    or row['sha256'] != digest({key: data for key, data in row.items() if key != 'sha256'})):
                raise ValueError()
        if value['declaration'] and value['declaration']['revoked_at'] is not None:
            raise ValueError()
        if any(row['revoked_at'] is None for row in value['history']):
            raise ValueError()
        suggestion = value['suggestion']
        if suggestion and suggestion['sha256'] != digest({key: data for key, data in suggestion.items() if key != 'sha256'}):
            raise ValueError()
        return value
    except (ValidationError, ValueError, TypeError, KeyError):
        raise ToolError('Invalid vehicle reference response') from None
