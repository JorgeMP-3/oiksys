import sys
import time
import json
import httpx

config = json.load(sys.stdin)
rows = config["rows"]
bff = httpx.Client(base_url="http://portal:8000", headers={"Authorization": "Bearer " + config["service"]})
for attempt in range(60):
    try:
        info = bff.get("/fixture").raise_for_status().json()
        break
    except httpx.ConnectError:
        time.sleep(0.25)
else:
    raise RuntimeError("portal unavailable")

for i, row in enumerate(rows):
    row["person"] = info["people"][i]
    row["client"] = info["clients"][i]
    row["path"] = "/api/v1/workspaces/workbench/projects/" + row["project"] + "/work-items/"
    row["url"] = row["path"] + row["item"] + "/"
    row["http"] = httpx.Client(base_url="http://api:8000", headers={"X-Api-Key": row["key"]}, timeout=15)

def allowed(row, target, action="leer", app="plane"):
    params = dict(persona=row["person"], accion=action, app=app)
    if app == "plane":
        params["cliente"] = target["project"]
    return bff.get("/internal/permisos/v1/comprobar", params=params).raise_for_status().json()["permitido"] is True

def read_state(row):
    return row["http"].get(row["url"]).raise_for_status().json()["state"]

def control(action):
    bff.post("/" + action).raise_for_status()
