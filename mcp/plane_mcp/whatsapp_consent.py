"""Operator command for the reviewed, person-specific pilot release order."""
import argparse
import asyncio
import sys

import httpx
from sqlmodel import Session

from plane_mcp import delegated_plane
from plane_mcp.config import get_settings
from plane_mcp.db import _engine
from plane_mcp.oiksys_identity import IdentityClient


async def run(args):
    settings = get_settings()
    if args.action == 'revoke':
        with Session(_engine) as session:
            return delegated_plane.revoke_existing_connection(session=session, person_id=args.person,
                                                               connection_id=args.connection)
    if not args.binding or args.version is None or not settings.oiksys_bff_url or not settings.oiksys_bff_token:
        return False
    try:
        async with httpx.AsyncClient(base_url=settings.oiksys_bff_url,
                headers={'Authorization': 'Bearer ' + settings.oiksys_bff_token},
                trust_env=False, follow_redirects=False) as http, delegated_plane.binding_client(settings) as binding:
            with Session(_engine) as session:
                return await delegated_plane.grant_existing_connection(session=session, identity=IdentityClient(http),
                    binding_http=binding, person_id=args.person, binding_id=args.binding,
                    binding_version=args.version, connection_id=args.connection,
                    pilot_person_id=settings.delegation_pilot_person_id)
    except Exception:
        return False


def main():
    parser = argparse.ArgumentParser(description='Grant or revoke the WhatsApp channel for one explicit connection.')
    parser.add_argument('action', choices=('grant', 'revoke'))
    parser.add_argument('--person', required=True)
    parser.add_argument('--connection', required=True)
    parser.add_argument('--binding')
    parser.add_argument('--version', type=int)
    args = parser.parse_args()
    ok = asyncio.run(run(args))
    print('consent updated' if ok else 'consent unavailable')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
