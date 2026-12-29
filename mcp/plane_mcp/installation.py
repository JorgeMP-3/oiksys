"""The company that runs this connector: its name and its public addresses.

They come from `site.json` in the directory named by OIKSYS_INSTALLATION_DIR, the same file the portal reads.
Without that variable it is the invented company of the repository (deploy/example). Each value is checked once,
at start: a wrong address stops the service instead of trusting the wrong issuer.
"""
import json
import os
import re
from pathlib import Path
from urllib.parse import urlsplit

EXAMPLE = Path(__file__).resolve().parents[2] / 'deploy' / 'example'


def _origin(value, name):
    parts = urlsplit(value) if isinstance(value, str) else None
    if (parts is None or parts.scheme != 'https' or not parts.hostname or parts.username or parts.password
            or parts.query or parts.fragment or value != f'https://{parts.netloc}'):
        raise ValueError(f'Invalid installation {name}: an https origin is required')
    return value


def read(directory=None):
    path = Path(directory or os.environ.get('OIKSYS_INSTALLATION_DIR') or EXAMPLE) / 'site.json'
    return json.loads(path.read_text(encoding='utf-8'))


def plain(name):
    """The name goes into the instructions an agent reads, so only plain names are accepted (same rule as the portal)."""
    return (isinstance(name, str) and len(name) <= 60 and '_' not in name
            and re.fullmatch(r'(?!.*[\u115f\u1160\u3164\uffa0])[^\W_](?:[\w .,·’()-]|&(?= ))*', name) is not None)


def load(directory=None):
    """Name, portal origin and connector origin of the installation in `directory`."""
    site = read(directory)
    company = site['installation']['name']
    if not plain(company):
        raise ValueError('Invalid installation name')
    url = site['mcpUrl']
    parts = urlsplit(url) if isinstance(url, str) else None
    if parts is None or parts.query or parts.fragment:
        raise ValueError('Invalid installation mcpUrl')
    return company, _origin(site['installation']['origin'], 'origin'), _origin(f'{parts.scheme}://{parts.netloc}', 'mcpUrl')


COMPANY, PORTAL_ORIGIN, MCP_ORIGIN = load()


def called(name):
    """What the company is called now, as the portal says with each person: whoever administers changes it there."""
    global COMPANY
    if plain(name):
        COMPANY = name


PLANE = 'plane' in read()['installation']  # as in the portal, only leaving it out says that there is none
TASKS = (Path(os.environ.get('OIKSYS_INSTALLATION_DIR') or EXAMPLE) / 'modules/plane-tasks/oiksys-modulo.json').is_file()
TIME_ZONE = read()['installation'].get('timeZone', 'Europe/Madrid')
