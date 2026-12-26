"""Does the stock list implement 'my tasks' or only return project tasks?"""
from common import rows, allowed

a, b = rows
assert allowed(a, a) and allowed(a, a, "editar") and not allowed(b, a)
api = a["http"]
api.patch(a["url"], json={"assignees": [a["user"]]}).raise_for_status()
extra = api.post(a["path"], json={"name": "Unassigned board", "state": a["todo"]}).raise_for_status().json()
assert extra["id"] != a["item"]
try:
    page = api.get(a["path"], params={"assignees": a["user"]}).raise_for_status().json()
    print("Assignee parameter returns", len(page["results"]), "items")
    assert {item["id"] for item in page["results"]} == {extra["id"], a["item"]}
    assert [item["id"] for item in page["results"] if a["user"] in item["assignees"]] == [a["item"]]
    for key, value in [("pql", 'stateGroup = "unstarted"'), ("filters", "{}")]:
        result = api.get(a["path"], params={key: value})
        print(key, result.status_code)
        assert result.status_code == 400
    page1 = api.get(a["path"], params={"per_page": 1}).raise_for_status().json()
    page2 = api.get(a["path"], params={"per_page": 1, "cursor": page1["next_cursor"]}).raise_for_status().json()
    assert len(page1["results"]) == len(page2["results"]) == 1
    assert {page1["results"][0]["id"], page2["results"][0]["id"]} == {a["item"], extra["id"]}
    print("Two pages, one item per page and one matching assignee across both")
finally:
    api.delete(a["path"] + extra["id"] + "/").raise_for_status()
    api.patch(a["url"], json={"assignees": []}).raise_for_status()
