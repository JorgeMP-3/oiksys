"""Break four behaviours on purpose, in a copy of the connector: python break_four.py COPY/mcp"""
import sys
from pathlib import Path

BREAKS = [
    # A replayed (stolen) refresh token cuts the local connection but leaves the credential in Plane to the retry every 30 s.
    ('plane_mcp/oauth.py',
     '    if not await revocations.deliver_pending(affected) and connection_id is not None:',
     '    if connection_id is not None and not await revocations.deliver_pending(affected):'),
    # /oauth/revoke answers "done" although Plane did not confirm.
    ('plane_mcp/oauth.py',
     '            if not await revocations.deliver_pending([connection.id]):',
     '            if not await revocations.deliver_pending([connection.id]) and False:'),
    # Undoing an ad link removes whatever is linked now, even if somebody changed it later.
    ('plane_mcp/tools/_analysis_link_undo.py',
     "    if current.get('current_revision') != data['revision'] or not isinstance(work, dict) or work.get('id') != data['work_item_id']:",
     '    if not isinstance(work, dict):'),
    # An undo with an unknown outcome goes back to "applied", ready to be repeated.
    ('plane_mcp/tools/_analysis_link_undo.py',
     '        if 400 <= exc.status_code < 500:',
     '        if True:'),
]
for file, before, after in BREAKS:
    path = Path(sys.argv[1]) / file
    text = path.read_text()
    assert text.count(before) == 1, file
    path.write_text(text.replace(before, after))
