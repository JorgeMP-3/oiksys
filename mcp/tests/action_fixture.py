"""An existing connection with legacy action records."""
import asyncio
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlmodel import Session, select

from plane_mcp.config import encrypt
from plane_mcp.db import _engine
from plane_mcp.identity import AgentCall
from plane_mcp.mcp_server import PlaneMCP
from plane_mcp.models import User, AgentConnection, AgentPolicy, AgentAction, OAuthClient

I, E = str(uuid4()), str(uuid4())


class Registry:
    def __init__(self):
        self.functions, self.metadata = {}, {}

    def tool(self, **metadata):
        def decorate(fn):
            self.functions[fn.__name__] = fn
            self.metadata[fn.__name__] = metadata
            return fn
        return decorate


@pytest.fixture
def fake(monkeypatch):
    with Session(_engine) as session:
        session.add(User(id="person-a"))
        session.add(OAuthClient(client_id="client", kind="dcr", client_name="Synthetic", redirect_uris="[]"))
        session.add(AgentPolicy(user_id="person-a", allow_delete=True))
        for ident in ("connection", "other"):
            session.add(AgentConnection(id=ident, user_id="person-a", client_id="client", client_name="Synthetic",
                plane_token_id="synthetic-native-id", plane_token_encrypted=encrypt("plane_api_synthetic")))
        session.commit()
    bridge = PlaneMCP.__new__(PlaneMCP)
    call = AgentCall("person-a", 0, "connection", "client")
    monkeypatch.setattr(bridge, "current_call", lambda: call)

    return SimpleNamespace(bridge=bridge, registry=Registry(), call=call)


def invoke(fake, tool_name, **kwargs):
    return asyncio.run(fake.registry.functions[tool_name](**kwargs))


def action_rows():
    with Session(_engine) as session:
        return session.exec(select(AgentAction)).all()
