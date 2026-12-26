from common import rows, control, allowed, read_state

def person(row, target, done=False):
    if not allowed(row, target) or (done and not allowed(row, target, "editar")):
        return None
    if done:
        return row["http"].patch(target["url"], json={"state": target["done"]}).raise_for_status().json()
    return row["http"].get(target["url"]).raise_for_status().json()

a, b = rows
for row, other in [(a, b), (b, a)]:
    me = row["http"].get("/api/v1/users/me/")
    print("Plane user", me.status_code)
    assert me.json()["id"] == row["user"]
    own = row["http"].get(row["path"])
    foreign = row["http"].get(other["url"])
    print("Plane own list and other detail", own.status_code, foreign.status_code)
    assert [r["name"] for r in own.json()["results"]] == [row["name"]]
    assert foreign.status_code in (403, 404) and other["name"] not in foreign.text
    assert person(row, row)["name"] == row["name"] and person(row, other) is None
    assert person(row, other, True) is None
assert person(b, b, True) is None and read_state(b) == b["todo"]
assert person(a, a, True) and read_state(a) == a["done"]
print("People via live checks: own and cross reads, editor and reader writes OK")
control("withdraw")
assert person(a, a) is None and person(a, a, True) is None
assert person(b, b)["name"] == b["name"]
assert read_state(a) == a["done"]
print("Next checked read/write denied. Other reader and direct Plane still work.")
control("restore")
a["http"].patch(a["url"], json={"state": a["todo"]}).raise_for_status()
assert read_state(a) == a["todo"]
