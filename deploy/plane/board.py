"""Read the installation file before touching Docker or asking for credentials."""
import json
from pathlib import Path
import re
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

TEXT = json.loads(Path(__file__).with_name("es.json").read_text())


def require(condition, field, reason="invalid"):
    if not condition:
        raise SystemExit(TEXT[reason].format(field))


def unique(values, field):
    keys = [v.casefold() for v in values]
    require(len(keys) == len(set(keys)), field, "duplicate")


def mapping(items):
    unique([key for key, _ in items], "JSON")
    return dict(items)


def name(value, field, limit=60, prefix=False):
    require(isinstance(value, str) and value.strip() and (prefix or value == value.strip())
            and len(value.encode("utf-16-le")) <= limit * 2 and value.isprintable(), field)
    return value


def names(values, field, limit=20, length=60, prefix=False):
    require(isinstance(values, list) and len(values) <= limit, field)
    unique([name(v, field, length, prefix) for v in values], field)


def read(path):
    try:
        data = json.loads(Path(path).read_text(), object_pairs_hook=mapping)
    except json.JSONDecodeError as error:
        raise SystemExit(TEXT["syntax"].format(error.lineno)) from None
    fields = "file_limit_mib host mail owner workspace timezone projects columns labels months kinds choices carried".split()
    require(isinstance(data, dict), "JSON")
    for key in fields:
        require(key in data, key)
    require(set(data) == set(fields), ", ".join(sorted(set(data) - set(fields))))
    limit = data["file_limit_mib"]
    require(type(limit) is int and 1 <= limit <= 4096, "file_limit_mib", "limit")
    mail = data["mail"]
    require(isinstance(mail, dict) and set(mail) == {"host", "user", "from"}, "mail")
    for host in (data["host"], mail["host"]):
        require(re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", name(host, "host", 253)), "host")
    require(mail["host"] != data["host"], "mail.host")
    name(mail["user"], "mail.user", 255)
    for field, value in [("owner", data["owner"]), ("mail.from", mail["from"])]:
        require(re.fullmatch(r"[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}", name(value, field, 254)), field)
    require(re.fullmatch("[a-z][a-z0-9-]{0,47}", name(data["workspace"], "workspace")), "workspace")
    try:
        ZoneInfo(name(data["timezone"], "timezone"))
    except (ValueError, ZoneInfoNotFoundError):
        require(False, "timezone")
    projects = data["projects"]
    require(isinstance(projects, list) and projects, "projects")
    for pair in projects:
        require(isinstance(pair, list) and len(pair) == 2 and isinstance(pair[0], str)
                and re.fullmatch("[A-Z][A-Z0-9]{0,4}", pair[0]), "projects", "projects")
        name(pair[1], "projects", 80)
    for column in zip(*projects):
        unique(column, "projects")
    cols = data["columns"]
    names(cols, "columns")
    require(len(cols) >= 3 and cols[-1] == "Publicado" and
            not {v.casefold() for v in cols} & {"backlog", "todo", "in progress", "done", "cancelled"}, "columns", "columns")
    labels = data["labels"]
    names(labels, "labels", 200, 80)
    months = data["months"]
    names(months, "months", 60)
    require(months and sorted(months) == months and all(re.fullmatch(r"20\d\d-(0[1-9]|1[0-2])", v) for v in months), "months", "months")
    kinds = data["kinds"]
    require(isinstance(kinds, list) and 1 <= len(kinds) <= 20, "kinds")
    for kind in kinds:
        require(isinstance(kind, dict) and set(kind) in ({"id", "name", "steps"}, {"id", "name", "steps", "labels"}), "kinds")
        require(re.fullmatch("[a-z][a-z0-9-]{0,31}", name(kind["id"], "kinds.id")), "kinds.id")
        name(kind["name"], "kinds.name")
        names(kind["steps"], "kinds.steps")
        names(kind.get("labels", []), "kinds.labels", length=80)
        require(set(kind.get("labels", [])) <= set(labels), "labels", "labels")
    for field in ("name", "id"):
        unique([k[field] for k in kinds], "kinds." + field)
    choices = data["choices"]
    require(isinstance(choices, list) and len(choices) <= 20, "choices")
    for item in choices:
        require(isinstance(item, dict) and set(item) == {"name", "prefix"}, "choices")
        name(item["name"], "choices.name")
    prefixes = [v["prefix"] for v in choices]
    names(prefixes, "choices.prefix", prefix=True)
    names(data["carried"], "carried", prefix=True)
    for prefix in prefixes + data["carried"]:
        require(any(label.startswith(prefix) for label in labels), "labels", "labels")
    return data


def tasks(data):
    return {"schema_version": "oiksys.plane-tasks.kinds.v1", **{k: data[k] for k in ("kinds", "choices", "carried")}}
