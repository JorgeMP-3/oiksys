"""An installation behind Tailscale Serve uses one Tailscale name and a port for each address."""
import re

LABEL = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
HOST = rf"(?:{LABEL}\.)+[a-z]{{2,63}}"
TAILNET = re.compile(rf"({LABEL}\.{LABEL}\.ts\.net):([1-9][0-9]{{3,4}})")


def tailnet_ports(lab, portal, login, agents=None):
    """The local port of each address behind Serve, or None. `agents` is the optional door for agents."""
    names = {"PORTAL": portal, "LOGIN": login, **({"AGENTS": agents} if agents else {})}
    if any(":" in name for name in names.values()):
        found = {key: TAILNET.fullmatch(name) for key, name in names.items()}
        if all(found.values()) and len({match[1] for match in found.values()}) == 1:
            ports = {key: match[2] for key, match in found.items()}
            if len(set(ports.values())) == len(ports) and all(1024 <= int(port) <= 65535 for port in ports.values()):
                return ports
        raise ValueError("Use one machine.tailnet.ts.net name with a different port from 1024 to 65535 for each address.")
    if len(set(names.values())) != len(names) or not all(re.fullmatch(HOST, name) for name in names.values()):
        raise ValueError("Use a different lower-case DNS name for each address.")
    if lab and not all(name.endswith(".test") for name in names.values()):
        raise ValueError("The offline lab only accepts .test names.")
    return None


def tailnet_files(release, lab, agents):
    """Only earlier labs can use the old overrides, which also turn off HSTS."""
    server = release / "deploy/server"
    legacy = lab and not (server / "tailnet.yaml").is_file()
    prefix = "test/" if legacy else ""
    files = [prefix + "tailnet.yaml"]
    cookies = ["test/portal.caddy" if legacy else "tailnet-portal.caddy"]
    if agents:
        files.append(prefix + "connector-tailnet.yaml")
        cookies.append("test/connector.caddy" if legacy else "tailnet-connector.caddy")
    if not all((server / name).is_file() for name in files + cookies):
        raise ValueError("This release cannot serve these Tailscale addresses.")
    return files
