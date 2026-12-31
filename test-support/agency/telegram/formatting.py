"""Small text-only subset of the Bot API. Never render sender-supplied markup directly."""
import re
from html import escape
from html.parser import HTMLParser
from urllib.parse import urlsplit

TAGS = {"b": "bold", "strong": "bold", "i": "italic", "em": "italic", "u": "underline",
        "ins": "underline", "s": "strikethrough", "strike": "strikethrough", "del": "strikethrough",
        "code": "code", "pre": "pre", "a": "text_link", "tg-spoiler": "spoiler", "blockquote": "blockquote"}
MARKS = {"*": "bold", "_": "italic", "__": "underline", "~": "strikethrough", "||": "spoiler"}
LINK = re.compile(r"(?i)\b(?:https?://|www\.)[^\s<>\x22]+|\b[\w-]+(?:\.[\w-]+)*\.(?:com|org|net|es|test|example|me)\b(?:/[^\s<>\x22]*)?")
COMMAND = re.compile(r"^/[a-zA-Z0-9_]{1,32}(?:@[a-zA-Z0-9_]+)?(?=\s|$)")


def address(url):
    if not re.match(r"(?i)^https?://", url):
        if ":" in url or "." not in url:
            raise ValueError
        url = "https://" + url
    if not urlsplit(url).hostname or any(c.isspace() or ord(c) < 32 for c in url):
        raise ValueError
    return url


class RichText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.text = ""
        self.spans = []
        self.stack = []

    def handle_data(self, data):
        self.text += data

    def begin(self, tag, kind, **properties):
        if len(self.stack) >= 16:
            raise ValueError
        self.stack.append((tag, len(self.text), dict(type=kind, **properties)))

    def handle_starttag(self, tag, attrs):
        if tag == "span" and dict(attrs).get("class") == "tg-spoiler":
            self.begin(tag, "spoiler")
        elif tag == "a":
            self.begin(tag, "text_link", url=address(dict(attrs).get("href") or ""))
        elif tag in TAGS:
            self.begin(tag, TAGS[tag])
        else:
            raise ValueError

    def handle_endtag(self, tag):
        if not self.stack or self.stack[-1][0] != tag:
            raise ValueError
        _, start, entity = self.stack.pop()
        if start < len(self.text):
            self.spans.append((start, len(self.text), entity))

    def markdown(self, source, modern):
        i = 0
        while i < len(source):
            ch = source[i]
            if ch == "\\" and i + 1 < len(source):
                self.text += source[i + 1]
                i += 2
                continue
            if ch == "`":
                mark = "```" if source.startswith("```", i) else "`"
                end = source.find(mark, i + len(mark))
                if end < 0:
                    raise ValueError
                self.begin(mark, "pre" if len(mark) == 3 else "code")
                self.text += source[i + len(mark):end]
                self.handle_endtag(mark)
                i = end + len(mark)
                continue
            if ch == "[":
                self.begin(ch, "text_link")
            elif ch == "]" and source.startswith("](", i):
                end = source.find(")", i + 2)
                if end < 0 or not self.stack:
                    raise ValueError
                self.stack[-1][2]["url"] = address(source[i + 2:end])
                self.handle_endtag("[")
                i = end
            elif ch in "*_" or (modern and (ch == "~" or source.startswith("||", i))):
                mark = source[i:i+2] if modern and source[i:i+2] in ("__", "||") else ch
                if self.stack and self.stack[-1][0] == mark:
                    self.handle_endtag(mark)
                else:
                    self.begin(mark, MARKS[mark])
                i += len(mark) - 1
            elif modern and ch in "]()#>+-=|{}.!":
                raise ValueError
            else:
                self.text += ch
            i += 1


def parse(source, mode=None):
    if not isinstance(source, str) or not isinstance(mode or "", str) or len(source) > 32768:
        raise ValueError
    parsed = RichText()
    mode = (mode or "").lower()
    if mode == "html":
        parsed.feed(source)
        parsed.close()
    elif mode in ("markdown", "markdownv2"):
        parsed.markdown(source, mode == "markdownv2")
    elif not mode:
        parsed.text = source
    else:
        raise ValueError
    if parsed.stack:
        raise ValueError
    text, spans = parsed.text, parsed.spans
    if len(text) > 4096:
        return text, []
    if command := COMMAND.match(text):
        spans.append((0, command.end(), dict(type="bot_command")))
    for match in LINK.finditer(text):
        start = match.start()
        end = start + len(match[0].rstrip(".,!?:;)]}"))
        if any(a < end and b > start for a, b, _ in spans):
            continue
        try:
            address(text[start:end])
        except ValueError:
            continue
        spans.append((start, end, dict(type="url")))
    # The Bot API counts entity positions in UTF-16 code units, even for an emoji.
    positions = [0]
    for ch in text:
        positions.append(positions[-1] + (2 if ord(ch) > 65535 else 1))
    return text, [dict(**e, offset=positions[a], length=positions[b] - positions[a])
                  for a, b, e in sorted(spans, key=lambda span: (span[0], -span[1]))]


def render(message):
    text = message["text"]
    data = text.encode("utf-16-le")
    opening, closing = {}, {}
    tags = {value: key for key, value in TAGS.items()}
    for entity in message.get("entities", []):
        kind, start = entity["type"], entity["offset"]
        end = start + entity["length"]
        if kind in ("url", "text_link"):
            url = entity.get("url") or data[start * 2:end * 2].decode("utf-16-le")
            before = f'<a href="{escape(address(url))}" target="_blank" rel="noopener noreferrer">'
            after = "</a>"
        elif kind == "spoiler":
            before, after = '<span class="spoiler" tabindex="0">', "</span>"
        elif kind in tags:
            before, after = f"<{tags[kind]}>", f"</{tags[kind]}>"
        else:
            continue
        opening[start] = opening.get(start, "") + before
        closing[end] = after + closing.get(end, "")
    out = []
    pos = 0
    for ch in text:
        out.append(closing.get(pos, "") + opening.get(pos, "") + escape(ch))
        pos += 2 if ord(ch) > 65535 else 1
    return "".join(out) + closing.get(pos, "")
