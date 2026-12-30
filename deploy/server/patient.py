"""Web processes for Authentik that one browser going away cannot stop.

Django cancels a request when its browser leaves. asgiref 3.11 then waits for the thread of that request
on the main thread of the process, which answers nobody meanwhile. Here a request that has begun is
finished. As those would pile up until the database has no connections left, only some run at once. A
request waits for its turn when it has arrived whole, so one that never does takes no place, and it ends
there if its browser leaves meanwhile.

An answer that somebody reads slowly does keep its place. The proxy gives nobody a large one, 12 KB at
most, and that counts on `show_matched_user` in iam/configure.py: without it Authentik repeats there the
address that was typed, of any length.

The proxy cannot do it: Caddy 2.11 cancels too, with `flush_interval -1` as well. Authentik 2026.8 stays
on asgiref 3.11.1, and 2026.11 brings 3.13.0, which should correct that wait. When OikSys goes to
Authentik 2026.11, try test/cancel.py without the wrapper. Before removing the worker too, try
test/cold-login.py: the first full garbage collection can also stop the process.
"""
import asyncio
import gc

from lifecycle.worker import DjangoUvicornWorker

# In each process. More do not go faster, and the 100 connections of the database are for everybody.
AT_ONCE = 4


def patient(application):
    slots = asyncio.Semaphore(AT_ONCE)

    async def answer(scope, receive, send):
        if scope["type"] != "http":
            return await application(scope, receive, send)
        running = False

        async def listen():
            nonlocal running
            if running:
                # Only news of the browser can follow. Django stops listening when it has the answer.
                await asyncio.Event().wait()
            message = await receive()
            if message["type"] != "http.request" or message.get("more_body"):
                return message
            # After the whole body, the next message can only say that the browser has gone.
            gone = asyncio.create_task(receive())
            try:
                await slots.acquire()
                running = True
                return gone.result() if gone.done() else message
            finally:
                gone.cancel()

        try:
            await application(scope, listen, send)
        finally:
            if running:
                slots.release()

    return answer


class Worker(DjangoUvicornWorker):
    def load_wsgi(self):
        super().load_wsgi()
        # Gunicorn preloads Authentik before forking. A full collection can page that whole heap
        # back in while holding the interpreter lock, long enough for Gunicorn to kill the worker.
        # Exclude it once, before the first request. Request objects are still collected normally.
        gc.freeze()
        self.wsgi = patient(self.wsgi)
