"""A connection tied to the retired Plane credential provider is never a portal grant."""
from sqlmodel import Session, select

from plane_mcp.db import _engine
from plane_mcp.models import ConsentDelivery


async def current(call):
    if not call:
        return False
    with Session(_engine) as session:
        return session.exec(select(ConsentDelivery).where(ConsentDelivery.connection_id == call.connection_id)).first() is None
