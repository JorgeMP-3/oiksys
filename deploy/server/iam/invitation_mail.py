"""Both parts of a first invitation. The mail reader supplies the colours and loads nothing."""
from email.headerregistry import Address
from email.message import EmailMessage
from html import escape
from zoneinfo import ZoneInfo


def line(value):
    return " ".join("".join(c if c.isprintable() else " " for c in value).split())


def invitation(text, *, sender, address, recipient, company, who, expires, zone, url):
    name = line(recipient).split(" ")[0] if recipient and recipient != text["owner"] else ""
    who = line(who or "")
    company = line(company)
    message = EmailMessage()
    message["From"] = Address(display_name=text["sender"].format(who=who, company=company),
                              addr_spec=sender) if who else sender
    message["To"] = address
    message["Subject"] = text["subject" if name else "subjectWithoutName"].format(name=name, company=company)
    hello = text["hello" if name else "helloWithoutName"].format(name=name)
    reason = text["invited" if who else "ready"].format(who=who)
    about = text["about"].format(company=company)
    end = expires.astimezone(ZoneInfo(zone))
    until = text["until"].format(weekday=text["days"][end.weekday()], day=end.day,
                                 month=text["months"][end.month - 1], hour=end.strftime("%H:%M"))
    ask = text["ask" if who else "askWithoutName"].format(who=who.split(" ")[0])
    signature = [text["signature"].format(company=company)]
    if who:
        signature.append(text["because"].format(who=who))
    message.set_content("\n\n".join([hello, reason + " " + about, text["openOn"], text["button"], url,
                                    until, ask, "\n".join(signature)]) + "\n")
    cell = 'style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:24px;padding:0 0 18px;overflow-wrap:anywhere"'
    message.add_alternative(f"""<!doctype html>
<html lang="es"><body style="margin:0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px">
<tr><td {cell}>{escape(hello)}</td></tr>
<tr><td {cell}><b>{escape(reason)}</b> {escape(about)}</td></tr>
<tr><td {cell}>{escape(text["openOn"])}</td></tr>
<tr><td style="padding:4px 0 24px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td bgcolor="#0047ff"><a href="{escape(url)}" style="display:inline-block;padding:14px 26px;background:#0047ff;font-family:Arial,Helvetica,sans-serif;font-size:17px;line-height:22px;font-weight:bold;color:#ffffff;text-decoration:none">{escape(text["button"])}</a></td>
</tr></table></td></tr>
<tr><td {cell}>{escape(until)}</td></tr>
<tr><td {cell}>{escape(ask)}</td></tr>
<tr><td style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:21px;padding:14px 0 0;overflow-wrap:anywhere">{"<br>".join(map(escape, signature))}</td></tr>
</table></body></html>""", subtype="html")
    return message
