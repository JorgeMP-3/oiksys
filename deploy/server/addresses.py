"""The only lab that delegates TLS uses one Tailscale name and two ports."""
import re

LABEL = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
HOST = rf"(?:{LABEL}\.)+[a-z]{{2,63}}"
TAILNET = re.compile(rf"({LABEL}\.{LABEL}\.ts\.net):([1-9][0-9]{{3,4}})")


def tailnet_ports(lab, portal, login):
    if lab and (":" in portal or ":" in login):
        first, second = TAILNET.fullmatch(portal), TAILNET.fullmatch(login)
        if first and second and first[1] == second[1] and first[2] != second[2]:
            ports = {"PORTAL": first[2], "LOGIN": second[2]}
            if all(1024 <= int(port) <= 65535 for port in ports.values()):
                return ports
        raise ValueError("Use one machine.tailnet.ts.net name with two different ports from 1024 to 65535.")
    if portal == login or not all(re.fullmatch(HOST, h) for h in (portal, login)):
        raise ValueError("Use two different lower-case DNS names.")
    if lab and not all(h.endswith(".test") for h in (portal, login)):
        raise ValueError("The offline lab only accepts .test names.")
    return None
