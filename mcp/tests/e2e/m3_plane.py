"""Disposable M3 HTTP acceptance: synthetic data and an in-process queue stand-in.

Run only in the private mcp-m3-* backend container on its disposable database.
The service tests use real browser consent, CSRF and exchange over HTTP.
"""
import hashlib
import json
import os
import uuid
from importlib import import_module
from pathlib import Path

import django

django.setup()
from celery.app.task import Task
Task.apply_async = lambda *args, **kwargs: None
from django.conf import settings
from django.contrib.auth import BACKEND_SESSION_KEY, HASH_SESSION_KEY, SESSION_KEY
from django.core.management import call_command
from plane.db.models import (AnalysisAccount, AnalysisAd, AnalysisProjectSettings, GrapheusExecution,
                             Issue, Project, ProjectMember, State, User, Workspace, WorkspaceMember)
from plane.utils.grapheus_contract import (PIPELINE_VERSION, PROVIDER, SOURCE_STATE, TARGET_STATE,
                                          WORKFLOW_ID, WORKFLOW_VERSION_ID, briefing_hash, issue_revision)

settings.MCP_PUBLIC_BASE_URL = "http://localhost:8000"
settings.MCP_SERVICE_SECRET_SHA256 = hashlib.sha256(b"synthetic-mcp-service-secret-32-characters").hexdigest()
settings.ALLOWED_HOSTS = ["mcp-m3-i489-api", "localhost", "testserver"]
settings.CSRF_TRUSTED_ORIGINS = ["http://mcp-m3-i489-api:8000"]
call_command("migrate", interactive=False, verbosity=0)
nonce = uuid.uuid4().hex
owner = User.objects.create(email=f"m3-http-{nonce}@synthetic.test", username="m3-http-" + nonce, is_active=True)
workspace = Workspace.objects.create(slug="mcp-m3-local-" + nonce, name="M3 local acceptance", owner=owner)
WorkspaceMember.objects.create(workspace=workspace, member=owner, role=20)
project = Project.objects.create(workspace=workspace, identifier="M3", name="Synthetic client", network=2)
ProjectMember.objects.create(workspace=workspace, project=project, member=owner, role=20)
AnalysisProjectSettings.objects.create(project=project, mode="ads")
state = State.objects.create(workspace=workspace, project=project, name="Briefing", group="unstarted", default=True)
issue = Issue.objects.create(workspace=workspace, project=project, state=state, name="Synthetic piece", created_by=owner)
account = AnalysisAccount.objects.create(project=project, provider="meta_ads", external_account_id="m3-local-account",
                                        timezone_name="Europe/Madrid", currency="EUR", registry_revision="synthetic")
ad = AnalysisAd.objects.create(account=account, external_ad_id="m3-local-ad", name="Synthetic ad", effective_status="ACTIVE",
                               status="ACTIVE", data_origin="synthetic")
briefing = {"objective": "Synthetic", "audience": "Synthetic", "message": "HTTP acceptance"}
execution = GrapheusExecution.objects.create(workspace=workspace, project=project, work_item=issue, actor=owner,
    actor_roles_snapshot={"project_role": 20, "workspace_role": 20}, issue_revision=issue_revision(issue.updated_at),
    source_state=SOURCE_STATE, target_state=TARGET_STATE, briefing_snapshot=briefing, briefing_hash=briefing_hash(briefing),
    provider=PROVIDER, pipeline_version=PIPELINE_VERSION, workflow_id=WORKFLOW_ID, workflow_version_id=WORKFLOW_VERSION_ID,
    idempotency_key="m3-local-execution", status="awaiting_master_approval")
settings.GRAPHEUS_HTTP_PROJECTS = [str(project.id)]
settings.GRAPHEUS_HTTP_URL = "http://synthetic-motor.invalid"
settings.GRAPHEUS_HTTP_KEY = "synthetic-test-key-not-a-secret-0001"
session = import_module(settings.SESSION_ENGINE).SessionStore()
session[SESSION_KEY] = str(owner.pk)
session[BACKEND_SESSION_KEY] = "django.contrib.auth.backends.ModelBackend"
session[HASH_SESSION_KEY] = owner.get_session_auth_hash()
session.create()
fixture = {"session_cookie": session.session_key, "cookie_name": settings.SESSION_COOKIE_NAME, "user_id": str(owner.id),
           "workspace_slug": workspace.slug, "project_id": str(project.id), "work_item_id": str(issue.id),
           "ad_id": str(ad.id), "execution_id": str(execution.id), "state_id": str(state.id)}
if os.environ.get("MCP_GRAPHEUS_LIBRARY_URL"):
    # Optional K4 acceptance: actual private catalog + synthetic original on RAM.
    from django.core.files.base import ContentFile
    from plane.db.models import FileAsset
    settings.GRAPHEUS_HTTP_URL = os.environ["MCP_GRAPHEUS_LIBRARY_URL"]
    settings.GRAPHEUS_HTTP_KEY = "synthetic-grapheus-test-key-not-a-secret-0001"
    settings.MEDIA_ROOT = "/dev/shm/k4-originals"
    settings.DEFAULT_FILE_STORAGE = "django.core.files.storage.FileSystemStorage"
    settings.STORAGES = {"default": {"BACKEND": "django.core.files.storage.FileSystemStorage",
                                    "OPTIONS": {"location": settings.MEDIA_ROOT}}}
    raw = b'<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><text id="headline" x="5" y="40">Synthetic</text></svg>'
    asset = FileAsset(workspace=workspace, project=project, issue=issue, created_by=owner,
        entity_type=FileAsset.EntityTypeContext.ISSUE_ATTACHMENT, is_uploaded=True,
        size=len(raw), attributes={"type": "image/svg+xml", "name": "synthetic.svg"})
    asset.asset.save("synthetic.svg", ContentFile(raw), save=True)
    fixture["source_asset_id"] = str(asset.id)
path = Path(os.environ.get("MCP_M3_FIXTURE_OUT", "/e2e/native.json"))
path.write_text(json.dumps(fixture))
path.chmod(0o600)
print("M3 synthetic fixture ready", flush=True)
call_command("runserver", "0.0.0.0:8000", use_reloader=False)
