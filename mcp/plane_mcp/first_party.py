"""Closed server configuration; client metadata never selects a trusted profile."""
from plane_mcp import nexo_profile, issues_profile


def profile(client_id):
    return {nexo_profile.CLIENT_ID: nexo_profile, issues_profile.CLIENT_ID: issues_profile}.get(client_id)


def configured():
    return [p for p in (nexo_profile, issues_profile) if p.client() is not None]
