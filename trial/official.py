"""Stock stdio server with its own dependencies. Never log the arguments or credentials."""
import asyncio
import os
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from common import rows, allowed, control, read_state

async def trial(row, other):
    params = StdioServerParameters(command="/official/bin/plane-mcp-server", args=["stdio"], env={
        "PYTHONPATH": "/official", "PLANE_API_KEY": row["key"], "PLANE_WORKSPACE_SLUG": "workbench",
        "PLANE_BASE_URL": "http://api:8000", "PYTHONDONTWRITEBYTECODE": "1"})
    with open(os.devnull, "w") as quiet:
        async with stdio_client(params, errlog=quiet) as pipes, ClientSession(*pipes) as session:
            await session.initialize()
            print("Official tools listed", len((await session.list_tools()).tools))

            async def tool(target, action="retrieve", state=None):
                args = dict(action=action, project_id=target["project"])
                if action != "list":
                    args["workitem_id"] = target["item"]
                if state:
                    args["state"] = target[state]
                reply = await session.call_tool("workitem", args)
                body = reply.model_dump_json()
                found = target["name"] in body
                print("Official", action, "isError", reply.isError, "title present", found)
                return found

            async def gated(target, state=None):
                if not all(allowed(row, target, action, app)
                           for action in (["leer", "editar"] if state else ["leer"]) for app in ("mcp", "plane")):
                    print("Fresh checks denied")
                    return False
                return await tool(target, "update" if state else "retrieve", state)

            assert await gated(row)
            assert not await gated(other)
            assert not await tool(other)
            assert await tool(row, "list")
            if row is rows[0]:
                assert await gated(row, "done") and read_state(row) == row["done"]
                control("withdraw")
                assert not await gated(row) and not await gated(row, "todo")
                assert await tool(row)
                print("Direct official tool still reads after portal withdrawal")
                control("restore")
            else:
                assert not await gated(row, "done") and read_state(row) == row["todo"]
                assert await tool(row, "update", "done") and read_state(row) == row["done"]
                print("Without a guard the official tool can write for the portal reader")
            row["http"].patch(row["url"], json={"state": row["todo"]}).raise_for_status()

for i in [0, 1]:
    asyncio.run(trial(rows[i], rows[1-i]))
