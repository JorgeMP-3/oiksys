"""Atomic action identity for a native, replayable personal link command."""
import json
from uuid import NAMESPACE_URL, uuid5

import httpx
from mcp.server.mcpserver.exceptions import ToolError
from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from plane_mcp import actions, anuncios
from plane_mcp.tools import _anuncios_links
from plane_mcp.db import _engine
from plane_mcp.models import AgentAction, AgentConnection, AnalysisLinkAttempt
from plane_mcp.plane import PlaneError
from plane_mcp.tools._m3 import compact


def begin_link(call, ad_id, payload):
    # The existing primary key arbitrates concurrent replays without adding a
    # visible action. No HTTP result is cached: Plane rechecks each replay.
    action_id = uuid5(NAMESPACE_URL, f"plane-mcp:analysis-link:{call.user_id}:{call.connection_id}:{ad_id}:{payload['request_id']}").hex
    signature = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    summary = "Link ad " + ad_id + ": " + signature
    with Session(_engine) as session:
        action = session.get(AgentAction, action_id)
        if action is None:
            connection = session.get(AgentConnection, call.connection_id)
            if connection is None:
                raise ToolError("Reconnect your Plane account.")
            action = AgentAction(id=action_id, user_id=call.user_id, connection_id=call.connection_id,
                client_name=connection.client_name, tool="link_analysis_ad", area="analysis",
                summary=summary, entity_id=ad_id, status="pending")
            session.add(action)
            try:
                session.commit()
            except IntegrityError:
                session.rollback()
                action = session.get(AgentAction, action_id)
                if action is None:
                    raise
        # Compare the canonical payload, not the translated human summary.
        # Records written by earlier versions still replay with their original action_id.
        if action.summary.partition(": ")[2] != signature:
            raise PlaneError(409, "request_id has already been used with different arguments; use a new request_id for a different intent.")
        action.summary = summary
        attempt = AnalysisLinkAttempt(action_id=action_id)
        session.add(attempt)
        # Register this attempt and reopen a failed action in the same write
        # transaction, before sending HTTP. Applied is never downgraded.
        session.exec(update(AgentAction).where(AgentAction.id == action_id,
                     AgentAction.status == "failed").values(status="pending", error=None))
        session.commit()
        return action_id, attempt.id


def finish_attempt(action_id, attempt_id, status, error=None, *, undo_data=None):
    with Session(_engine) as session:
        # This first write serializes against begin_link and other completions,
        # including workers/processes sharing the SQLite database.
        session.exec(update(AnalysisLinkAttempt).where(AnalysisLinkAttempt.id == attempt_id).values(status=status))
        if status == "applied":
            values = {'status':'applied', 'error':None}
            if undo_data is not None:
                values.update(undo_kind='unlink_analysis_ad', undo_data=json.dumps(undo_data))
            session.exec(update(AgentAction).where(AgentAction.id == action_id,
                AgentAction.status.notin_(['undoing','undone'])).values(**values))
        else:
            uncertain = select(AnalysisLinkAttempt.id).where(
                AnalysisLinkAttempt.action_id == action_id, AnalysisLinkAttempt.status != "failed").exists()
            session.exec(update(AgentAction).where(AgentAction.id == action_id,
                         AgentAction.status == "pending", ~uncertain).values(status="failed",
                             error=actions.failure_cause(error) if error is not None else None))
        session.commit()
        action = session.get(AgentAction, action_id)
        return action.status == 'applied' and action.undone_at is None and action.undo_data is not None


async def link_ad(bridge, path, ad_id, payload, *, client_id=None, project_id=None):
    call = bridge.check("analysis", "write")
    action_id, attempt_id = None, None
    try:
        action_id, attempt_id = begin_link(call, ad_id, payload)
        if client_id:
            result = await _anuncios_links.request(bridge, "PUT", client_id, ad_id, item=payload["work_item_id"],
                                                   revision=payload["expected_revision"], request_id=payload["request_id"])
        else:
            result = await bridge.api(path, area="analysis", access="write", method="POST", json=payload)
    except (PlaneError, anuncios.AnunciosError) as exc:
        # A 4xx rejects this POST, not every POST sharing the native request_id.
        # Network/5xx failures leave their durable attempt pending to reconcile.
        if attempt_id is not None and 400 <= exc.status_code < 500:
            finish_attempt(action_id, attempt_id, "failed", error=exc)
        if exc.status_code == 409:
            try:
                current = (await _anuncios_links.request(bridge, "GET", client_id, ad_id) if client_id
                           else await bridge.api(path, area="analysis"))
            except (PlaneError, anuncios.AnunciosError, httpx.HTTPError):
                raise exc
            revision = current.get("current_revision") if isinstance(current, dict) else None
            if type(revision) is int and revision >= 0:
                raise PlaneError(409, f"{exc}; current_revision={revision}. Read get_analysis_ad_link before correcting the request.") from exc
        raise
    revision = result.get('revision') if isinstance(result, dict) else None
    work = result.get('work_item') if isinstance(result, dict) else None
    snapshot = None
    if (type(revision) is int and revision == payload['expected_revision'] + 1
            and result.get('ad_id') == ad_id and isinstance(work, dict) and work.get('id') == payload['work_item_id']):
        snapshot = {'path':path, 'revision':revision, 'work_item_id':payload['work_item_id'],
                    'request_id':str(uuid5(NAMESPACE_URL, 'plane-mcp:undo-link:' + action_id)),
                    **({'source': 'anuncios', 'client_id': client_id, 'ad_id': ad_id, 'project_id': project_id} if client_id else {})}
    undoable = finish_attempt(action_id, attempt_id, 'applied', undo_data=snapshot)
    return {"result": compact(result), "action_id": action_id,
            "undoable": undoable and result.get('current_revision') == revision}
