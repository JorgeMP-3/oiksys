"""Inside the example only. Check the original identifiers again after recovery."""
import json
import sys
import uuid
from django.db import transaction
from django.test import RequestFactory
from plane.authentication.provider.credentials.magic_code import MagicCodeProvider
from plane.db.models import Workspace, WorkspaceMember, Project, ProjectMember, State, Issue, IssueComment, User, Profile, FileAsset
from plane.api.rate_limit import ApiKeyRateThrottle
from plane.authentication.rate_limit import AuthenticationThrottle
from rest_framework.settings import api_settings
from rest_framework.test import APIClient

mode, steps, size = json.load(sys.stdin)
user = User.objects.get(email="owner@example.test")
space = Workspace.objects.get(slug="equipo", owner=user)
project = Project.objects.get(workspace=space, identifier="NUBE", name="Autos Nubelia")
for identifier in ("NUBE", "BRISA"):
    completed = State.objects.filter(workspace=space, project__identifier=identifier, group="completed")
    assert list(completed.order_by("sequence").values_list("name", flat=True)) == ["Hecho", "Publicado"]
client = APIClient(HTTP_HOST="plane.example.test")
client.force_authenticate(user)
assert client.post("/api/workspaces/", {"slug": "other", "name": "Other"}, format="json", secure=True).status_code == 403
base = f"/api/workspaces/equipo/projects/{project.pk}/issues/"


def post(path, body):
    response = client.post(base + path, body, format="json", secure=True)
    assert response.status_code in (200, 201), response.status_code
    return response.data["id"]


@transaction.atomic
def create():
    member = User(email="member@example.test", username=uuid.uuid4().hex, first_name="Member",
                  is_email_verified=True, is_password_autoset=True)
    member.set_unusable_password()
    member.save()
    WorkspaceMember.objects.create(workspace=space, member=member, role=15)
    ProjectMember.objects.create(workspace=space, project=project, member=member, role=15)
    profile, _ = Profile.objects.get_or_create(user=member)
    profile.last_workspace_id, profile.is_onboarded = space.id, True
    profile.save()
    parent = post("", {"name": "Winter offer", "assignee_ids": [str(user.pk)]})
    for task in steps:
        person = member if task.startswith("Publicar") else user
        post("", {"name": task, "parent_id": str(parent), "assignee_ids": [str(person.pk)]})
    post(f"{parent}/comments/", {"comment_html": "<p>Use the second cut</p>"})


if mode == "create" and not Issue.objects.filter(project=project, name="Winter offer").exists():
    create()
if mode in ("create", "restored"):
    # A real code alone must not create an account. No mail leaves this test.
    email = "uninvited@example.test"
    request = RequestFactory(HTTP_HOST="plane.example.test").post("/auth/magic-generate/", secure=True)
    _, code = MagicCodeProvider(request=request, key=email).initiate()
    guest = APIClient(HTTP_HOST="plane.example.test")
    response = guest.post("/auth/magic-sign-up/", {"email": email, "code": code}, secure=True)
    assert response.status_code == 302 and "SIGNUP_DISABLED" in response.url
    assert not User.objects.filter(email=email).exists()
piece = Issue.objects.get(project=project, name="Winter offer")
assert set(Issue.objects.filter(parent=piece).values_list("name", flat=True)) == set(steps)
assert IssueComment.objects.filter(issue=piece, comment_html__contains="second cut").exists()
design = Issue.objects.get(parent=piece, name="Diseño", assignees=user)
publish = Issue.objects.get(parent=piece, name="Publicar", assignees__email="member@example.test")
if mode == "handoff":
    assert design.state.name == "Hecho" and design.completed_at
    assert publish.state.group != "completed" and piece.state.group != "completed"
info = {"project": str(project.pk), "issue": str(piece.pk), "sequence": piece.sequence_id}
if mode == "addresses":
    # Both code requests must be counted separately while their one-minute limits are live.
    api = ApiKeyRateThrottle()
    assert (api.num_requests, api.duration, api_settings.NUM_PROXIES) == (300, 60, 1)
    throttle = AuthenticationThrottle()
    assert (throttle.num_requests, throttle.duration) == (10, 60)
    for ip in ("127.0.0.3", "127.0.0.4"):
        key = throttle.cache_format % {"scope": throttle.scope, "ident": ip}
        assert throttle.cache.get(key), "Shared or missing authentication limit"
if mode == "verify":
    assert user.last_login_ip == "127.0.0.3"
    assert User.objects.get(email="member@example.test").last_login_ip == "127.0.0.4"
files = FileAsset.objects.filter(issue=piece, is_uploaded=True, size=size, attributes__name="phone.mp4")
if mode in ("restored", "verify") or files.exists():
    info["asset"] = str(files.get().pk)
print("FIXTURE " + json.dumps(info))
