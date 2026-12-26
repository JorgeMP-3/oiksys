"""Whose a ClickUp place is.

ClickUp is read with one credential for the whole company, so this decides what a person may take out of it. The
portal's registry of clients decides, and nothing else: whoever manages a Plane project can rename it, and that must
not open anything.
"""
from __future__ import annotations

import re

from plane_mcp.oiksys_permissions import _client_id
from .importer import folded
from .transport import ImportFailure


def spelled(name):
    """A name without what changes from one application to another: capitals, accents, signs and «Grupo» in front."""
    words = re.findall(r'[^\W_]+', folded(name))
    return ' '.join(words[1:] if len(words) > 1 and words[0] in ('grupo', 'grup') else words)


def client_links(mapping):
    """``clients`` of the operator's file: the ID of a ClickUp space or folder -> the client it belongs to."""
    links = mapping.get('clients', {})
    if not isinstance(links, dict) or any(not re.fullmatch(r'[a-zA-Z0-9_-]{1,128}', place)
            or not _client_id(client, directory=True) for place, client in links.items()):
        raise ImportFailure('invalid_clickup_clients')
    return links


def owners(place, registry, links):
    """The clients a ClickUp space or folder can belong to: the one linked to it or, without a link, every one with
    its name, which need not be unique. Empty if it is of no known client."""
    linked = links.get(str(place['id']))
    if linked:
        return [linked]
    name = spelled(place['name'])
    return registry.named(lambda registered: spelled(registered) == name) if name else []
