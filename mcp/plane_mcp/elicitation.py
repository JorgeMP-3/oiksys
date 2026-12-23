"""Confirmation for warning-bearing operations; the client remains the trust boundary."""
from contextvars import ContextVar
from functools import wraps
from inspect import Parameter, signature
import re
from typing import Annotated

from mcp.server.mcpserver import Context, Elicit, ElicitationResult, Resolve, AcceptedElicitation
from mcp.server.mcpserver.exceptions import ToolError
from pydantic import BaseModel
from mcp.server.auth.middleware.auth_context import get_access_token
from sqlalchemy import update
from sqlmodel import Session
from starlette.concurrency import run_in_threadpool

from plane_mcp.db import _engine
from plane_mcp.models import AgentConnection

request = ContextVar('confirmation_request', default=None)
mode = ContextVar('confirmation_mode', default=None)


async def remember_capability(ctx, call_next):
    # Pin with the first request that can really be asked (the capable() rule). initialize
    # never pins: whatever it offers or negotiates, our stateless transport cannot ask
    # there, so the client keeps parametro mode until it proves otherwise.
    try:
        pin = ctx.method != 'initialize' and usable(
            ctx.session.client_capabilities, ctx.protocol_version, ctx.session.can_send_request)
    except (AttributeError, ValueError, RuntimeError):
        pin = False
    token = get_access_token()
    if pin and token and token.claims and token.claims.get('connection_id'):
        def remember():
            with Session(_engine) as session:
                session.exec(update(AgentConnection).where(
                    AgentConnection.id == token.claims['connection_id'],
                    AgentConnection.elicitation_declared.is_not(True)).values(elicitation_declared=True))
                session.commit()
        await run_in_threadpool(remember)
    return await call_next(ctx)


class Approval(BaseModel):
    confirm: bool


def warning(name, args):
    if name == 'apply_crm_source_mapping':
        expected = args.get('expected') or {}
        previous = expected.get('client_id') if isinstance(expected, dict) else None
        if previous is None:
            return ('La fuente será manual: crmnav rechazará su ingesta. ¿Confirmas esta asociación?'
                    if args.get('capture') in (None, 'manual') else None)
        if previous != args.get('client_id') or args.get('capture') is not None:
            return 'La ingesta de crmnav puede detenerse hasta reconfigurar el worker. ¿Confirmas este cambio?'
        return None
    if args.get('confirm_token') is not None:
        return 'Confirma la operación destructiva indicada en la vista previa: ' + name.replace('_', ' ') + '.'
    return None


def usable(caps, protocol_version, back_channel):
    elicitation = caps.elicitation if caps else None
    if elicitation is None or (elicitation.form is None and elicitation.url is not None):
        return False
    # Legacy elicitation needs a back-channel, absent on our stateless HTTP transport.
    return bool(protocol_version and (protocol_version >= '2026-07-28' or back_channel))


def capable(ctx):
    try:
        return usable(ctx.client_capabilities, ctx.protocol_version, ctx.session.can_send_request)
    except (AttributeError, ValueError, RuntimeError):
        return False


async def resolve_confirmation(ctx: Context) -> Approval | Elicit[Approval]:
    current = request.get()
    if not current:
        return Approval(confirm=True)
    message = warning(*current)
    if message is None:
        return Approval(confirm=True)
    refs = [f'{key}: {value}' for key, value in current[1].items()
            if key.endswith('_id') and isinstance(value, str)
            and re.fullmatch(r'(?:[0-9a-f-]{36}|cl_[0-9a-hjkmnp-tv-z]{26})', value)]
    if refs:
        message += ' ' + ', '.join(refs[:4])
    if not capable(ctx):
        token = get_access_token()
        connection_id = token.claims.get('connection_id') if token and token.claims else None
        with Session(_engine) as session:
            connection = session.get(AgentConnection, connection_id) if connection_id else None
            if connection is None or connection.elicitation_declared:
                mode.set('rechazado')
                raise ToolError('Esta conexión exige elicitation para confirmar el aviso; declara la capacidad y vuelve a intentarlo.')
        mode.set('parametro')
        return Approval(confirm=True)
    mode.set('elicitation')
    return Elicit(message, Approval)


Confirmation = Annotated[ElicitationResult[Approval], Resolve(resolve_confirmation)]


def confirmed(function):
    """Inject a server-resolved parameter without exposing it in the tool schema."""
    @wraps(function)
    async def wrapped(*args, **kwargs):
        result = kwargs.pop('human_confirmation')
        if not isinstance(result, AcceptedElicitation) or not result.data.confirm:
            mode.set('rechazado')
            raise ToolError('Confirmación rechazada o cancelada; no se aplicó la operación.')
        if mode.get() == 'elicitation' and function.__name__ == 'apply_crm_source_mapping':
            kwargs['acknowledge_worker_warning'] = True
        return await function(*args, **kwargs)

    wrapped.__annotations__ = {**function.__annotations__, 'human_confirmation': Confirmation}
    params = list(signature(function).parameters.values())
    params.append(Parameter('human_confirmation', Parameter.KEYWORD_ONLY, annotation=Confirmation))
    wrapped.__signature__ = signature(function).replace(parameters=params)
    return wrapped
