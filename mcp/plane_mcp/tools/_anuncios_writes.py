"""analysis* writes served by Anuncios with an acting person.

Each tool asks Anuncios for what it asked Analysis, with the person who passed the connector's guard as the acting
person. Anuncios checks their `anuncios · editar` again and records the write with the `mcp` principal. Here stays the
usual: the connection's `analysis · write` consent and the action in the agent's record of changes. As in Analysis,
these writes have no automatic undo. Each one is behind its switch in `ANUNCIOS_TOOLS`, off: while Analysis is the
reference, the connector writes there (a single writer for each effect).
"""
from plane_mcp import actions, anuncios
from plane_mcp.tools._common import uuid
from plane_mcp.tools._m3 import compact
from plane_mcp.tools._anuncios_reads import client_path, comment_row, envelope, verdict_settings_wire


async def write(bridge, method, path, *, tool, body=None, translate=None, detail=False):
    """The action is `pending` before calling; a rejection by Anuncios (4xx) leaves it `failed` and an uncertain answer
    (network or 5xx), `pending`, so that nobody takes it as applied or as not applied."""
    call = bridge.check("analysis", "write")
    action_id = actions.begin(call, tool=tool, area="analysis", summary=actions.summary(tool, path, body))
    try:
        value = await anuncios.send(bridge, method, path, body)
    except anuncios.AnunciosError as exc:
        if exc.refused:
            actions.finish(action_id, status="failed", clear_undo=True)
        raise
    result = translate(value) if translate else value
    entity_id = result.get("id") if isinstance(result, dict) else None
    actions.finish(action_id, entity_id=entity_id if isinstance(entity_id, str) else None)
    return {"result": compact(result, detail), "action_id": action_id, "undoable": False}


def _thread(project_id, ad_id):
    return client_path(project_id, *(("ads", uuid(ad_id)) if ad_id else ()), "comments")


async def create_comment(bridge, project_id, ad_id, body):
    return await write(bridge, "POST", _thread(project_id, ad_id), tool="create_analysis_comment", body=body,
                       translate=comment_row, detail=True)


async def update_comment(bridge, project_id, ad_id, comment_id, text):
    return await write(bridge, "PUT", _thread(project_id, ad_id) + "/" + uuid(comment_id),
                       tool="update_analysis_comment", body={"body": text}, translate=comment_row, detail=True)


async def delete_comment(bridge, project_id, ad_id, comment_id):
    """Anuncios answers 204: the comment is deleted for the person and stays in its history."""
    result = await write(bridge, "DELETE", _thread(project_id, ad_id) + "/" + uuid(comment_id),
                         tool="delete_analysis_comment", translate=lambda _: {"id": uuid(comment_id), "deleted": True})
    return result


async def dismiss_proposal(bridge, project_id, proposal_id, body):
    """`oiksys-ads.propuestas.v1`: the discarded proposal, with the person and the reason. It never touches Meta."""
    return await write(bridge, "POST", client_path(project_id, "proposals", uuid(proposal_id), "dismiss"),
                       tool="dismiss_analysis_proposal", body=body,
                       translate=lambda value: {**(value.get("proposal") or {}), **envelope(value, project_id)})


# The shadow plan of a proposal. Anuncios calculates what would change in Meta and keeps it; it never writes to Meta or
# leaves anything for the gateway, and there is no confirmation token: nothing to confirm.
SHADOW_NOTICE = ("Shadow plan only: Anuncios computed what would change in Meta and wrote nothing to Meta. Nothing was "
                 "applied and there is nothing to confirm; never tell anyone this change was applied.")


def shadow_plan(value, project_id):
    plan = value.get("plan") if isinstance(value, dict) else None
    if not isinstance(plan, dict) or not isinstance(plan.get("id"), str):
        raise anuncios.AnunciosError(502, "Anuncios returned an unexpected plan. Nothing was written to Meta.")
    return {"id": plan["id"], "preview_id": plan["id"], "state": "shadow", "applied": False, "meta_written": False,
            "notice": SHADOW_NOTICE, "plan_state": plan.get("state"), "error_code": plan.get("error_code"),
            "proposal_id": plan.get("proposal_id"), "diff": plan.get("diff"), "safety": plan.get("safety"),
            "plan": plan, "schema_version": value.get("schema_version"), "project_id": uuid(project_id)}


async def apply_proposal(bridge, project_id, proposal_id):
    """Calculate the shadow plan (`POST …/proposals/{id}/plan`, `origin: mcp`). It stays in the agent's record as a
    write in Anuncios, without undo, the same as on the web."""
    return await write(bridge, "POST", client_path(project_id, "proposals", uuid(proposal_id), "plan"),
                       tool="apply_analysis_proposal", body={},
                       translate=lambda value: shadow_plan(value, project_id), detail=True)


async def shadow_plan_by_id(bridge, project_id, preview_id):
    """Read a plan by its id through the write channel (it needs `anuncios · editar`). It is not a write: it leaves no
    action."""
    value = await anuncios.send(bridge, "GET", client_path(project_id, "write-plans", uuid(preview_id)))
    return compact(shadow_plan(value, project_id), True)


async def verdict_settings(bridge, project_id, previous, changes):
    fields = ("cpl_target", "cpl_target_vn", "cpl_target_vo", "cpl_target_posventa",
              "burning_multiplier", "warn_multiplier")
    values = {**{key: (previous or {}).get(key) for key in fields}, **changes}
    result = await write(bridge, "PUT", client_path(project_id, "verdict-settings"),
                         tool="update_analysis_verdict_settings", body={"values": values},
                         translate=lambda value: verdict_settings_wire(value, project_id))
    result["previous"] = {"scope": "project", "values": previous}
    result["undo_reason"] = "M1 undo supports native PATCH/DELETE; this app requires PUT or revision-checked POST."
    return result
