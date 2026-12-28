"""Web processes for Authentik that one browser going away cannot stop.

Django cancels a request when its browser leaves. asgiref 3.11 then waits for the thread of that request
on the main thread of the process, which answers nobody meanwhile. Here a request that has begun is
finished. As those would pile up until the database has no connections left, only some run at once: the
rest wait their turn, and one whose browser left while it waited ends there.

The proxy cannot do it: Caddy 2.11 cancels too, with `flush_interval -1` as well. asgiref 3.12 says it
corrects that wait. When Authentik brings it, see whether test/cancel.py passes without this file.
"""
import asyncio

from lifecycle.worker import DjangoUvicornWorker

# In each process. More do not go faster, and the 100 connections of the database are for everybody.
AT_ONCE = 4


def patient(application):
    slots = asyncio.Semaphore(AT_ONCE)

    async def answer(scope, receive, send):
        if scope["type"] != "http":
            return await application(scope, receive, send)
        whole = False

        async def listen():
            nonlocal whole
            if whole:
                # Only news of the browser can follow. Django stops listening when it has the answer.
                await asyncio.Event().wait()
            message = await receive()
            whole = message["type"] == "http.request" and not message.get("more_body")
            return message

        async with slots:
            await application(scope, listen, send)

    return answer


class Worker(DjangoUvicornWorker):
    def load_wsgi(self):
        super().load_wsgi()
        self.wsgi = patient(self.wsgi)
