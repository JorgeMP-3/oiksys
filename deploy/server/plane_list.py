"""The list of clients that `oiksys fill` reads, written from the projects of a Plane. It only reads them. The key goes in a header to
that Plane and nowhere else: neither the file, nor an error, nor what is printed has it."""

import csv
import io
import json
import os
import re
import unicodedata
from http.client import HTTPException
from urllib import error as errors
from urllib import request
from urllib.parse import urlsplit

PAGE, PAGES, BYTES = 100, 20, 10_000_000
IDENTIFIER = re.compile(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")


class Failed(Exception):
    """Its text is the name of the sentence that says it."""


class Stay(request.HTTPRedirectHandler):
    """The key does not follow a Plane that sends to another place."""

    def redirect_request(self, *_):
        return None


def plain(name):
    """For the order: «Óptica» goes among the names with O."""
    return "".join(sign for sign in unicodedata.normalize("NFD", name.strip()) if not unicodedata.combining(sign)).casefold()


def workspace(address):
    """The origin and the workspace of the address that a browser shows, https://plane.example.test/demo."""
    try:
        url = urlsplit(address.strip())
        url.port
    except ValueError:
        raise Failed("planeAddress") from None
    found = re.fullmatch(r"/([A-Za-z0-9_-]{1,80})/?", url.path)
    if url.scheme != "https" or not url.hostname or url.username or url.query or url.fragment or not found:
        raise Failed("planeAddress")
    return f"https://{url.netloc}", found[1]


def projects(address, key, opener=None):
    """The projects that whoever has that key sees, without the archived ones: [(name, address)]."""
    origin, space = workspace(address)
    if not re.fullmatch(r"[\x21-\x7e]{8,200}", key):
        raise Failed("planeKeyWrong")
    opener = opener or request.build_opener(request.ProxyHandler({}), Stay)
    rows = {}
    for page in range(PAGES):
        order = request.Request(f"{origin}/api/v1/workspaces/{space}/projects/?per_page={PAGE}&cursor={PAGE}:{page}:0&fields=id,name,archived_at",
                                headers={"X-API-Key": key, "Accept": "application/json", "User-Agent": "OikSys"})
        try:
            with opener.open(order, timeout=20) as answer:
                body = json.loads(answer.read(BYTES))
            for one in body["results"]:
                if not IDENTIFIER.fullmatch(one["id"]) or not isinstance(one["name"], str):
                    raise ValueError
                if not one.get("archived_at"):
                    rows[one["id"]] = one["name"]
            more = body["next_page_results"]
        except errors.HTTPError as error:
            raise Failed({401: "planeKeyWrong", 403: "planeKeyWrong", 404: "planeAddress", 429: "planeSlow"}.get(error.code, "planeSilent")) from None
        except OSError:
            raise Failed("planeSilent") from None
        except (ValueError, KeyError, TypeError, AttributeError, HTTPException):
            raise Failed("planeStrange") from None
        if not more:
            return sorted(((name, f"{origin}/{space}/projects/{one}/issues/") for one, name in rows.items()), key=lambda row: plain(row[0]))
    raise Failed("planeStrange")


def write(path, rows, columns):
    """As a spreadsheet in Spanish opens it with two clicks. Only its owner reads it, and what is there is never written over."""
    text = io.StringIO()
    out = csv.writer(text, delimiter=";", lineterminator="\r\n")
    out.writerow(columns)
    for name, address in rows:
        name = " ".join(name.split())
        # A spreadsheet runs what begins like this. With a space before, it is a text, and `oiksys fill` takes the space away.
        out.writerow([" " + name if name[:1] in ("=", "+", "-", "@") else name, "", "", "", address])
    # Before the file is made: a name with half a sign, that cannot be written, would leave it there and empty.
    data = text.getvalue().encode("utf-8-sig", "replace")
    file = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(file, "wb") as stream:
        stream.write(data)
