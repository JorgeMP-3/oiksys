"""Create and check a cold installation archive on the operator's host."""
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import re
import tarfile
import agents
import applications
import tools
import way_out
from addresses import tailnet_files, tailnet_ports

INVENTORY = ".backup-v1.json"
CLUSTER = "postgres/18/docker"


def require(condition):
    if not condition:
        raise ValueError("Incomplete installation")


def digest(stream):
    checksum = hashlib.sha256()
    for block in iter(lambda: stream.read(1024 * 1024), b""):
        checksum.update(block)
    return checksum.hexdigest()


def check_release(root):
    revision = (root / "revision").read_text().strip()
    require(re.fullmatch("[0-9a-f]{40}", revision))
    # Check the unpacked deployment files against the exact tree used by Docker.
    with tarfile.open(root / "source.tar.gz", "r:gz") as source:
        require(source.pax_headers.get("comment") == revision)
        for item in source:
            path = root / item.name
            if item.isdir():
                require(path.is_dir())
            elif item.issym():
                require(path.is_symlink() and os.readlink(path) == item.linkname)
            else:
                require(item.isfile() and path.is_file() and not path.is_symlink())
                with path.open("rb") as actual, source.extractfile(item) as expected:
                    require(digest(actual) == digest(expected))
    for file in ("compose.yaml", "Caddyfile", "init.sql", "Dockerfile", "bootstrap.mjs",
                 "iam/configure.py", "iam/invitations.py", "iam/theme.css", "iam/es.json"):
        require((root / "deploy/server" / file).stat().st_size)


def validate(root):
    settings = json.loads((root / "settings.json").read_text())
    for key in ("PORTAL", "LOGIN", "FIRST_ADMIN", "SMTP_FROM", "SMTP_HOST", "SMTP_PORT"):
        require(settings[key])
    require(settings["LAB"] in ("0", "1") and "TLS" in settings and "SMTP_USER" in settings)
    lab = settings["LAB"] == "1"
    for name in ("bff", "iam", "pg_bff", "pg_iam", "admin", "door", "oidc", "key", "sessions", "owners", "smtp"):
        file = root / "secrets" / name
        require(file.is_file() and (file.stat().st_size or (lab and name == "smtp")))
    for name in ("bff", "iam"):
        require((root / "secrets" / name).read_bytes() == (root / "secrets" / ("pg_" + name)).read_bytes())
    for name in ("site", "news", "roles"):
        json.loads((root / "site" / (name + ".json")).read_text())
    check_applications(root)
    tools.check(root, root / "release")
    require((root / "site/theme.css").is_file())
    for name in ("logo", "favicon"):
        require((root / "site/public/brand" / (name + ".svg")).stat().st_size)
    check_release(root / "release")
    if (root / "previous").exists():
        check_release(root / "previous")
    if lab:
        require((root / "release/deploy/server/test/lab.yaml").is_file())
    door = agents.address(settings, root / "release")
    ports = tailnet_ports(lab, settings["PORTAL"], settings["LOGIN"], door)
    if ports:
        tailnet_files(root / "release", lab, door)
        require(lab or settings["SMTP_USER"])
    elif lab:
        for name in ("root.crt", "root.key"):
            require((root / "caddy/caddy/pki/authorities/local" / name).stat().st_size)
    if not ports:
        for domain in (settings["LOGIN"], settings["PORTAL"]):
            certs = root / "caddy/caddy/certificates"
            require(any((folder / (domain + ".key")).is_file() and (folder / (domain + ".crt")).is_file()
                        for folder in certs.glob("*/" + domain)))
    cluster = root / CLUSTER
    require((cluster / "PG_VERSION").read_text().strip() == "18" and not (cluster / "postmaster.pid").exists())
    for name in ("global/pg_control", "global/pg_filenode.map", "postgresql.conf", "pg_hba.conf"):
        require((cluster / name).stat().st_size)
    require(any((cluster / "pg_wal").glob("[0-9A-F]" * 24)))
    databases = [d for d in (cluster / "base").iterdir() if d.name.isdecimal()]
    # postgres, two templates, bff and authentik must all be present.
    require(len(databases) >= 5)
    for database in databases:
        require((database / "PG_VERSION").read_text().strip() == "18")
        require((database / "pg_filenode.map").stat().st_size)
    return settings


def check_applications(root):
    names = set(applications.policy(root / "site"))
    require(names == set(applications.installed(root)))
    door = agents.address(applications.read(root / "settings.json"), root / "release")
    if not names and not door:
        require(not (root / applications.OVERLAY).exists())
        return
    for path in (applications.OVERLAY, "identity/signing", "identity/public.jwk"):
        require((root / path).stat().st_size)
    services = applications.read(root / "identity/services")
    require(set(services) == names | ({agents.SERVICE} if door else set()))
    if door:
        require(applications.read(root / "site/site.json")["mcpUrl"] == f"https://{door}/mcp")
        agents.check(root, require)
    if names:
        applications.require_support(root / "release", root / "site")
        require((root / "routes/routes.caddy").stat().st_size)
    for name in names:
        package = root / "applications" / name
        manifest = applications.read(root / "site/modules" / name / applications.MANIFEST)
        # A program with an MCP of its own, or the bot of the company, is only its card: what runs is of the release.
        require(manifest["nombre"] == name and (package / "server/index.mjs").is_file() != way_out.is_card(manifest))
        if manifest["datos_propios"] is not None:
            require((package / "data").is_dir())
        with (package / "credential").open("rb") as stream:
            require(services[name] == {"apps": [name], "token_sha256": digest(stream)})


def entry(item, stream):
    if item.isfile():
        with stream() as data:
            value = digest(data)
    elif item.issym():
        value = "link:" + item.linkname
    else:
        require(item.isdir())
        value = "directory"
    return [item.mode & 0o7777, item.uid, item.gid, value]


def pack(root, output):
    validate(root)
    inventory = {}
    with tarfile.open(fileobj=output, mode="w:gz", compresslevel=5) as archive:
        def record(item):
            path = Path(item.name)
            if path == Path(root.name) / "maintenance":
                return None
            inventory[item.name] = entry(item, lambda: (root.parent / path).open("rb"))
            return item

        archive.add(root, arcname=root.name, filter=record)
        data = json.dumps(inventory, sort_keys=True).encode()
        info = tarfile.TarInfo(root.name + "/" + INVENTORY)
        info.mode, info.size = 0o600, len(data)
        archive.addfile(info, io.BytesIO(data))
    output.flush()
    os.fsync(output.fileno())
    output.seek(0)
    verify(root.name, output, inventory)


def verify(name, stream, expected=None):
    seen = {}
    inventory = None
    with gzip.GzipFile(fileobj=stream, mode="rb") as uncompressed:
        with tarfile.open(fileobj=uncompressed, mode="r:") as archive:
            for item in archive:
                path = Path(item.name)
                require(path.parts and path.parts[0] == name and ".." not in path.parts)
                require(item.name not in seen and inventory is None)
                if item.name == name + "/" + INVENTORY:
                    require(item.isfile())
                    inventory = json.load(archive.extractfile(item))
                else:
                    seen[item.name] = entry(item, lambda: archive.extractfile(item))
        # Consume the gzip trailer, including its CRC, even after tar's end marker.
        while uncompressed.read(1024 * 1024):
            pass
    require(inventory and inventory == seen and (expected is None or expected == seen))


def publish(root, target):
    # Linux drops an anonymous inode even on SIGKILL or power loss. linkat publishes it
    # only after the archive has passed the same checks as a restore, without replacement.
    directory = os.open(target.parent, os.O_DIRECTORY)
    try:
        with os.fdopen(os.open(target.parent, os.O_RDWR | os.O_TMPFILE, 0o600), "w+b") as output:
            pack(root, output)
            os.link(f"/proc/self/fd/{output.fileno()}", target.name, dst_dir_fd=directory)
            os.fsync(directory)
    finally:
        os.close(directory)
