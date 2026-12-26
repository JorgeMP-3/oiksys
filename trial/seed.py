"""Input to manage.py shell, only through run.py's private pipe."""
import json
from plane.db.models import User, Workspace, WorkspaceMember, Project, ProjectMember, State, Issue
from plane.db.models.api import APIToken
from plane.db.models.state import DEFAULT_STATES

# No sign-in, invitations, email or real accounts.
people = []
for i in [1, 2]:
    user, created = User.objects.get_or_create(
        username=f"reader{i}", defaults={"email": f"reader{i}@lab.invalid", "is_email_verified": True})
    if created:
        user.set_unusable_password()
        user.save()
    people.append(user)

space, _ = Workspace.objects.get_or_create(slug="workbench", defaults={"name": "Workbench", "owner": people[0]})
fixtures = []
for i, user in enumerate(people, 1):
    WorkspaceMember.objects.get_or_create(workspace=space, member=user, defaults={"role": 20 if i == 1 else 15})
    project, _ = Project.objects.get_or_create(
        workspace=space, identifier=f"LAB{i}", defaults={"name": f"Workshop {i}", "network": 0})
    ProjectMember.objects.get_or_create(project=project, member=user, defaults={"role": 15})
    states = {}
    for spec in DEFAULT_STATES[:4]:
        state, _ = State.objects.get_or_create(project=project, name=spec["name"], defaults=spec)
        states[state.group] = state
    item, _ = Issue.objects.get_or_create(project=project, name=f"Cut board {i}",
                                          defaults={"state": states["unstarted"], "created_by": user})
    item.state = states["unstarted"]
    item.save()
    key = APIToken.objects.create(user=user, workspace=space)
    fixtures.append(dict(user=user.id, project=project.id, item=item.id, name=item.name,
                         done=states["completed"].id, todo=states["unstarted"].id,
                         key=key.token, key_id=key.id))
print(json.dumps(fixtures, default=str))
