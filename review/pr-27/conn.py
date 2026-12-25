import asyncio, json, os, sys
sys.path.insert(0, os.environ['MCP'])
import httpx
from plane_mcp.oiksys_permissions import PermissionClient
async def main():
    async with httpx.AsyncClient(base_url=os.environ['BASE'], headers={'authorization': 'Bearer ' + os.environ['TOKEN']}) as http:
        p = PermissionClient(http); loop = asyncio.get_running_loop()
        while line := await loop.run_in_executor(None, sys.stdin.readline):
            op, *a = json.loads(line)
            if op == 'forget': p._cache.clear(); out = None
            elif op == 'snapshot':
                s = await p.snapshot(*a); out = s and {k: {x: (v if v == '*' else sorted(v)) for x, v in d.items()} for k, d in s.scopes.items()}
            else: out = await getattr(p, op)(*a)
            print(json.dumps(out), flush=True)
asyncio.run(main())
