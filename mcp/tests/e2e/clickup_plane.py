"""Owned ClickUp MCP → Django fixture; no live services or credentials."""
import json
import os
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4
from wsgiref.simple_server import make_server

url = urlsplit(os.environ.get('DATABASE_URL', ''))
if os.environ.get('PLANE_RUNTIME_TESTS') != '1' or url.hostname != 'cx4-clickup-mcp-pg' or url.path != '/test_plane_test':
    raise SystemExit('Only cx4-clickup-mcp-pg/test_plane_test is allowed')

import django
django.setup()
from celery import Task
from django.conf import settings
from django.core.wsgi import get_wsgi_application
from plane.api.rate_limit import ApiKeyRateThrottle
from plane.db import models as db

Task.delay = lambda *a, **kw: None
ApiKeyRateThrottle.allow_request = lambda *a, **kw: True
settings.ALLOWED_HOSTS = ['*']
settings.APP_BASE_URL = settings.WEB_URL = 'http://cx4-clickup-mcp-api:8000'
settings.DEBUG = False
owner = db.User.objects.create(email=f'{uuid4().hex}@synthetic.test', username=uuid4().hex)
workspace = db.Workspace.objects.create(name='Synthetic ClickUp import', slug=uuid4().hex, owner=owner)
db.WorkspaceMember.objects.create(workspace=workspace, member=owner, role=20)
project = db.Project.objects.create(workspace=workspace, name='Norte', identifier='NORTE', guest_view_all_features=True, module_view=True)
db.ProjectMember.objects.create(workspace=workspace, project=project, member=owner, role=20)
db.State.objects.create(workspace=workspace, project=project, name='Ready', group='completed', default=True)
db.Label.objects.create(workspace=workspace, project=project, name='clickup-needs-review', color='#60646c')
db.Module.objects.create(workspace=workspace, project=project, name='Campaigns', external_source='clickup', external_id='list809')
identities = {}
for kind, user in [('owner', owner), ('guest', None)]:
    if user is None:
        user = db.User.objects.create(email=f'{uuid4().hex}@synthetic.test', username=uuid4().hex)
        db.WorkspaceMember.objects.create(workspace=workspace, member=user, role=5)
        db.ProjectMember.objects.create(workspace=workspace, project=project, member=user, role=5)
    token = db.APIToken.objects.create(user=user, workspace=workspace, label='MCP · synthetic ClickUp')
    db.MCPToken.objects.create(api_token=token, client_name='Synthetic ClickUp', client_host='synthetic.test')
    identities[kind] = {'user_id': str(user.id), 'native_token': token.token, 'native_token_id': str(token.id)}
fixture = {**identities['owner'], 'workspace_slug': workspace.slug, 'project_id': str(project.id), 'identities': identities}
output = Path('/app/export/fixture.json')
output.write_text(json.dumps(fixture)); output.chmod(0o600); os.chown(output, 10001, 10001)
print('Synthetic ClickUp HTTP fixture ready', flush=True)
make_server('0.0.0.0', 8000, get_wsgi_application()).serve_forever()
