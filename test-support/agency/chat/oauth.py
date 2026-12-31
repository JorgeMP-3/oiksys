import base64
import hashlib
import json
import re
import secrets
import time
from urllib.parse import urlencode, unquote_plus

from chat import DATA, PEOPLE, setting

AUTHORIZE = "/oauth/v2_user/authorize"
TOKEN = "/api/oauth.v2.user.access"
MCP = "https://mcp.canales.tejado.test:18499/mcp"
CLIENT = json.loads((DATA / "client.json").read_text())


def metadata(origin):
    return dict(issuer=origin, authorization_endpoint=origin + AUTHORIZE, token_endpoint=origin + TOKEN,
                response_types_supported=["code"], grant_types_supported=["authorization_code", "refresh_token"],
                code_challenge_methods_supported=["S256"],
                token_endpoint_auth_methods_supported=["client_secret_basic", "client_secret_post"])


def authorize(db, form):
    callback = setting(db, "callback")
    challenge = form.get("code_challenge", "")
    if (not callback or form.get("redirect_uri") != callback or form.get("client_id") != CLIENT["client_id"]
            or form.get("response_type") != "code" or not form.get("state")
            or form.get("resource", MCP) != MCP):
        raise ValueError
    if "code_challenge" in form or "code_challenge_method" in form:
        if form.get("code_challenge_method") != "S256" or not re.fullmatch(r"[a-zA-Z0-9_-]{43}", challenge):
            raise ValueError
    nonce = secrets.token_urlsafe()
    db.execute("DELETE FROM consent WHERE expires<=?", (time.time(),))
    db.execute("INSERT INTO consent VALUES (?,?,?)", (nonce, json.dumps(form), time.time() + 300))
    return nonce


def consent(db, form):
    row = db.execute("DELETE FROM consent WHERE id=? AND expires>? RETURNING request",
                     (form["nonce"], time.time())).fetchone()
    if not row:
        raise ValueError
    request = json.loads(row[0])
    params = dict(state=request["state"])
    if form["person"] == "deny":
        params.update(error="access_denied")
    elif form["person"] in PEOPLE:
        params.update(code=secrets.token_urlsafe())
        db.execute("DELETE FROM codes WHERE expires<=?", (time.time(),))
        db.execute("INSERT INTO codes VALUES (?,?,?,?)", (
            params["code"], form["person"], request.get("code_challenge"), time.time() + 60))
    else:
        raise ValueError
    callback = request["redirect_uri"]
    return callback + ("&" if "?" in callback else "?") + urlencode(params)


def token(db, form, auth):
    if auth:
        if not auth.startswith("Basic ") or "client_secret" in form:
            raise ValueError
        pair = base64.b64decode(auth[6:], validate=True).decode().split(":", 1)
        client, secret = map(unquote_plus, pair)
    else:
        client, secret = form.get("client_id"), form.get("client_secret", "")
    if client != CLIENT["client_id"] or not secrets.compare_digest(secret.encode(), CLIENT["client_secret"].encode()):
        return 401, dict(error="invalid_client")
    if form.get("resource", MCP) != MCP:
        return 400, dict(error="invalid_target")
    grant = form.get("grant_type")
    if grant == "authorization_code":
        row = db.execute("DELETE FROM codes WHERE id=? AND expires>? RETURNING person,challenge",
                         (form.get("code"), time.time())).fetchone()
        if row and row["challenge"]:
            verifier = form.get("code_verifier", "")
            digest = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
            if not re.fullmatch(r"[a-zA-Z0-9._~-]{43,128}", verifier) or digest != row["challenge"]:
                return 400, dict(error="invalid_grant")
        if form.get("redirect_uri") != setting(db, "callback"):
            return 400, dict(error="invalid_grant")
    elif grant == "refresh_token":
        row = db.execute("DELETE FROM tokens WHERE refresh=? RETURNING person", (form.get("refresh_token"),)).fetchone()
    else:
        return 400, dict(error="unsupported_grant_type")
    if not row:
        return 400, dict(error="invalid_grant")
    access, refresh = secrets.token_urlsafe(), secrets.token_urlsafe()
    db.execute("INSERT INTO tokens VALUES (?,?,?,?)", (access, refresh, row["person"], time.time() + 3600))
    return 200, dict(access_token=access, token_type="Bearer", expires_in=3600,
                     refresh_token=refresh, user_id=row["person"])
