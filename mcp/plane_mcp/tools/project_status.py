from typing import Any, Literal
from pydantic import Field
from typing import Annotated
from plane_mcp import project_status
from plane_mcp.mcp_server import READ


def register(server, bridge):
    @server.tool(structured_output=True, annotations=READ)
    async def get_project_status(
        query: str | None = None,
        project: str | None = None,
        app: str | None = None,
        topic: Literal['piece', 'app', 'summary', 'board'] | None = None,
        due_after: str | None = None,
        due_before: str | None = None,
        limit: Annotated[int, Field(ge=1, le=25)] = 10,
    ) -> dict[str, Any]:
        """Pregunta por un proyecto o tema concreto. Read matching approved status records; due dates use YYYY-MM-DD and bounds are inclusive."""
        return project_status.read_snapshot(query, project, app, topic, due_after, due_before, limit)
