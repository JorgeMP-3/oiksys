"""On-demand archive retrieval under the calling person's OAuth connection."""
import asyncio
import hashlib
import threading
from pathlib import Path
from typing import Annotated, Any, Literal

from mcp.server.mcpserver.exceptions import ToolError
from pydantic import Field

from plane_mcp import actions, confirm
from plane_mcp.config import get_settings
from plane_mcp.plane import PlaneError
from plane_mcp.mcp_server import READ, SET
from plane_mcp.clickup_core.destination import Plane
from plane_mcp.clickup_core.importer import Checkpoint
from plane_mcp.clickup_core.audiovisual import mapping_file, recording_map
from plane_mcp.clickup_core.clients import client_links
from plane_mcp.clickup_core.single import prepare, task_id
from plane_mcp.clickup_core.source import ClickUp
from plane_mcp.clickup_core.transport import Files, CachedSourceHTTP, FreshSourceHTTP, ImportFailure, token_file
from plane_mcp.tools._common import Slug, Id, uuid

Task = Annotated[str, Field(min_length=1, max_length=300)]
Subtasks = Literal['steps', 'child_items']
_source_lock = threading.Lock()
_source_http = None


def source(*, cached=False):
    global _source_http
    settings = get_settings()
    try:
        token = token_file(settings.clickup_token_file)
    except (OSError, ImportFailure):
        raise ImportFailure('clickup_credential_unavailable') from None
    with _source_lock:
        if _source_http is None or _source_http.token != token:
            _source_http = CachedSourceHTTP(token)
        return ClickUp(_source_http if cached else FreshSourceHTTP(_source_http))


class OAuthHTTP:
    """Sync core adapter: all Plane I/O crosses the existing OAuth/consent bridge."""
    def __init__(self, bridge, loop):
        self.bridge, self.loop = bridge, loop

    def request(self, method, path, data=None, query=None, *, accept=None):
        # The API bridge owns credentials, revocation, native errors and quotas.
        area = 'structure' if any(part in path.split('/') for part in ('states', 'labels', 'modules')) else 'work'
        future = asyncio.run_coroutine_threadsafe(self.bridge.api('/api/v1' + path,
            query, area=area, method=method, json=data), self.loop)
        try:
            return future.result()
        except PlaneError as exc:
            if method == 'POST' and path.endswith('/steps/') and accept and 409 in accept and exc.status_code == 409 and exc.code in ('step_deleted', 'step_identity_conflict'):
                return {'code': exc.code}
            if method == 'GET' and path.endswith('/work-items/') and query and query.get('external_source') == 'clickup' and exc.status_code == 404:
                # Native CE external-ID lookup returns one object or 404, rather
                # than a collection. Only the shared lookup treats that as absent.
                raise ImportFailure('http_status', 404) from None
            raise

    def get(self, path, **query):
        return self.request('GET', path, query=query)


async def run(bridge, workspace_slug, task, project_id, subtasks, confirm_token=None, *, preview_only=False):
    bridge.check('work', 'read' if preview_only else 'write')
    try:
        identity = task_id(task)
    except (ImportFailure, ValueError):
        raise ToolError('Expected a ClickUp task ID or https://app.clickup.com/t/<id> URL') from None
    target = uuid(project_id) if project_id else None
    args = {'workspace_slug': workspace_slug, 'task': identity, 'project_id': target, 'subtasks': subtasks}
    loop = asyncio.get_running_loop()
    http = OAuthHTTP(bridge, loop)
    settings = get_settings()

    def prepare_sync():
        import fcntl
        # Shared by connections to serialize imports of the same source/destination.
        # Checkpoints contain IDs only and survive MCP restarts.
        key = 'clickup-service'
        folder = Path(settings.clickup_state_dir)
        folder.mkdir(parents=True, exist_ok=True, mode=0o700)
        lock = (folder / (key + '.lock')).open('a')
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            lock.close()
            raise ImportFailure('clickup_import_busy') from None
        try:
            plane = Plane(http, workspace_slug)
            mapping = mapping_file(settings.clickup_audiovisual_mapping_file, private=True)
            links = client_links(mapping)

            def authorize_source(places):
                asyncio.run_coroutine_threadsafe(bridge.authorize_clickup_source(places, links), loop).result()
            prepared = prepare(source(), plane, identity, project_id=target, subtasks=subtasks,
                recording_members=recording_map(mapping), authorize_source=authorize_source)
            root_preview = prepared[3]
            key = hashlib.sha256(f'{settings.plane_base_url}:{workspace_slug}:{root_preview["project_id"]}:{root_preview["root_task_id"]}:{subtasks}'.encode()).hexdigest()
            return lock, key, prepared
        except BaseException:
            lock.close()
            raise

    lock = None
    project_scope = None
    try:
        preparing = asyncio.create_task(asyncio.to_thread(prepare_sync))
        try:
            lock, key, (runner, groups, records, preview, snapshot) = await asyncio.shield(preparing)
        except asyncio.CancelledError:
            def release_prepared(future):
                if not future.cancelled() and future.exception() is None:
                    future.result()[0].close()
            preparing.add_done_callback(release_prepared)
            raise
        if target is None:
            from plane_mcp.action_scope import current_projects
            resolved = await bridge.authorize_resolved_project(preview['project_id'], 'leer' if preview_only else 'editar')
            project_scope = current_projects.set([resolved])
        state = confirm.state_of(snapshot)
        if preview_only:
            return {'status': 'preview', **preview,
                'confirm_token': confirm.make(bridge.current_call().connection_id, 'import_clickup_task', args, state)}
        if not confirm_token:
            raise ToolError('Call preview_clickup_import and show its preview before importing')

        async def apply():
            nonlocal lock
            call = bridge.check('work', 'write')
            memberships = list(records[0]['resource']['project-memberships'])
            def own_member(row):
                member = row.get('member')
                return str(member.get('id') if isinstance(member, dict) else member) == call.user_id
            if not any(own_member(row) and row.get('is_active', True) is True
                       and row.get('role') in (15, 20) for row in memberships):
                raise PlaneError(403, "Plane denied this action (403). Active project Admin or Member required.")
            if any(value and value.get('archived_at') for value in snapshot['existing'].values()):
                raise PlaneError(400, 'Archived destination pieces cannot be reconciled')
            action_id = actions.begin(call, tool='import_clickup_task', area='work',
                summary='Import ClickUp task ' + identity)
            # Partial writes must remain pending and be reconciled through another
            # preview/import; never label a partial multi-resource change failed.
            runner.plane.apply = True
            runner.report['apply'] = True
            runner.files = Files([settings.storage_base_url])
            runner.checkpoint = Checkpoint(Path(settings.clickup_state_dir) / (key + '.json'),
                {'plane': settings.plane_base_url, 'workspace': workspace_slug,
                 'project': preview['project_id'], 'task': preview['root_task_id'], 'subtasks': subtasks})
            writing = asyncio.create_task(asyncio.to_thread(runner.run, groups, records=records))
            try:
                report = await asyncio.shield(writing)
            except asyncio.CancelledError:
                # Cancelling an await cannot stop urllib/file I/O in its thread.
                # Keep serialization until that worker has actually stopped.
                worker_lock, lock = lock, None
                def release_writer(future):
                    if not future.cancelled():
                        future.exception()  # retrieve a terminal failure safely
                    worker_lock.close()
                writing.add_done_callback(release_writer)
                raise
            actions.finish(action_id)
            return {'status': 'imported', 'action_id': action_id, 'undoable': False,
                'project_id': preview['project_id'], 'root_task_id': preview['root_task_id'],
                'report': report}

        return await bridge.structural('import_clickup_task', args, confirm_token, area='work',
            access='write', preview=preview, state=state, apply=apply)
    except ImportFailure as exc:
        raise ToolError('ClickUp import: ' + exc.code + (f' ({exc.status})' if exc.status else '')) from None
    finally:
        if project_scope is not None:
            current_projects.reset(project_scope)
        if lock:
            lock.close()


def register(server, bridge):
    @server.tool(structured_output=True, annotations=READ)
    async def preview_clickup_import(workspace_slug: Slug, task: Task, project_id: Id | None = None,
                                    subtasks: Subtasks = 'steps') -> dict[str, Any]:
        """Preview an archived ClickUp campaign by task URL or ID. Resolves its client space or Producción Audiovisual client folder to a readable Plane project, or uses project_id as the destination. The person must be able to read the campaign's client in Plane, also with project_id; a campaign of no known client needs read and edit access to all clients. Returns existing identity, resources, mapping issues and confirm_token. Show the preview before importing. Subtasks become pending Pasos by default; child_items explicitly preserves child pieces. ClickUp is GET-only; credentials never leave the server."""
        return await run(bridge, workspace_slug, task, project_id, subtasks, preview_only=True)

    @server.tool(structured_output=True, annotations=SET)
    async def import_clickup_task(workspace_slug: Slug, task: Task, confirm_token: str,
                                 project_id: Id | None = None, subtasks: Subtasks = 'steps') -> dict[str, Any]:
        """Import the exact previewed ClickUp campaign with confirm_token after approval. Uses the calling person's Plane OAuth permissions; denied writes return 403. Existing pieces, Pasos, comments and attachments are preserved; a fresh preview/import completes missing resources after interruption. Applies clickup-needs-review. Source authors/dates remain in comments. No bulk archive import, no account creation and no automatic undo."""
        return await run(bridge, workspace_slug, task, project_id, subtasks, confirm_token)
