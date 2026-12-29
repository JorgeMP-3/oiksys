"""Private host and HTTPS authority accepted by the operator of one way out."""
import ipaddress
import ssl
from urllib.parse import urlsplit


def folder(state, name):
    return state / "private-outside" / name


def binding(state, name, address, text):
    directory = folder(state, name)
    try:
        url = urlsplit(address)
        host, ip = (directory / "host").read_text().split()
        target = ipaddress.IPv4Address(ip)
        networks = ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")
        if (url.scheme != "https" or host != url.hostname or
                not any(target in ipaddress.ip_network(net) for net in networks)):
            raise ValueError()
        ca = directory / "root.crt"
        ssl.create_default_context(cafile=str(ca))
        return host, str(target), ca
    except (ValueError, OSError, AttributeError) as error:
        raise ValueError(text["privateHost"].format(name=name)) from error


def check(release, state, name, policy, text):
    if not (release / "deploy/server/private_outside.py").is_file():
        raise ValueError(text["privateVersion"].format(name=name))
    binding(state, name, policy.get("outside"), text)


def accept(state, name, policy, text):
    if "outside" in policy and folder(state, name).exists():
        check(state / "release", state, name, policy, text)
        # Older catalogues reject unknown policy fields even with an older operator.
        policy["private_outside"] = True
