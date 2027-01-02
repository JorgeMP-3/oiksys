"""Use the fresh example owner to invite a third mailbox, then redeem its actual emailed link."""
import json
import sys
from django.test import RequestFactory
from plane.authentication.provider.credentials.magic_code import MagicCodeProvider
from plane.db.models import User, Workspace, WorkspaceMember
from rest_framework.test import APIClient

link = json.load(sys.stdin)
user = User.objects.get(email="owner@example.test")
space = Workspace.objects.get(slug="equipo", owner=user)
client = APIClient(HTTP_HOST="plane.example.test", HTTP_USER_AGENT="Chromium")
client.force_authenticate(user)
address = "invited@example.test"
assert not User.objects.filter(email=address).exists()
if link is None:
    response = client.post("/api/workspaces/equipo/invitations/",
                           {"emails": [{"email": address, "role": 15}]}, format="json", secure=True)
    assert response.status_code == 200, ("invite", response.status_code)
else:
    invitation_id, value = link
    request = RequestFactory(HTTP_HOST="plane.example.test", HTTP_USER_AGENT="Chromium").post("/auth/magic-generate/", secure=True)
    _, code = MagicCodeProvider(request=request, key=address).initiate()
    guest = APIClient(HTTP_HOST="plane.example.test", HTTP_USER_AGENT="Chromium")
    response = guest.post("/auth/magic-sign-up/", {"email": address, "code": code}, secure=True)
    assert response.status_code == 302 and "error_code" not in response.url, ("signup", response.status_code)
    response = guest.post(f"/api/workspaces/equipo/invitations/{invitation_id}/join/",
                          {"accepted": True, "token": value}, format="json", secure=True)
    assert response.status_code == 200, ("accept", response.status_code)
    assert WorkspaceMember.objects.filter(workspace=space, member__email=address, is_active=True, role=15).exists()
    assert guest.post("/api/workspaces/", {"slug": "other", "name": "Other"}, format="json", secure=True).status_code == 403
