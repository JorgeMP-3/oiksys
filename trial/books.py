"""Independent BookStack role and freshness checks inside an isolated disposable guest."""
import json
import secrets
import subprocess as sp
import time
import urllib.error
import urllib.request

containers = []
run = ["docker", "run", "--rm", "-i", "--network", "booktrial", "--log-driver", "none", "--entrypoint", "sh"]
password = secrets.token_hex(24)

def start(name, args, command):
    proc = sp.Popen([*run, "--name", name, *args, "-c", command], stdin=sp.PIPE,
                    stdout=sp.DEVNULL, stderr=sp.DEVNULL)
    containers.append((name, proc))
    proc.stdin.write((password + "\n").encode())
    proc.stdin.close()

def docker(*args):
    return sp.check_output(["docker", *args], text=True, stderr=sp.DEVNULL).strip()

def wait(check):
    for _ in range(90):
        try:
            if check():
                return
        except (sp.CalledProcessError, OSError):
            pass
        time.sleep(1)
    raise RuntimeError("local service unavailable")

def token(user=None):
    find = (str(int(user)) if user else
            "BookStack\\Users\\Models\\User::whereHas('roles',fn($q)=>$q->where('system_name','admin'))->firstOrFail()->id")
    code = ("$user=" + find + ";$t=new BookStack\\Api\\ApiToken();$t->user_id=$user;"
            "$t->name='Trial';$t->token_id=Str::random(32);$s=Str::random(32);"
            "$t->secret=Hash::make($s);$t->expires_at=now()->addDay();$t->save();"
            "echo $t->token_id.':'.$s;")
    result = docker("exec", "-w", "/app/www", "books", "with-contenv", "php", "artisan", "tinker", "--execute", code)
    assert len(result) == 65 and result[32] == ":"
    return result

def call(credential, path, body=None, method=None, status=200):
    req = urllib.request.Request(base + "/api/" + path,
            data=json.dumps(body).encode() if body is not None else None, method=method,
            headers={"Authorization": "Token " + credential, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=15) as result:
            assert result.status == status
            return json.loads(result.read() or "{}")
    except urllib.error.HTTPError as error:
        assert error.code == status, (path, error.code, status)
        return {}

def limit(book, role_ids):
    actions = dict(create=False, update=False, delete=False)
    permissions = dict(role_permissions=[dict(role_id=r, view=True, **actions) for r in role_ids],
                       fallback_permissions=dict(inheriting=False, view=False, **actions))
    call(admin, f"content-permissions/book/{book}", permissions, method="PUT")

def create(kind, **body):
    return call(admin, kind, body, status=200)["id"]

def search(credential):
    return {entry["id"] for entry in call(credential, "search?query=invoice")["data"] if entry["type"] == "page"}

docker("network", "create", "--internal", "booktrial")
try:
    start("bookdb", ["--tmpfs", "/var/lib/mysql", "-e", "MARIADB_DATABASE=books", "-e", "MARIADB_USER=books",
                       "-e", "MARIADB_RANDOM_ROOT_PASSWORD=1", "mariadb:11.4.13"],
          "read -r MARIADB_PASSWORD; export MARIADB_PASSWORD; exec docker-entrypoint.sh mariadbd")
    wait(lambda: docker("exec", "bookdb", "healthcheck.sh", "--connect", "--innodb_initialized") == "")
    start("books", ["--tmpfs", "/config:exec", "--tmpfs", "/run:exec", "-e", "APP_URL=http://books",
                    "-e", "DB_HOST=bookdb", "-e", "DB_PORT=3306", "-e", "DB_USERNAME=books",
                    "-e", "DB_DATABASE=books", "linuxserver/bookstack:v26.09.3-ls302"],
          "read -r DB_PASSWORD; export DB_PASSWORD; export APP_KEY=base64:$(openssl rand -base64 32); exec /init")
    wait(lambda: docker("inspect", "-f", "{{.State.Running}}", "books") == "true")
    base = "http://" + docker("inspect", "-f", "{{.NetworkSettings.Networks.booktrial.IPAddress}}", "books")
    wait(lambda: urllib.request.urlopen(base + "/login", timeout=2).status == 200)
    print("BookStack", docker("exec", "books", "cat", "/app/www/version"))
    admin = token()
    permissions = ["access-api", "book-view-all", "page-view-all", "chapter-view-all", "bookshelf-view-all"]
    people = []
    roles = []
    pages = []
    for i in [0, 1]:
        role = create("roles", display_name=f"Group {i}", permissions=permissions)
        roles.append(role)
        uid = create("users", name=f"Reader {i}", email=f"reader{i}@lab.invalid",
                     password=secrets.token_urlsafe(24), roles=[role])
        people.append(token(uid))
        book = create("books", name=f"Client {i}")
        limit(book, [role])
        page = create("pages", book_id=book, name=f"Invoice terms {i}", html="<p>Invoice due in 30 days</p>",
                      tags=[dict(name="confirmed", value="2026-12-26")])
        pages.append(page)
    for i in [0, 1]:
        assert search(people[i]) == {pages[i]}
        call(people[i], f"pages/{pages[1-i]}", status=404)
        call(people[i], f"pages/{pages[i]}", {"html": "<p>Change</p>"}, method="PUT", status=403)
    print("Separate searches, other page 404 and own write 403, both readers")
    page = f"pages/{pages[0]}"
    before = call(people[0], page)
    time.sleep(1)
    call(admin, page, {"html": "<p>Invoice due in 90 days</p>"}, method="PUT")
    after = call(people[0], page)
    assert "90 days" in after["html"] and after["updated_at"] != before["updated_at"]
    assert before["tags"] and after["tags"] == before["tags"]
    print("Confirmation tags after changing 30 to 90 days", after["tags"] == before["tags"], "revision",
          before.get("revision_count"), after.get("revision_count"))
    book = create("books", name="New client")
    page_id = create("pages", book_id=book, name="Invoice terms new", html="<p>Invoice due in 60 days</p>")
    strict = create("roles", display_name="Explicit books", permissions=["access-api"])
    third = token(create("users", name="Reader 3", email="reader3@lab.invalid",
                         password=secrets.token_urlsafe(24), roles=[strict]))
    assert not search(third)
    assert all(page_id in search(person) for person in people)
    print("With default read-all roles, new book visible to both until restricted")
    limit(book, [roles[0], strict])
    assert search(third) == {page_id}
    call(third, f"pages/{page_id}")
    print("API-only role: empty until granted, then just the allowed book")
    assert page_id in search(people[0]) and page_id not in search(people[1])
    limit(book, [])
    assert page_id not in search(people[0])
    assert not search(third)
    call(people[0], f"pages/{page_id}", status=404)
    print("After revocation search empty for new book and page 404")
finally:
    for name, proc in containers[::-1]:
        sp.run(["docker", "stop", "-t", "2", name], stdout=sp.DEVNULL, stderr=sp.DEVNULL)
        proc.wait(timeout=10)
    sp.run(["docker", "network", "rm", "booktrial"], stdout=sp.DEVNULL)
