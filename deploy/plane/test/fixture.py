"""Inside the example only. Check the original identifiers again after recovery."""
import json
import sys
from plane.db.models import Workspace, Project, Issue, IssueComment, User, FileAsset
from rest_framework.test import APIClient

mode = sys.stdin.read().strip()
user = User.objects.get(email="owner@example.test")
space = Workspace.objects.get(slug="equipo", owner=user)
project = Project.objects.get(workspace=space, identifier="NUBE", name="Autos Nubelia")
client = APIClient(HTTP_HOST="plane.example.test")
client.force_authenticate(user)
assert client.post("/api/workspaces/", {"slug": "other", "name": "Other"}, format="json", secure=True).status_code == 403
base = f"/api/workspaces/equipo/projects/{project.pk}/issues/"


def post(path, body):
    response = client.post(base + path, body, format="json", secure=True)
    assert response.status_code in (200, 201), response.status_code
    return response.data["id"]


if mode == "create":
    parent = post("", {"name": "Winter offer"})
    for task in ("Artwork", "Video"):
        post("", {"name": task, "parent_id": str(parent)})
    post(f"{parent}/comments/", {"comment_html": "<p>Use the second cut</p>"})
piece = Issue.objects.get(project=project, name="Winter offer")
assert set(Issue.objects.filter(parent=piece).values_list("name", flat=True)) == {"Artwork", "Video"}
assert IssueComment.objects.filter(issue=piece, comment_html__contains="second cut").exists()
info = {"project": str(project.pk), "issue": str(piece.pk)}
if mode != "create":
    info["asset"] = str(FileAsset.objects.get(issue=piece, is_uploaded=True, size=128 * 1024**2).pk)
print("FIXTURE " + json.dumps(info))
