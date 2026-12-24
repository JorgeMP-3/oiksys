"""The scope kept with each action. What the agent says is never trusted for an old action."""
from contextvars import ContextVar
import json
import re

from sqlalchemy import event
from plane_mcp.models import AgentAction
from plane_mcp.oiksys_permissions import _uuid

current_projects = ContextVar('action_projects', default=None)
clickup_filter = ContextVar('clickup_filter', default=None)


@event.listens_for(AgentAction, 'before_insert')
def record_projects(mapper, connection, action):
    projects = current_projects.get()
    if projects:
        action.projects = json.dumps(projects, separators=(',', ':'))


def action_projects(action):
    if action.projects:
        try:
            values = json.loads(action.projects)
            if isinstance(values, list) and values and all(_uuid(v) == v for v in values):
                return values
        except (ValueError, TypeError):
            pass
        return None
    # Earlier actions: the path kept in our own record proves their project.
    try:
        data = json.loads(action.undo_data or '{}')
        path = data.get('path') or data.get('root')
        match = re.search(r'/projects/([0-9a-fA-F-]{36})/', path) if isinstance(path, str) else None
        project = _uuid(match.group(1)) if match else None
        return [project] if project else None
    except (ValueError, TypeError, AttributeError):
        return None
