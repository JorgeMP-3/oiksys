"""Do the permissions of OikSys reach BookStack? A throwaway copier between the two, with invented data.
The portal is second-day.mjs, open on PORT 4500 in the container `day`. Runs in the disposable guest."""
import json, secrets, subprocess as sp, time, urllib.error, urllib.request

def docker(*a, **k): return sp.check_output(["docker", *a], text=True, stderr=sp.DEVNULL, **k).strip()
def http(url, body=None, method=None, headers={}, ok=(200, 201, 204)):
    r = urllib.request.Request(url, data=None if body is None else json.dumps(body).encode(), method=method, headers={"content-type": "application/json", "accept": "application/json", **headers})
    try:
        with urllib.request.urlopen(r, timeout=20) as a: return a.status, json.loads(a.read() or "null"), a.headers
    except urllib.error.HTTPError as e: return e.code, None, e.headers

# ---- OikSys, as each person
PORTAL = "http://" + docker("inspect", "-f", "{{.NetworkSettings.Networks.bridge.IPAddress}}", "day") + ":4500"
class Stay(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a): return None
def person(who):
    try: a = urllib.request.build_opener(Stay).open(PORTAL + "/__entrar?quien=" + who, timeout=20)
    except urllib.error.HTTPError as e: a = e
    cookie = {"cookie": a.headers["set-cookie"].split(";")[0]}
    csrf = http(PORTAL + "/auth/session", headers=cookie)[1]["csrf_token"]
    return lambda path, body=None, method=None: http(PORTAL + path, body, method, {**cookie, "x-csrf-token": csrf})
luis, marta = person("luis"), person("marta")
MARTA = "00000000-0000-4000-8000-0000000000a2"
def sees(who): return {c["id"]: c["name"] for c in who("/api/bff/v1/my-clients")[1]["clients"]}
def grant(clients, role=None):
    v = luis("/api/admin/permisos")[1]["version"]
    who = {"kind": "rol", "role": role} if role else {"kind": "persona", "user_id": MARTA}
    s = luis("/api/admin/permisos", {"version": v, "changes": [{**who, "app": "clientes", "action": "leer", "clients": clients}]}, "PUT")[0]
    assert s == 200, s

# ---- BookStack, as it comes
password = secrets.token_hex(24)
docker("network", "create", "--internal", "books")
docker("run", "-d", "--name", "bdb", "--network", "books", "--tmpfs", "/var/lib/mysql", "-e", "MARIADB_DATABASE=books", "-e", "MARIADB_USER=books", "-e", "MARIADB_RANDOM_ROOT_PASSWORD=1", "-e", "MARIADB_PASSWORD=" + password, "mariadb:11.4.13")
def wait(f):
    for _ in range(120):
        try:
            if f(): return
        except Exception: pass
        time.sleep(.5)
    raise SystemExit("not up")
wait(lambda: docker("exec", "bdb", "healthcheck.sh", "--connect", "--innodb_initialized") == "")
docker("run", "-d", "--name", "books", "--network", "books", "--tmpfs", "/config:exec", "--tmpfs", "/run:exec", "-e", "APP_URL=http://books", "-e", "APP_KEY=base64:" + "QUFB" * 10 + "QUE=", "-e", "DB_HOST=bdb", "-e", "DB_PORT=3306", "-e", "DB_USERNAME=books", "-e", "DB_PASSWORD=" + password, "-e", "DB_DATABASE=books", "-e", "API_REQUESTS_PER_MIN=100000", "linuxserver/bookstack:v26.09.3-ls302")
BOOKS = "http://" + docker("inspect", "-f", "{{.NetworkSettings.Networks.books.IPAddress}}", "books")
wait(lambda: urllib.request.urlopen(BOOKS + "/login", timeout=2).status == 200)
def token(user=None):
    find = str(int(user)) if user else "BookStack\\Users\\Models\\User::whereHas('roles',fn($q)=>$q->where('system_name','admin'))->firstOrFail()->id"
    return docker("exec", "-w", "/app/www", "books", "with-contenv", "php", "artisan", "tinker", "--execute", "$u=" + find + ";$t=new BookStack\\Api\\ApiToken();$t->user_id=$u;$t->name='t';$t->token_id=Str::random(32);$s=Str::random(32);$t->secret=Hash::make($s);$t->expires_at=now()->addDay();$t->save();echo $t->token_id.':'.$s;")
calls = 0
def api(key, path, body=None, method=None):
    global calls; calls += 1
    s, j, _ = http(BOOKS + "/api/" + path, body, method, {"authorization": "Token " + key}); return s, j
admin = token()
new = lambda kind, **b: (lambda r: r[1]["id"] if r[0] == 200 else (_ for _ in ()).throw(SystemExit(f"{kind} {r}")))(api(admin, kind, b))
house = new("roles", display_name="Casa", permissions=["access-api"])
user = new("users", name="Marta Olmedo", email="marta@lab.invalid", password=secrets.token_urlsafe(24), roles=[house]); key = token(user)

# ---- The copier: one book and one role for each client of OikSys. What OikSys does not say is not seen.
book, role = {}, {}
def copy():
    t, n = time.time(), calls
    for c in luis("/api/admin/client-registry")[1]["clients"]:
        if c["id"] in book: continue
        role[c["id"]] = new("roles", display_name=c["id"], permissions=["access-api"]); book[c["id"]] = new("books", name=c["name"])
        api(admin, f"content-permissions/book/{book[c['id']]}", {"role_permissions": [{"role_id": role[c["id"]], "view": True, "create": False, "update": False, "delete": False}], "fallback_permissions": {"inheriting": False, "view": False, "create": False, "update": False, "delete": False}}, "PUT")
        new("pages", book_id=book[c["id"]], name="Condiciones de pago", html=f"<p>{c['name']} paga a 30 días.</p>")
    want = [house, *(role[i] for i in sees(marta) if i in role)]
    api(admin, f"users/{user}", {"roles": want}, "PUT")
    return f"{time.time() - t:.1f} s, {calls - n} requests"
def finds():
    s, r = api(key, "search?query=pago&count=100"); return sorted(p["book_id"] for p in r["data"] if p["type"] == "page")
def reads(c): return api(key, f"books/{book[c]}")[0]

grant([], role="member"); ids = [c["id"] for c in luis("/api/admin/client-registry")[1]["clients"]]; a, b, other = ids[1], ids[2], ids[3]
grant([a, b]); print("clients in OikSys:", len(ids), "· Marta may see:", len(sees(marta)))
print("first copy of everything:", copy())
print("Marta searches «pago»: finds hers and only hers:", finds() == sorted([book[a], book[b]]), "· opens hers:", reads(a), "· opens another:", reads(other))
grant([a]); print("Luis takes one away in OikSys. Before the copier runs she still opens it:", reads(b), "· OikSys itself says", len(sees(marta)))
print("the copier runs:", copy()); print("after: opens it:", reads(b), "· still in her search:", book[b] in finds())
s, c = luis("/api/admin/client-registry", {"name": "Cliente nuevo"})[:2]; print("a new client:", s, "· copier:", copy(), "· Marta opens it:", reads(c["id"]))
sp.run(["docker", "pause", "day"], stdout=sp.DEVNULL)
try:
    urllib.request.urlopen(PORTAL + "/", timeout=2); print("portal still answers")
except Exception: print("OikSys stops answering. Marta still opens hers in BookStack:", reads(a))
sp.run(["docker", "unpause", "day"], stdout=sp.DEVNULL)
print("memory:", docker("stats", "--no-stream", "--format", "{{.Name}} {{.MemUsage}}", "books", "bdb").replace("\n", " · "))
