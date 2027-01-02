"""One transaction per installation phase inside Plane's manage.py shell."""
import calendar
import json
import sys
import uuid

from django.db import transaction
from plane.db.models import User, Profile, Workspace, WorkspaceMember, Project, State, Label, Cycle
from plane.license.models import Instance, InstanceAdmin, InstanceConfiguration
from plane.license.utils.encryption import encrypt_data, decrypt_data
from rest_framework.test import APIClient


def setup(data, password):
    instance = Instance.objects.get()
    if instance.is_setup_done or InstanceAdmin.objects.exists() or Workspace.objects.exists():
        raise RuntimeError("Not a new installation")
    instance.is_telemetry_enabled = instance.is_support_required = False
    instance.is_setup_done = instance.is_signup_screen_visited = True
    instance.instance_name = data["workspace"]
    instance.save()
    mail = data["mail"]
    settings = dict(ENABLE_SIGNUP="0", DISABLE_WORKSPACE_CREATION="1", ENABLE_EMAIL_PASSWORD="0",
                    ENABLE_MAGIC_LINK_LOGIN="1", ENABLE_SMTP="1", EMAIL_HOST=mail["host"],
                    EMAIL_HOST_USER=mail["user"], EMAIL_FROM=mail["from"], EMAIL_PORT="587",
                    EMAIL_USE_TLS="1", EMAIL_USE_SSL="0", EMAIL_HOST_PASSWORD=password)
    for key, value in settings.items():
        row = InstanceConfiguration.objects.get(key=key)
        if key == "EMAIL_HOST_PASSWORD" and not row.is_encrypted:
            raise RuntimeError("SMTP storage changed")
        row.value = encrypt_data(value) if row.is_encrypted else value
        if row.is_encrypted and decrypt_data(row.value) != value:
            raise RuntimeError("Encryption failed")
        row.save()
    owner = User(email=data["owner"], username=uuid.uuid4().hex, first_name="Admin",
                 is_email_verified=True, is_password_autoset=True, user_timezone=data["timezone"])
    owner.set_unusable_password()
    owner.save()
    InstanceAdmin.objects.create(user=owner, instance=instance)
    space = Workspace.objects.create(slug=data["workspace"], name=data["workspace"], owner=owner, timezone=data["timezone"])
    WorkspaceMember.objects.create(workspace=space, member=owner, role=20)
    profile, _ = Profile.objects.get_or_create(user=owner)
    profile.is_onboarded = profile.is_tour_completed = profile.is_navigation_tour_completed = True
    profile.onboarding_step = dict(profile_complete=True, workspace_create=True, workspace_invite=True, workspace_join=True)
    profile.language, profile.start_of_the_week, profile.last_workspace_id = "es", 1, space.id
    profile.save()


def projects(data):
    space = Workspace.objects.get(slug=data["workspace"], owner__email=data["owner"])
    owner = space.owner
    if Project.objects.filter(workspace=space).exists():
        raise RuntimeError("Not an empty board")

    def ask(method, path, body=None):
        client = APIClient(HTTP_HOST=data["host"])
        client.force_authenticate(owner)
        response = getattr(client, method)(f"/api/workspaces/{space.slug}/projects/{path}", body, format="json", secure=True)
        if response.status_code not in (200, 201, 204):
            raise RuntimeError(f"{method} {path} failed with {response.status_code}")
        return getattr(response, "data", None)

    cols = data["columns"]
    for code, title in data["projects"]:
        result = ask("post", "", dict(name=title, identifier=code, network=0, timezone=data["timezone"], cycle_view=True))
        project = Project.objects.get(id=result["id"], workspace=space, network=0)
        base = str(project.id) + "/"
        states = base + "states/"
        have = {state.name: states + str(state.id) + "/" for state in State.objects.filter(project=project)}
        for old, index in [("Todo", 0), ("In Progress", 1), ("Done", -2)]:
            ask("patch", have[old], {"name": cols[index]})
        for column in cols[2:-2]:
            ask("post", states, {"name": column, "group": "started", "color": "#8E4EC6"})
        ask("post", states, {"name": cols[-1], "group": "completed", "color": "#268359"})
        ask("post", have["Todo"] + "mark-default/")
        for old in ("Backlog", "Cancelled"):
            ask("delete", have[old])
        query = State.objects.filter(project=project)
        for i, column in enumerate(cols, 1):
            ask("patch", states + str(query.get(name=column).id) + "/", {"sequence": i * 10000})
        ordered = query.order_by("sequence")
        if (list(ordered.values_list("name", flat=True)) != cols
                or list(ordered.filter(group="completed").values_list("name", flat=True)) != cols[-2:]):
            raise RuntimeError("Unexpected columns")
        for label in data["labels"]:
            ask("post", base + "issue-labels/", {"name": label, "color": "#3E63DD"})
        for month in data["months"]:
            end = calendar.monthrange(*map(int, month.split("-")))[1]
            ask("post", base + "cycles/", dict(name=month, start_date=month + "-01", end_date=f"{month}-{end}"))
        for model, field in [(Label, "labels"), (Cycle, "months")]:
            if set(model.objects.filter(project=project).values_list("name", flat=True)) != set(data[field]):
                raise RuntimeError("Unexpected " + field)


with transaction.atomic():
    data, password, make_board = json.load(sys.stdin)
    if password is not None:
        setup(data, password)
    if make_board:
        projects(data)
