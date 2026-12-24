"""Synthetic fixtures only. Run inside the disposable Plane instance."""
import json
from importlib import import_module
from pathlib import Path
from django.conf import settings
from django.contrib.auth import BACKEND_SESSION_KEY,HASH_SESSION_KEY,SESSION_KEY
from plane.db.models import User,Workspace,WorkspaceMember,Project,ProjectMember,State

user,_=User.objects.get_or_create(email='mcp-local@example.test',defaults={'username':'mcp-local','is_active':True,'first_name':'MCP','last_name':'Test'})
user.set_password('synthetic-local-test-password')
user.save()
workspace,_=Workspace.objects.get_or_create(slug='mcp-local',defaults={'name':'Local MCP','owner':user})
WorkspaceMember.objects.get_or_create(workspace=workspace,member=user,defaults={'role':20})
project,_=Project.objects.get_or_create(workspace=workspace,identifier='MCP',defaults={'name':'MCP Acceptance','network':0,'cycle_view':True,'module_view':True})
ProjectMember.objects.get_or_create(workspace=workspace,project=project,member=user,defaults={'role':20})
for name,group in [('Todo','unstarted'),('In progress','started'),('Done','completed')]:
    State.objects.get_or_create(project=project,name=name,defaults={'workspace':workspace,'group':group,'color':'#3b82f6','default':group=='unstarted'})
session=import_module(settings.SESSION_ENGINE).SessionStore()
session[SESSION_KEY]=str(user.pk)
session[BACKEND_SESSION_KEY]='django.contrib.auth.backends.ModelBackend'
session[HASH_SESSION_KEY]=user.get_session_auth_hash()
session.create()
Path('/tmp/mcp-session.json').write_text(json.dumps({'session_cookie':session.session_key,'user_id':str(user.id),'workspace_slug':workspace.slug,'project_id':str(project.id)}))
print('Synthetic Plane account and project created')
