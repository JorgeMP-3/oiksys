"""Destructive test of a disposable phone service. Never print API URLs or raw exceptions."""
import asyncio
import logging
import re
import ssl
import subprocess
import sys
import time
from pathlib import Path

import httpx
from telegram import Bot
from telegram.request import HTTPXRequest

PAGE = "http://127.0.0.1:28500"
API = "https://telegram.tejado.test:18500/bot"
TLS = ssl.create_default_context(cafile="data/root.crt")
USER = 5100000001


def control(*args):
    subprocess.run(["./control", *args], check=True)


async def issue(client):
    response = await client.post(PAGE + "/admin", headers={"Origin": PAGE})
    token = re.search('id="key"[^>]+value="([^"]+)"', response.text)[1]
    assert token not in (await client.get(PAGE + "/admin")).text
    assert (await client.post(PAGE + "/admin", headers={"Origin": PAGE})).status_code == 400
    assert token.encode() not in Path("data/phone.db").read_bytes()
    return token


async def exercise(client):
    control("reset")
    control("revoke")
    token = await issue(client)

    async def action(op, text="", person="marta", extra=""):
        url = PAGE + "/?as=" + person + "&do=" + op + extra
        result = await client.post(url, data={"text": text}, headers={"Origin": PAGE})
        assert result.status_code == 303

    async def call(method="sendMessage", **args):
        reply = await client.post(API + token + "/" + method, json=args)
        body = reply.json()
        if not body["ok"]:
            assert body["error_code"] == reply.status_code
        return body

    async def send(text="Test", **args):
        return await call(chat_id=USER, text=text, **args)

    assert (await send())["error_code"] == 400
    assert (await client.get(PAGE + "/TejadoAvisosBot?start=from_phone")).status_code == 200
    assert (await call("getUpdates"))["result"] == []

    def transport():
        return HTTPXRequest(httpx_kwargs={"verify": TLS})

    async with Bot(token, base_url=API, request=transport(), get_updates_request=transport()) as bot:
        assert bot.username == "TejadoAvisosBot"
        waiting = asyncio.create_task(bot.get_updates(timeout=4))
        await asyncio.sleep(.2)
        assert not waiting.done()
        await action("start", extra="&start=from_phone")
        first, = await waiting
        assert first.message.text == "/start from_phone"
        assert first.message.chat.type == "private" and first.message.from_user.id == USER
        assert (await bot.get_updates())[0].update_id == first.update_id
        assert not await bot.get_updates(offset=first.update_id + 1)
        sent = await bot.send_message(first.message.chat.id, "El cartel está listo.")
        assert sent.chat.id == USER and sent.from_user.is_bot
        assert (await client.get(PAGE + "/?as=marta")).text.count(sent.text) == 1
        assert sent.text not in (await client.get(PAGE + "/?as=luis")).text
        print("python-telegram-bot received a private start and delivered one message to the matching phone.")

    await action("block")
    assert (await send())["error_code"] == 403
    await action("unblock")
    await action("add", extra="&group=1")
    await action("send", "/start from_group", person="luis", extra="&group=1")
    updates = (await call("getUpdates"))["result"]
    assert [u["my_chat_member"]["new_chat_member"]["status"] for u in updates[:2]] == ["kicked", "member"]
    assert updates[-1]["message"]["chat"]["type"] == "group"
    assert (await call("getUpdates", offset=-1))["result"] == updates[-1:]
    assert (await call("getUpdates", offset=updates[-1]["update_id"] + 1))["result"] == []
    old = asyncio.create_task(call("getUpdates", timeout=4))
    await asyncio.sleep(.2)
    assert (await call("getUpdates"))["result"] == []
    assert (await old)["error_code"] == 409
    future_id = updates[-1]["update_id"] + 2
    waiting = asyncio.create_task(call("getUpdates", offset=future_id, timeout=3))
    await asyncio.sleep(.2)
    await action("send", "Before offset")
    await action("send", "At offset")
    assert [item["update_id"] for item in (await waiting)["result"]] == [future_id]
    assert (await send(""))["error_code"] == 400
    assert (await send("x" * 4097))["error_code"] == 400
    assert (await send("<b>" + "x" * 4096 + "</b>", parse_mode="HTML"))["ok"]
    assert (await send("<script>bad</script>", parse_mode="HTML"))["error_code"] == 400
    assert (await send("*not closed", parse_mode="MarkdownV2"))["error_code"] == 400
    formatted = (await send("🍰 *Hola* [Abrir](https://portal.example/)", parse_mode="MarkdownV2"))["result"]
    assert formatted["text"] == "🍰 Hola Abrir" and formatted["entities"][0]["offset"] == 3
    assert formatted["entities"][1]["type"] == "text_link"
    await send("<b>plain text</b> https://portal.example/")
    view = (await client.get(PAGE + "/?as=marta")).text
    assert "&lt;b&gt;plain text&lt;/b&gt;" in view and view.count('href="https://portal.example/"') == 2

    control("rate", "27")
    error = await send()
    assert error["error_code"] == 429 and error["parameters"]["retry_after"] == 27
    control("fail")
    assert (await send())["error_code"] == 500
    control("echo")
    assert token in (await send())["description"]
    control("echo", "getMe")
    assert token in (await call("getMe"))["description"]
    control("rate", "5", "getUpdates")
    assert (await call("getUpdates"))["parameters"]["retry_after"] == 5
    control("slow", "1")
    began = time.monotonic()
    assert (await send())["ok"] and time.monotonic() - began >= 1
    control("drop")
    try:
        await send("Lost reply")
        raise AssertionError
    except httpx.RemoteProtocolError:
        pass
    assert (await client.get(PAGE + "/?as=marta")).text.count("Lost reply") == 1
    control("reset")
    assert (await call("getMe"))["ok"] and (await send())["error_code"] == 400
    waiting = asyncio.create_task(call("getUpdates", timeout=3))
    await asyncio.sleep(.2)
    control("revoke")
    assert (await waiting)["error_code"] == 401
    assert (await call("getMe"))["error_code"] == 401
    assert token != await issue(client)
    control("revoke")
    print("Queue, overlap, group, block, formatting, faults, reset and key rotation passed.")


async def main():
    async with httpx.AsyncClient(verify=TLS) as client:
        await exercise(client)


if __name__ == "__main__":
    if sys.argv[1:] != ["--reset-disposable-lab"]:
        sys.exit("This destroys conversations, revokes the key and resets a disposable copy.")
    logging.disable(logging.CRITICAL)
    try:
        asyncio.run(main())
    except Exception as error:
        import traceback
        lines = [str(f.lineno) for f in traceback.extract_tb(error.__traceback__) if f.filename == __file__]
        sys.exit(type(error).__name__ + " in check.py at " + ", ".join(lines))
