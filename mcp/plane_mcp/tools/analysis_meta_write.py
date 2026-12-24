"""Financial writes use Plane's durable preview/confirmation, never local HMACs."""
from asyncio import sleep, timeout
from typing import Annotated, Any, Literal

from mcp_types import ToolAnnotations
from pydantic import BaseModel, ConfigDict, Field

from plane_mcp import anuncios
from plane_mcp.tools import _anuncios_writes as to_anuncios
from plane_mcp.tools._common import Id, Slug, project, uuid
from plane_mcp.meta_write_c2_schema import C2Parameters, MODELS
from plane_mcp.meta_write_c3_schema import C3Parameters, MODELS as C3_MODELS, TARGET_KINDS as C3_TARGET_KINDS

PREVIEW = ToolAnnotations(readOnlyHint=False, destructiveHint=False, idempotentHint=True, openWorldHint=True)
CONFIRM = ToolAnnotations(readOnlyHint=False, destructiveHint=True, idempotentHint=True, openWorldHint=True)
REPORT = ToolAnnotations(readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False)
Confirmation = Annotated[str, Field(pattern=r"^mwc_[A-Za-z0-9_-]{43}$")]


class AdTarget(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["ad"]
    id: Id


class PauseParameters(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ContainerTarget(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["campaign", "adset"]
    id: Annotated[str, Field(pattern=r"^[0-9]{1,64}$")]


class AccountTarget(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["account"]
    id: Id


class DailyBudgetParameters(BaseModel):
    model_config = ConfigDict(extra="forbid")
    budget_type: Literal["daily"]
    amount: Annotated[int, Field(strict=True, gt=0, le=2**63 - 1)]


Action = Literal["pause_campaign", "enable_campaign", "pause_adset", "enable_adset", "pause_ad", "enable_ad",
                 "set_campaign_budget", "set_adset_budget", "create_campaign", "create_adset", "create_ad", "duplicate_adset",
                 "update_campaign", "update_adset", "update_ad", "update_ad_creative", "create_ad_image", "create_ad_video", "boost_post",
                 "set_page_welcome_message"]
Target = Annotated[AdTarget | ContainerTarget | AccountTarget, Field(discriminator="kind")]


def root(slug, project_id):
    return project(slug, project_id) + "analysis/meta/"


def register(server, bridge):
    @server.tool(structured_output=True, annotations=PREVIEW)
    async def apply_analysis_proposal(workspace_slug: Slug, project_id: Id, proposal_id: Id) -> dict[str, Any]:
        """With Anuncios on, this only computes a shadow plan and writes nothing to Meta: never tell anyone it was applied.\nWith Anuncios (its ANUNCIOS_TOOLS switch) the result has state "shadow", applied=false and no confirm_token; there is nothing to confirm. Otherwise: prepare, never confirm, one frozen Analysis proposal through Meta's existing preview. Requires Analysis write consent, current MCP-origin token, project grant and enabled account policy. Retries reuse the same preview on the same connection. Jev jev-actions.v1 requires Plane's separate opt-in and supports only P1 pause_ad and P2 set_adset_budget -20%; Jev P3 stays shadow-only. Legacy P2/P3 resolve their relative reduction/increase from Graph into an absolute daily amount, as does Jev P2, checked against all limits; unsupported budget ownership rejects the proposal. Returns preview_id and the complete diff/confirm_token when ready. Polls for at most ten seconds; if still queued use get_analysis_meta_write_preview. Show the full diff and ask the person before calling confirm_analysis_meta_write. Never create a new intent to retry an uncertain execution."""
        if anuncios.enabled("apply_analysis_proposal"):
            return await to_anuncios.apply_proposal(bridge, project_id, proposal_id)
        value = await bridge.api(project(workspace_slug, project_id) + "analysis/user/proposals/" + uuid(proposal_id) + "/apply/",
            area="analysis", access="write", method="POST", json={})
        try:
            async with timeout(10):
                for _ in range(5):
                    if value.get("state") not in {"queued", "claimed"} or "operation_id" in value:
                        break
                    await sleep(2)
                    value = await bridge.api(root(workspace_slug, project_id) + "write-previews/" + uuid(value["preview_id"]) + "/",
                        area="analysis", access="write")
        except TimeoutError:
            pass  # Keep the durable preview ID; only reads were interrupted.
        return value

    @server.tool(structured_output=True, annotations=PREVIEW)
    async def preview_analysis_meta_write(workspace_slug: Slug, project_id: Id, request_id: Id,
            account_id: Id, action: Action, target: Target, parameters: PauseParameters | DailyBudgetParameters | C2Parameters | C3Parameters) -> dict[str, Any]:
        """Propose a Meta change without applying it. The fake provider supports pause/enable, daily budgets, closed C2 creation/duplication/updates and C3 native image/video uploads, existing-post boosts and per-ad welcome messages. C3 resources are project FileAsset UUIDs; never provide URLs or bytes. Images are PNG/JPEG (1–8 files, 16 MiB each, 64 MiB total); video is one MP4 up to 16 MiB. Video processing is observed separately and never resends its upload. Boost creates a PAUSED ad; welcome clones a compatible static messaging creative and repoints only the chosen ad. C2 returns a finite plan of at most eight individually authorized writes; new delivery objects are PAUSED. Ads use Analysis UUIDs; campaign/adset IDs are decimal account-verified IDs; create_campaign targets account_id. Status parameters are {}; budgets require {budget_type:"daily",amount:<positive account money units>}. Lifetime and raw Graph fields are rejected. Requires a project grant and analysis/write consent. Poll and show the entire plan, diff, limits and activation consequences before approval. ACTIVE does not guarantee delivery. Reuse request_id on transport retry. Never recreate a partial or unknown operation; repeat_of identifies a deliberate new creation only after the previous intent is fully resolved."""
        if action in C3_MODELS:
            if target.kind != C3_TARGET_KINDS[action] or target.kind == "account" and target.id != account_id:
                raise ValueError("invalid Meta action parameters")
            parameters = C3_MODELS[action].model_validate(parameters.model_dump(mode="json", exclude_none=True))
        elif action in MODELS:
            expected = {"create_campaign": "account", "create_adset": "campaign", "create_ad": "adset",
                        "duplicate_adset": "adset", "update_campaign": "campaign", "update_adset": "adset",
                        "update_ad": "ad", "update_ad_creative": "ad"}[action]
            if target.kind != expected or target.kind == "account" and target.id != account_id:
                raise ValueError("invalid Meta action parameters")
            parameters = MODELS[action].model_validate(parameters.model_dump(mode="json", exclude_none=True))
        elif (target.kind != action.split("_")[1]
              or not isinstance(parameters, (PauseParameters, DailyBudgetParameters))
              or isinstance(parameters, DailyBudgetParameters) != action.startswith("set_")):
            raise ValueError("invalid Meta action parameters")
        return await bridge.api(root(workspace_slug, project_id) + "write-previews/", area="analysis", access="write",
            method="POST", json={"request_id": uuid(request_id), "account_id": uuid(account_id), "action": action,
                "target": {"kind": target.kind, "id": uuid(target.id) if target.kind in {"ad", "account"} else target.id},
                "parameters": parameters.model_dump(mode="json", exclude_none=True)})

    @server.tool(structured_output=True, annotations=REPORT)
    async def get_analysis_meta_write_preview(workspace_slug: Slug, project_id: Id, preview_id: Id) -> dict[str, Any]:
        """Poll an authorized Meta write preview, or with Anuncios on read a shadow plan by its id (state "shadow": nothing was written to Meta and there is nothing to confirm). A ready Analysis response includes the complete diff and a one-use, five-minute confirm_token; polling does not extend expiry. Show the complete diff before asking approval. Requires analysis/write and the same native connection. Example: preview_id="<preview UUID>"."""
        if anuncios.enabled("get_analysis_meta_write_preview"):
            return await to_anuncios.shadow_plan_by_id(bridge, project_id, preview_id)
        return await bridge.api(root(workspace_slug, project_id) + "write-previews/" + uuid(preview_id) + "/",
                                area="analysis", access="write")

    @server.tool(structured_output=True, annotations=CONFIRM)
    async def confirm_analysis_meta_write(workspace_slug: Slug, project_id: Id, request_id: Id,
            preview_id: Id, confirm_token: Confirmation) -> dict[str, Any]:
        """Confirm exactly the preview shown to and approved by the person. Plane consumes the one-use token and queues execution; it rereads provider state and permissions before sending. Reuse request_id after a lost response, never create a new intent to retry an unknown outcome. Returns operation_id; poll get_analysis_meta_write. No generic undo: reversing a change requires another preview/approval. Example: preview_id="<preview UUID>", confirm_token="<token from that preview>"."""
        return await bridge.api(root(workspace_slug, project_id) + "writes/", area="analysis", access="write",
            method="POST", json={"request_id": uuid(request_id), "preview_id": uuid(preview_id), "confirm_token": confirm_token})

    @server.tool(structured_output=True, annotations=REPORT)
    async def get_analysis_meta_write(workspace_slug: Slug, project_id: Id, operation_id: Id) -> dict[str, Any]:
        """Read a queued Meta write's result and audit, without sending another write. Unknown means reconciliation is required; never repeat the mutation or invent success. Applied_unverified preserves the known attempt without claiming an observed result. C3 video processing preserves its known video ID; partial may mean preparation failed or its observation budget ended. Neither state authorizes another upload. Requires the same connection, analysis/write and current project authority. Example: operation_id="<operation UUID>"."""
        return await bridge.api(root(workspace_slug, project_id) + "writes/" + uuid(operation_id) + "/",
                                area="analysis", access="write")
