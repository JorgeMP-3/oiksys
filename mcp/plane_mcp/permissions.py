"""What agents can do, by area and level.

The user sets a general level in the application (Profile → Agents) and, if they want, a narrower one for each connected
agent. The most restrictive always wins. It is checked on every call, so a change applies at once, without reconnecting.

By default agents read and write everything and do not delete. The account (password, email, deleting it, managing
agents) is not an area: no agent reaches it.
"""

import json
from dataclasses import dataclass, field

from sqlmodel import Session

from plane_mcp.models import AgentConnection, AgentPolicy

# The order in which the application shows them.
AREAS = ("work", "structure", "analysis")
# Later ones: only what the connection says. A connection from before one of them does not have it.
EXPLICIT = ("crm", "tableros", "context", "mcp")
# First-party approval grants in SQLite and the Plane exchange use this field.
# It has no meaning in agent permissions and must never be mapped to another area.
LEGACY_APPROVAL_FIELD = "grapheus"
LEVELS = ("none", "read", "write")
DEFAULT_LEVEL = "write"
DEFAULT_ALLOW_DELETE = False
AREA_NAMES = {area: area for area in AREAS}
_RANK = {level: rank for rank, level in enumerate(LEVELS)}
_NEEDED = {"read": "read", "write": "write", "delete": "write"}
WHERE = "The person connects this agent again to change what they allow."


class PermissionDenied(Exception):
    """The user does not allow the agent that action. The message is for the agent."""


@dataclass(frozen=True)
class Permissions:
    levels: dict[str, str]
    allow_delete: bool
    extra: dict[str, str] = field(default_factory=dict)


def _parse(raw: str | None, *, modern: bool = False) -> dict[str, str]:
    if not raw:
        data = {}
    else:
        try:
            data = json.loads(raw)
        except ValueError:
            data = {}
        if not isinstance(data, dict):
            data = {}
    if not modern:
        return {k: v for k, v in data.items() if k in AREAS and v in LEVELS}

    # An invalid explicit value denies instead of being treated as an absent override.
    def minimum(*names):
        present = [data[name] if data[name] in LEVELS else "none" for name in names if name in data]
        return min(present, key=_RANK.__getitem__) if present else None

    plane = minimum("work", "structure", "plane")
    ads = minimum("analysis", "anuncios")
    result = {}
    if plane is not None:
        result.update(work=plane, structure=plane)
    if ads is not None:
        result["analysis"] = ads
    return result


def validate_levels(levels: dict) -> dict[str, str]:
    """Returns the clean levels or raises ``ValueError`` with the reason."""
    unknown = set(levels) - set(AREAS)
    if unknown:
        raise ValueError(f"Áreas desconocidas: {', '.join(sorted(unknown))}")
    bad = {k: v for k, v in levels.items() if v not in LEVELS}
    if bad:
        raise ValueError(f"Nivel no válido para {', '.join(sorted(bad))}: usa none, read o write")
    return dict(levels)


def user_permissions(session: Session, user_id: str, *, modern: bool = False) -> Permissions:
    policy = session.get(AgentPolicy, user_id)
    stored = _parse(policy.levels, modern=modern) if policy else _parse(None, modern=modern)
    return Permissions(
        levels={area: stored.get(area, DEFAULT_LEVEL) for area in AREAS},
        allow_delete=policy.allow_delete if policy else DEFAULT_ALLOW_DELETE,
    )


def connection_override(connection: AgentConnection, *, modern: bool = False) -> tuple[dict[str, str], bool | None]:
    return _parse(connection.levels, modern=modern), connection.allow_delete


def effective_permissions(session: Session, user_id: str, connection_id: str | None) -> Permissions:
    from plane_mcp.config import get_settings
    connection = session.get(AgentConnection, connection_id) if connection_id else None
    modern = get_settings().consent_areas_v2_enabled or bool(connection and connection.person_id)
    if connection and connection.person_id:
        user_id = connection.person_id
    base = user_permissions(session, user_id, modern=modern)
    if connection is None:
        return Permissions({area: 'none' for area in AREAS}, False) if modern else base
    override, allow_delete = connection_override(connection, modern=modern)
    levels = {area: min(base.levels[area], override.get(area, base.levels[area]), key=_RANK.__getitem__)
              for area in AREAS}
    if modern:
        plane = min(levels["work"], levels["structure"], key=_RANK.__getitem__)
        levels.update(work=plane, structure=plane)
    # Plane has no global AgentPolicy UI yet. In its absence, the explicit
    # native consent checkbox is authoritative; an unchecked checkbox still denies.
    policy = session.get(AgentPolicy, user_id)
    granted = base.allow_delete or (policy is None and allow_delete is True)
    extra = {}
    if modern:
        # New areas must be explicit on the connection. An invalid or missing
        # value denies; old connections are filled by the separate migration.
        def mapping(raw):
            def unique(pairs):
                result = {}
                for key, value in pairs:
                    if key in result:
                        raise ValueError('duplicate consent area')
                    result[key] = value
                return result
            try:
                value = json.loads(raw, object_pairs_hook=unique) if raw else {}
                return value if isinstance(value, dict) else {}
            except (ValueError, TypeError):
                return {}
        selected = mapping(connection.levels)
        if not any(key in selected for key in ('plane', 'work', 'structure')):
            levels['work'] = levels['structure'] = 'none'
        if not any(key in selected for key in ('anuncios', 'analysis')):
            levels['analysis'] = 'none'
        policy_data = mapping(policy.levels) if policy else {}
        for area in EXPLICIT:
            chosen = selected.get(area, 'none')
            if chosen not in LEVELS:
                chosen = 'none'
            # Before v2 a global CRM ceiling was expressed as analysis.
            default = policy_data.get('analysis', DEFAULT_LEVEL) if area == 'crm' else DEFAULT_LEVEL
            ceiling = policy_data.get(area, default)
            if ceiling not in LEVELS:
                ceiling = 'none'
            extra[area] = min(chosen, ceiling, key=_RANK.__getitem__)
    return Permissions(levels, granted and allow_delete is not False, extra)


def crm_area():
    from plane_mcp.config import get_settings
    from mcp.server.auth.middleware.auth_context import get_access_token
    access = get_access_token()
    person = access and access.claims and access.claims.get('person_id')
    return 'crm' if get_settings().consent_areas_v2_enabled or person else 'analysis'


def check(perms: Permissions, area: str, access: str) -> None:
    """Raises ``PermissionDenied`` if ``access`` (read, write or delete) does not fit in ``area``."""
    if access not in _NEEDED:
        raise PermissionDenied('Unknown consent action')
    if area in AREAS and area in perms.levels:
        level = perms.levels[area]
    elif area in EXPLICIT:
        level = perms.extra.get(area, 'none')
    else:
        raise PermissionDenied('Unknown consent area')
    name = AREA_NAMES.get(area, area)
    if _RANK[level] < _RANK[_NEEDED[access]]:
        if level == "none":
            raise PermissionDenied(f"The user does not allow agents to access '{name}'. {WHERE}")
        raise PermissionDenied(f"The user only allows agents to read '{name}', not change it. {WHERE}")
    if access == "delete" and not perms.allow_delete:
        raise PermissionDenied(f"The user does not allow agents to delete. {WHERE}")
