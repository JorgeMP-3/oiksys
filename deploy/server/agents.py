"""The door for agents: the connector (MCP), behind a name of its own. Without that name there is no door.

`AGENTS` in settings.json is what opens or closes it. The rest is made from it at each start, so that an
interrupted change ends the same way whichever step it stopped at.
"""
import base64
import hashlib
import json
import os
from pathlib import Path
import secrets
import tempfile
from durable import flush_directory, flush_filesystem, store

SETTING = "AGENTS"
MANIFEST = "connector.yaml"
IMAGE = "oiksys-connector"
# The connector's own user in its image (mcp/Dockerfile).
USER = 10001
# The name by which the portal knows it when it asks who somebody is and what they may do.
SERVICE = "mcp"
KEYS = ("encryption-key", "service-secret", "portal", "connections")
# While this file is there, every connection made until now is still to be ended.
ENDING = "end-agents"


def read(path):
    return json.loads(path.read_text())


TEXT = read(Path(__file__).with_name("agents.es.json"))


def supported(release):
    return (release / "deploy/server" / MANIFEST).is_file()


def address(settings, release):
    """The name of the open door, or None. A release from before there was one keeps it closed."""
    return settings.get(SETTING) or None if supported(release) else None


def change(settings, name, key=SETTING):
    # Changing the mail relay turns settings.json into a link. Replace what it leads to.
    file = settings.resolve()
    with tempfile.NamedTemporaryFile("w", dir=file.parent, delete=False) as stream:
        os.fchmod(stream.fileno(), 0o600)
        stream.write(json.dumps({**read(file), key: name}, ensure_ascii=False) + "\n")
        stream.flush()
        os.fsync(stream.fileno())
    Path(stream.name).replace(file)
    flush_directory(file.parent)


def publish(state, name):
    """The portal, its pages and the connector take the address from site.json."""
    if SETTING not in read(state / "settings.json"):
        return  # The door was never opened here: an address that somebody wrote by hand is theirs.
    file = state / "site/site.json"
    site = read(file)
    wanted = {key: value for key, value in site.items() if key != "mcpUrl"}
    if name:
        wanted["mcpUrl"] = f"https://{name}/mcp"
    if wanted != site:
        store(file, (json.dumps(wanted, ensure_ascii=False) + "\n").encode())


def end_earlier(state):
    store(state / ENDING, b"")
    flush_directory(state)


def folder(state):
    """The connector's keys and its record of connections. Closing the door keeps them."""
    target = state / "connector"
    if not target.exists():
        with tempfile.TemporaryDirectory(dir=state) as work:
            fresh = Path(work) / "connector"
            for path in (fresh, fresh / "secrets", fresh / "state"):
                path.mkdir(mode=0o700)
                os.chown(path, USER, USER)
            for name in KEYS:
                value = base64.urlsafe_b64encode(os.urandom(32)) if name == "encryption-key" else secrets.token_hex(40).encode()
                store(fresh / "secrets" / name, value, private=True, user=USER)
            flush_filesystem(fresh)
            fresh.rename(target)
            flush_directory(state)
    return target


def scopes(release):
    """What the portal lets the connector ask. A release refuses a list with something that it does not know, and then its
    portal does not start: going back to one from before a scope writes the list without it. Each one goes by a file that came with it,
    in that release or in one from before."""
    return ["identidad:person"] + [scope for scope, *files in (("context:read", "src/context.mjs"), ("context:propose", "src/proposed-texts.mjs"), ("requests:agent", "src/requests-agent.mjs"), ("apps:read", "src/app-reads.mjs"), ("apps:propose", "src/proposals.mjs", "src/task-proposals.mjs"))
                                   if any((release / file).is_file() for file in files)]


def configure(state, identity):
    """The files both ends share. Returns the connector's credential for the portal's list of services."""
    services = identity / "services"
    if not (services.is_file() and SERVICE in read(services)):
        # The door was closed until now, and nobody told the connector of those who left meanwhile.
        end_earlier(state)
    own = folder(state) / "secrets"
    store(own / "portal-keys.json", json.dumps({"keys": [read(identity / "public.jwk")]}).encode(), private=True, user=USER)
    store(identity / "connections", (own / "connections").read_bytes(), private=True)
    return {"token_sha256": hashlib.sha256((own / "portal").read_bytes()).hexdigest(),
            "apps": ["clientes", SERVICE], "scopes": scopes(state / "release")}


def check(root, require):
    """What a copy must carry for the door to open again somewhere else."""
    own, identity = root / "connector/secrets", root / "identity"
    require((root / "connector/state").is_dir())
    for name in KEYS:
        require((own / name).stat().st_size)
    require(read(identity / "services")[SERVICE]["token_sha256"] == hashlib.sha256((own / "portal").read_bytes()).hexdigest())
    require((identity / "connections").read_bytes() == (own / "connections").read_bytes())
    require(read(own / "portal-keys.json") == {"keys": [read(identity / "public.jwk")]})
