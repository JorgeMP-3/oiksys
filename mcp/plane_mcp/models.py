"""Connections of agents (Claude, ChatGPT, Codex…) through OAuth 2.1.

Each authorization of a user for an OAuth client is a connection: what the application shows as a «connected agent»,
with its last use and its revocation. Codes and tokens are only kept as a SHA-256 hash; the client has the clear value.
"""

from datetime import datetime, timezone
from uuid import uuid4

from sqlmodel import Field, SQLModel


def _uuid() -> str:
    return uuid4().hex


def _now() -> datetime:
    return datetime.now(timezone.utc)


class OAuthClient(SQLModel, table=True):
    # DCR: a random identifier issued here. CIMD: the document's https URL.
    client_id: str = Field(primary_key=True)
    kind: str  # "dcr" | "cimd"
    client_name: str
    redirect_uris: str  # JSON: a list of URIs
    created_at: datetime = Field(default_factory=_now)
    # CIMD: when the document was downloaded; it is asked for again after a day.
    fetched_at: datetime | None = None


class AgentConnection(SQLModel, table=True):
    id: str = Field(default_factory=_uuid, primary_key=True)
    user_id: str = Field(index=True)
    person_id: str | None = None
    plane_generation: str | None = None
    client_id: str = Field(index=True)
    client_name: str
    created_at: datetime = Field(default_factory=_now)
    last_used_at: datetime | None = None
    revoked_at: datetime | None = None
    # Optional narrowing of the user's permissions for this agent only. JSON {area: level}; an absent area or NULL
    # inherits the general setting.
    levels: str | None = None
    allow_delete: bool | None = None
    elicitation_declared: bool | None = None
    # The generation of the person when they accepted it (oiksys.agent-connections.v1). Another one, or none, ends it.
    agents_generation: str | None = None
    ended_by: str | None = None  # "person" | "administrator" | "access" | "program" | "expired"
    expires_at: int | None = None  # of the last renewal token issued; None while no token has been asked for
    verified: bool | None = None
    goes_to: str | None = None  # the host the access went to, or None if it is a device
    plane_token_encrypted: str = ""
    plane_token_id: str = ""


class AgentPolicy(SQLModel, table=True):
    """What the user's agents can do, area by area.

    Without a row, the default of ``permissions`` applies: read and write everything, delete nothing.
    """

    user_id: str = Field(primary_key=True)
    levels: str = "{}"  # JSON {area: "none" | "read" | "write"}
    allow_delete: bool = False
    updated_at: datetime = Field(default_factory=_now)


class OAuthCode(SQLModel, table=True):
    code_hash: str = Field(primary_key=True)
    user_id: str = Field(index=True)
    connection_id: str
    client_id: str
    redirect_uri: str
    code_challenge: str
    resource: str
    scope: str
    auth_version: int
    expires_at: int
    used: bool = False


class OAuthToken(SQLModel, table=True):
    token_hash: str = Field(primary_key=True)
    kind: str  # "access" | "refresh"
    user_id: str = Field(index=True)
    person_id: str | None = None
    connection_id: str = Field(index=True)
    client_id: str
    resource: str
    scope: str
    # Recovering the password raises the version and leaves these tokens without value, like the application's sessions.
    auth_version: int
    expires_at: int
    revoked: bool = False


class RenewalWindow(SQLModel, table=True):
    """Only the last rotation of a local program. Nothing here can be sent to the token endpoint."""
    connection_id: str = Field(primary_key=True)
    rotation_id: str
    previous_hash: str
    access_hash: str
    rotated_at: int
    started: float
    recoverable: bool
    repeats: int = 0


class RenewalAudit(SQLModel, table=True):
    """A repeat of a spent renewal on an active connection. No addresses, request fields or token hashes."""
    id: str = Field(default_factory=_uuid, primary_key=True)
    connection_id: str = Field(index=True)
    at: int = Field(index=True)
    result: str
    seconds_after: int | None
    attempt: int | None


class AgentAction(SQLModel, table=True):
    """The agent's record: what changed, who changed it and how to undo it."""

    id: str = Field(default_factory=_uuid, primary_key=True)
    user_id: str = Field(index=True)
    person_id: str | None = None
    connection_id: str = Field(index=True)
    client_name: str
    tool: str
    area: str
    summary: str  # for the person, in Spanish
    entity_id: str | None = None
    # How it is undone: a kind from `actions` and its data in JSON.
    undo_kind: str | None = None
    undo_data: str | None = None
    projects: str | None = None  # UUIDs verified when the action is created, to filter and to undo.
    created_at: datetime = Field(default_factory=_now, index=True)
    undone_at: datetime | None = None
    status: str = "applied"
    error: str | None = None  # bounded, sanitized JSON {status,message}; never HTTP bodies


class ToolAudit(SQLModel, table=True):
    """Attempts to use tools, without the agent's parameters or answers."""
    id: str = Field(default_factory=_uuid, primary_key=True)
    plane_user_id: str | None = Field(default=None, index=True)
    person_id: str | None = None
    tool: str
    target: str | None = None
    permission_etag: str | None = None
    registry_revision: int | None = None
    registry_denied: str | None = None
    confirmation_mode: str | None = None  # `elicitation`, `parametro` or `rechazado`
    result: str = 'pending'
    created_at: datetime = Field(default_factory=_now, index=True)


class AnalysisLinkAttempt(SQLModel, table=True):
    """Outcomes of attempts sharing the same ad link request.

    Pending also covers a lost response or a process restart. Only all-definite
    rejections can close the shared action as failed; success takes precedence.
    """

    id: str = Field(default_factory=_uuid, primary_key=True)
    action_id: str = Field(foreign_key="agentaction.id", index=True)
    status: str = "pending"


class UsedConfirmToken(SQLModel, table=True):
    """A ``confirm_token`` already spent (``confirm.consume``). Deleted when it expires."""

    id: str = Field(primary_key=True)  # sha256 of the token
    expires: int  # epoch, the same as the token's


class User(SQLModel, table=True):
    """Local identity reference only. Plane owns authentication and authorization."""
    id: str = Field(primary_key=True)
    auth_version: int = 0


class PendingAuthorization(SQLModel, table=True):
    id: str = Field(primary_key=True)  # hash of random browser state
    request_data: str
    expires_at: int
    used: bool = False


class RateBucket(SQLModel, table=True):
    id: str = Field(primary_key=True)
    count: int = 0
    expires_at: int


class ConnectAssertion(SQLModel, table=True):
    jti: str = Field(primary_key=True)
    expires_at: int


class ConnectConsent(SQLModel, table=True):
    request_id: str = Field(primary_key=True)
    user_id: str
    agents_generation: str | None = None  # the one the portal signed: the connection keeps it. None, from before: refused
    csrf_hash: str
    expires_at: int


class EventNotice(SQLModel, table=True):
    """A thin `oiksys.eventos.v1` notice received from Eventos. Never the body: only the envelope and the `datos` the
    catalogue admits. Kept for 30 days, the contract's minimum (§8.5) to discard repeated notices by `id`."""
    # Existing state files use the table and column names from the Eventos wire format.
    __tablename__ = 'eventoaviso'
    id: str = Field(primary_key=True)  # ev_…: the idempotency key
    event_type: str = Field(index=True, sa_column_kwargs={'name': 'tipo'})
    type_version: int = Field(sa_column_kwargs={'name': 'version_tipo'})
    app: str  # app of oiksys.permisos.v1 that governs reading it
    entity_type: str = Field(sa_column_kwargs={'name': 'entidad_tipo'})
    entity_id: str = Field(index=True, sa_column_kwargs={'name': 'entidad_id'})
    client_id: str | None = Field(default=None, index=True, sa_column_kwargs={'name': 'cliente'})
    sequence: int | None = Field(default=None, sa_column_kwargs={'name': 'secuencia'})
    actor_type: str = Field(sa_column_kwargs={'name': 'actor_tipo'})
    actor_via: str
    occurred_at: datetime = Field(index=True, sa_column_kwargs={'name': 'ocurrido_en'})
    data: str = Field(sa_column_kwargs={'name': 'datos'})  # JSON with the known fields of the type
    received_at: datetime = Field(default_factory=_now, index=True, sa_column_kwargs={'name': 'recibido_en'})


class PendingConsentCancellation(SQLModel, table=True):
    """Encrypted handoff capability retained until a decision or expiry."""
    request_hash: str = Field(primary_key=True)
    request_encrypted: str | None
    user_id: str | None
    deadline: int
    state: str = 'pending'  # pending | cancelling | terminal
    final_result: str | None = None


class ConsentDelivery(SQLModel, table=True):
    """Durable consent state; request is encrypted because it is a browser capability."""
    request_hash: str = Field(primary_key=True)
    request_encrypted: str | None
    user_id: str | None
    connection_id: str = Field(index=True, unique=True)
    accepted_at: int | None
    deadline: int | None
    consent_version: str | None
    consent_hash: str | None
    areas: str | None
    state: str = 'accepted'  # accepted | completed | terminal
    completed_at: int | None = None
    oauth_result_encrypted: str | None = None
    revocations_done_at: int | None = None


class ConsentCredential(SQLModel, table=True):
    """Current native expiry and a durable in-flight renewal operation."""
    connection_id: str = Field(primary_key=True)
    expires_at: int
    renewal_id: str | None = None
    expected_token_id: str | None = None
    base_token_id: str | None = None


class ConsentOutbox(SQLModel, table=True):
    """Stable event identifiers survive restarts and transport re-signing."""
    receipt_id: str = Field(primary_key=True)
    request_hash: str = Field(index=True)
    kind: str  # accepted | completed | revoke_bff | revoke_plane | plane_ack_bff
    related_id: str | None = None
    acknowledged: bool = False
    plane_ack_at: int | None = None
    ack_summary: str | None = None


class DelegationReplay(SQLModel, table=True):
    """Single-use delegation IDs shared by all MCP workers."""
    id: str = Field(primary_key=True)
    expires_at: int = Field(index=True)


class WhatsappPlaneConnection(SQLModel, table=True):
    """A person's explicit WhatsApp consent to one existing Plane connection."""
    person_id: str = Field(primary_key=True)
    connection_id: str = Field(unique=True, foreign_key='agentconnection.id')
    plane_generation: str
    binding_id: str
    binding_version: int
    revoked_at: datetime | None = None


class DelegatedReadAudit(SQLModel, table=True):
    """Content-free audit for delegated calls."""
    id: str = Field(default_factory=_uuid, primary_key=True)
    person_id: str | None = None
    binding_id: str | None = None
    service: str = 'agent-bridge'
    channel: str = 'whatsapp'
    tool: str = 'invalid'
    correlation: str | None = None
    result: str = 'pending'
    reason: str = 'started'
    created_at: datetime = Field(default_factory=_now, index=True)


class AgentCallAudit(SQLModel, table=True):
    """Content-free audit of OikSys agent calls (oiksys.agents.v2 §5.3 point 6)."""
    id: str = Field(default_factory=_uuid, primary_key=True)
    agent_id: str | None = Field(default=None, index=True)
    generation_id: str | None = None
    run_id: str | None = None
    person_id: str | None = None
    service: str = 'agent-bridge'
    tool: str = 'invalid'
    correlation: str | None = None
    result: str = 'pending'
    reason: str = 'started'
    created_at: datetime = Field(default_factory=_now, index=True)
