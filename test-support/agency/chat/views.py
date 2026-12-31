import json
from datetime import datetime
from html import escape

from chat import PEOPLE, ROOT, ZONE, channels, messages

S = json.loads((ROOT / "es.json").read_text())
FACES = {"/" + photo + ".png": (ROOT / (photo + ".png")).read_bytes()
         for _, photo in PEOPLE.values() if photo}
CSS = (ROOT / "style.css").read_bytes()


def page(body):
    return f"""<!doctype html><html lang="es"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{S['title']} · {S['agency']}</title><link rel="stylesheet" href="/style.css">
<body>{body}</body></html>"""


def face(person):
    name, file = PEOPLE[person]
    if file:
        return f'<img src="/{file}.png" width="48" height="48" alt="">'
    return f'<b aria-hidden="true">{name[0]}</b>'


def choose(nonce=None):
    rows = ""
    for person, (name, _) in PEOPLE.items():
        label = face(person) + name
        rows += (f'<button name="person" value="{person}">{label}</button>' if nonce
                 else f'<a href="/?as={person}">{label}</a>')
    if nonce:
        rows = f"""<form method="post" action="/consent"><p>{S['grant']}</p>
<input type="hidden" name="nonce" value="{nonce}">{rows}
<button name="person" value="deny">{S['deny']}</button></form>"""
    return page(f"""<main class="chooser"><strong>{S['agency']} · {S['title']}</strong>
<h1>{S['allow' if nonce else 'enter']}</h1>{rows}</main>""")


def conversation(db, person, key):
    mine = channels(db, person)
    if not key and mine:
        key = mine[0]["id"]
    channel = next((c for c in mine if c["id"] == key), None)
    if not channel:
        return 404, page(f'<main><a href="/">{S["switch"]}</a><p>{S["missing"]}</p></main>')
    links = ""
    for c in mine:
        active = 'aria-current="page"' if c == channel else ""
        mark = S["private"] + " ·" if c["id"].startswith(("D", "G")) else "#"
        links += f'<a {active} href="/?as={person}&amp;channel={c["id"]}">{mark} {escape(c["name"])}</a>'
    today = datetime.now(ZONE).date()
    previous = None
    content = ""
    for message in messages(db, key):
        at = datetime.fromtimestamp(float(message["ts"]), ZONE)
        if previous != at.date():
            previous = at.date()
            day = {0: S["today"], 1: S["yesterday"]}.get((today - previous).days, at.strftime("%d/%m/%Y"))
            content += f'<h2>{day}</h2>'
        indent = 'class="reply"' if "thread_ts" in message else ""
        content += f"""<article {indent}>{face(message['user'])}<div>
<strong>{message['user_name']}</strong> <time datetime="{at.isoformat()}" title="{at:%d/%m/%Y %H:%M}">{at:%H:%M}</time>
<p dir="auto">{escape(message['text'])}</p></div></article>"""
    return 200, page(f"""<div class="layout"><aside>
<a class="who" href="/">{face(person)}<span>{PEOPLE[person][0]}<small>{S['switch']}</small></span></a>
<details><summary>{S['title']}</summary><nav>{links}</nav></details>
<nav class="desktop">{links}</nav></aside>
<main><header><small>{S['agency']}</small><h1>{escape(channel['name'])}</h1></header>
<section tabindex="0"><div>{content or S['empty']}</div></section></main></div>""")
