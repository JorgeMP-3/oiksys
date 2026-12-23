"""Immutable identity established from the verified OAuth access token."""
from dataclasses import dataclass


@dataclass(frozen=True)
class AgentCall:
    user_id: str
    auth_version: int
    connection_id: str
    client_id: str
    undo: bool = False
    person_id: str | None = None
