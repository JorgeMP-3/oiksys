# `oiksys.agents.v2`: what the connector checks for an autonomous agent

An OikSys agent is an automation with its own identity: it is not a person and does not act as one. This file holds
only the part the connector implements, its section 5. The code cites the section numbers, so they stay. The rest
(the «Agentes» module, the bridge and its texts) comes with that piece.

Off by default: `PLANE_MCP_AGENTS_V2_ENABLED=false`. While off, the bridge's credential is never accepted.

## 5. Agent calls to the connector

### 5.1 Path

The bridge calls the connector's internal `/mcp` with its own service credential, `agent-bridge`, and a new signed
assertion for each tool call in the `Oiksys-Agent` header. The agent itself never holds a connector credential, a key,
a person ID or a phone.

### 5.2 Assertion

Compact JWS, `alg` exactly `EdDSA`, header `{"alg": "EdDSA", "typ": "oiksys-agent+jwt", "kid": "…"}`, keys from an
installed file, no repeated keys and exactly these claims:

```json
{"iss": "oiksys-agent-bridge", "aud": "oiksys-mcp-agents-v2",
 "agent_id": "ag_aaaaaaaaaaaaaaaaaaaa", "generation_id": "<uuid>", "run_id": "<uuid>", "person": "<uuid>",
 "jti": "<uuid>", "iat": 1794330000, "exp": 1794330060,
 "tool": "get_project_status", "arguments_sha256": "<64 hex>"}
```

`person` is who is talking to the agent, or `null`. It lasts 60 s at most. `arguments_sha256` is the hash of the
arguments in RFC 8785 form. Each `jti` works once and is used up before deciding, also when the call is denied. The
assertion of the earlier delegation (`Oiksys-Delegation`) is not valid here, nor this one there.

### 5.3 Checks, on every call

1. The service credential and then the assertion.
2. **Authority**, from the «Agentes» module: `GET /internal/agentes/v2/authority/<agent_id>?run=<run_id>` →
   `{"schema_version": "oiksys.agents.v2", "agent_id", "state", "generation_id", "class", "tools",
   "run": {"run_id", "open", "person_id", "trigger_kind"}}`. The agent is `active`, the generation is the current one,
   and the run is open and belongs to the same `person`.
3. **Tool:** in the agent's `tools` and in the ceiling, which only reads: `get_project_status`, `list_projects`,
   `get_project`, `list_work_items`, `filter_work_items`, `search_work_items`, `get_work_item`,
   `get_work_item_by_identifier`, `list_work_item_steps` and `list_states`.
4. **Data:** the agent's permission for the app and the client in `oiksys.permisos.v1` and, if there is a `person`,
   that person's too. An agent reads at most what it was given and, in a conversation, at most what the other person
   may read. `get_project_status` needs neither: it is already a filtered summary.
5. **Plane:** through a read-only account made for agents, never someone's connection, only in projects whose client
   passed point 4 and with a closed list of fields. Without that account: `plane_unavailable`.
6. **Record:** decision, reason, agent, generation, run, person and tool. Never arguments, results or text.

Something missing, old, ambiguous or down denies. No earlier «yes» is reused.
