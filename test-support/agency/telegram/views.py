"""Spanish lab pages. Only the creation response ever receives the bot key."""
from datetime import datetime
from html import escape
from zoneinfo import ZoneInfo

from bot import BOT, GROUP, PEOPLE, ROOT, S, blocked, get, history, started
from formatting import render

ZONE = ZoneInfo("Europe/Madrid")
ASSETS = {"/style.css": ("text/css", (ROOT / "style.css").read_bytes()),
          "/phone.js": ("text/javascript", (ROOT / "phone.js").read_bytes())}
for _, _, photo in S["people"].values():
    if photo:
        ASSETS[f"/{photo}.png"] = ("image/png", (ROOT / (photo + ".png")).read_bytes())


def page(body):
    return f"""<!doctype html><html lang="es"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{S['title']} · {S['agency']}</title><link rel="stylesheet" href="/style.css">
<script defer src="/phone.js"></script><body>{body}</body></html>"""


def person(key):
    first, last, photo = S["people"][key]
    avatar = f'<img src="/{photo}.png" alt="">' if photo else f'<b aria-hidden="true">{first[0]}</b>'
    return f'{avatar}<strong>{first} {last}</strong>'


def brand():
    return f'<small>{S["title"]} · {S["agency"]}</small>'


def form(path, label, content=""):
    return f'<form method="post" action="{path}">{content}<button>{label}</button></form>'


def admin(db, token=None):
    if token:
        main = f"""<h1>{S['one']}</h1><p>{S['once']}</p>
<input id="key" readonly aria-label="{S['copy']}" value="{escape(token)}">
<button id="copy" data-success="{S['copied']}" data-manual="{S['manual']}">{S['copy']}</button>
<a class="exit" href="/">{S['done']}</a>"""
    else:
        action = S["replace" if get(db, "created") else "new"]
        main = S["ready"] if get(db, "digest") else S["create"] + form("/admin", action)
        main = f"""<h1>{S['bot']}</h1><p>@{BOT['username']}</p>{main}<a class="exit" href="/">{S['pick']}</a>"""
    return page(f'<main class="pick">{brand()}{main}</main>')


def choose(db, start):
    rows = ""
    if get(db, "created"):
        suffix = "&amp;start=" + start if start else ""
        for key in PEOPLE:
            rows += f'<a class="person" href="/?as={key}{suffix}">{person(key)}</a>'
    else:
        rows = f'<p>{S["first"]}</p>'
    action = S["admin" if get(db, "digest") else ("replace" if get(db, "created") else "new")]
    hint = f'<p>{S["link"]}</p>' if start else ""
    return page(f"""<main class="pick">{brand()}<h1>{S['choose']}</h1>{hint}{rows}
<a class="exit" href="/admin">{action}</a></main>""")


def bubbles(db, chat, user):
    output = ""
    today = datetime.now(ZONE).date()
    previous = None
    for message in history(db, chat):
        at = datetime.fromtimestamp(message["date"], ZONE)
        if previous != at.date():
            previous = at.date()
            day = {0: S["today"], 1: S["yesterday"]}.get((today - previous).days, at.strftime("%d/%m/%Y"))
            output += f'<small>{day}</small>'
        author = message["from"]
        if "new_chat_members" in message:
            output += f'<small>{author["first_name"]} {S["added"]}</small>'
            continue
        name = f'<strong>{author["first_name"]}</strong>' if chat == GROUP["id"] else ""
        side = "mine" if author == user else "received"
        output += f"""<article class="{side}">{name}<div dir="auto">{render(message)}</div>
<time datetime="{at.isoformat()}" title="{at:%d/%m/%Y %H:%M}">{at:%H:%M}</time></article>"""
    if not output:
        output = f'<p>{S["none" if chat == GROUP["id"] else "welcome"]}</p>'
    return output


def phone(db, key, group, start):
    user = PEOPLE[key]
    chat = GROUP["id"] if group else user["id"]
    joined, stop = started(db, chat), blocked(db, chat)
    title = S["group" if group else "bot"]
    switch = S["back" if group else "group"]
    target = f'/?as={key}' + ("" if group else "&amp;group=1")
    path = f'/?as={key}' + ("&amp;group=1" if group else "")
    toggle = ""
    if not group and joined:
        action = "unblock" if stop else "block"
        toggle = form(path + "&amp;do=" + action, S[action])
    if stop:
        footer = f'<p>{S["blocked"]}</p>'
        if start:
            toggle = form(path + "&amp;do=unblock&amp;start=" + start, S["unblock"])
    elif group and not joined:
        footer = form(path + "&amp;do=add", S["add"])
    elif start:
        footer = f'<p>{S["link"]}</p>' + form(path + "&amp;do=start&amp;start=" + start, S["start"])
    else:
        field = f'<textarea rows="1" name="text" required aria-label="{S["placeholder"]}" placeholder="{S["placeholder"]}"></textarea>'
        footer = form(path + "&amp;do=send", S["send"], field)
    others = "".join(f'<a class="person" href="/?as={other}">{person(other)}</a>'
                     for other in PEOPLE if other != key)
    return page(f"""<main class="phone"><aside>{brand()}
<div class="identity">{person(key)}</div><a href="/">{S['pick']}</a>
<a href="{target}">{switch}</a><nav>{others}</nav></aside>
<section><header><div><h1>{title}</h1><small>@{BOT['username']}</small></div>{toggle}</header>
<div id="history" tabindex="0"><div id="messages" data-url="{path}&amp;messages=1">{bubbles(db, chat, user)}</div></div>
<footer><span id="offline" role="status" hidden>{S['offline']}</span>{footer}</footer></section></main>""")
