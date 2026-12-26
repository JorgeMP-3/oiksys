# OikSys connector (MCP)

The entry point for agents. A person connects their agent (Claude, Codex…) once, signs in, and the agent works in
OikSys as that person: it sees and changes what they can, never more.

- FastAPI and `mcp==2.3.0`: stateless Streamable HTTP at `/mcp`, JSON responses, no redirects. OAuth with PKCE.
- Every call checks three things: what the person allowed this agent to do, their OikSys permissions (asked to the
  portal) and the permissions of the application that holds the data. Any doubt denies.
- Plane holds the design work and is reached through its API. The tools call routes that OikSys's Plane adds to the
  community edition; on a Plane without them, those tools answer an error, never an empty result.
- What each family of tools does and guarantees: [`docs/tools.md`](docs/tools.md). Contracts with the portal's sign-in:
  [`docs/contracts/`](docs/contracts/).

## Try it

Docker is the only requirement. From the root of the repository:

```sh
mcp/test.sh                      # builds the image and runs every test, without network
mcp/build.sh oiksys-mcp:local    # only the image
docker run --rm -p 127.0.0.1:8095:8000 \
  -e PLANE_MCP_ENCRYPTION_KEY="$(openssl rand -base64 32 | tr '+/' '-_')" \
  -e PLANE_MCP_SERVICE_SECRET="$(openssl rand -hex 32)" oiksys-mcp:local
curl http://127.0.0.1:8095/healthz
```

It starts as the invented company of [`deploy/example`](../deploy/example). Without a Plane and a portal behind it
nobody can sign in, and `/mcp` answers 401.

## Tests

`mcp/test.sh` shares the files between containers that run at the same time, as the service's user, with the
repository read-only and no network. `MCP_TEST_PARTS` sets how many (6; each needs about 250 MB) and
`MCP_TEST_IMAGE` uses an image that is already built. It ends with the skipped tests, each with its reason, and the
total. Integration tests need a real Plane, its source code or MinIO. Three widget tests need Node alongside Python.
The image keeps them separate, so the widget suite exercises the same projections in Node.

`pnpm test connector`, from the root of the repository, runs the same script and also opens the consent page and the
widgets in a real browser. To do it without pnpm, `PROFILE_BROWSER_MODULE` is the `file://` address of an installed
Playwright; it needs then Node on the machine. Without it, only the data of the widgets is tested.

## Installation

The company's name and addresses come from `site.json` in `OIKSYS_INSTALLATION_DIR`, the same file the portal reads.
`installation.origin` is the portal that signs identities and `mcpUrl` is this connector's own public address.

Settings are environment variables; [`plane_mcp/config.py`](plane_mcp/config.py) lists them all and refuses to start
with an invalid one. The required ones:

| Variable | What it is |
|---|---|
| `PLANE_MCP_PUBLIC_BASE_URL` | Public origin of the connector |
| `PLANE_MCP_PLANE_BASE_URL`, `PLANE_MCP_PLANE_PUBLIC_URL` | Plane inside the network, and for the browser |
| `PLANE_MCP_ENCRYPTION_KEY_FILE` | Fernet key that encrypts the credentials it keeps |
| `PLANE_MCP_SERVICE_SECRET_FILE` | Secret shared with Plane, 32 characters or more |
| `PLANE_MCP_OIKSYS_BFF_URL`, `PLANE_MCP_OIKSYS_BFF_TOKEN_FILE` | The portal's internal address and the credential to ask it for permissions. Without them every tool is denied |
| `FORWARDED_ALLOW_IPS` | The reverse proxy, the only one whose client address is believed |

Optional parts stay closed until they are configured:

| Part | Settings | Files with a fixed name |
|---|---|---|
| The portal's own sign-in, and the one of Issues | `PLANE_MCP_NEXO_CLIENT_SECRET_FILE`, `PLANE_MCP_ISSUES_CLIENT_SECRET_FILE` | |
| The ClickUp archive. [Before turning it on](docs/tools.md#before-turning-the-clickup-archive-on) | `PLANE_MCP_CLICKUP_AUDIOVISUAL_MAPPING_FILE` | `clickup-token` |
| [Ad tools](#anuncios) served by Anuncios | `ANUNCIOS_TOOLS`, `ANUNCIOS_SERVICE_URL`, `ANUNCIOS_SERVICE_TOKEN_FILE` | |
| [CRM operations](#crm-providers) | `PLANE_MCP_OIKSYS_CRM_TOKEN_FILE`, `PLANE_MCP_OIKSYS_CRM_PROVIDERS` | |
| Events | `PLANE_MCP_EVENTOS_ENABLED`, `PLANE_MCP_EVENTOS_SECRETOS_FILE`, `PLANE_MCP_EVENTOS_ORIGENES` | |
| Capabilities | `OIKSYS_MCP_CAPACIDADES` | |
| Agents with their own identity | `PLANE_MCP_AGENTS_V2_ENABLED`, `PLANE_MCP_AGENT_PLANE_USER_ID` | `agent-bridge-token`, `agent-bridge-keys.json`, `agentes-service-token`, `agent-plane-bot-token` |

[`deploy/compose.yaml`](deploy/compose.yaml) runs it next to Plane:

- **Settings** go in a `.env` beside it. The optional ones and the two of the portal have the names above. The
  addresses are `MCP_PUBLIC_URL`, `PLANE_PUBLIC_URL` and `OIKSYS_INSTALLATION_DIR`, and `MCP_PROXY_IPS` for the reverse
  proxy. Compose sets the other required ones by itself. A setting that `compose.yaml` does not name stays in `.env`
  and never reaches the connector.
- **Secrets** are files in `/etc/oiksys/plane-mcp`, mode 0400 and owned by user 10001, who also has to be able to enter
  the directory. The container sees it as `/run/secrets/plane-mcp`, and that is the path to write in a setting that ends
  in `_FILE`.
- **Start it** with `sh deploy/up.sh sha256:<image id>`: it only accepts the exact ID of a loaded image and checks what
  ends up running. Repeat it after changing `.env`.

State is one SQLite file in the `/state` volume: connections, encrypted credentials and the record of changes. Copy
it with the service stopped, `-wal` and `-shm` included. Columns are added at start and an older image can still read
the file.

## Add a tool

Add `plane_mcp/tools/<group>.py` with `register(server, bridge)`. It is found by itself: names starting with `_` are
shared code, and there is no list to edit.

```python
from typing import Any
from plane_mcp.mcp_server import READ
from plane_mcp.tools._common import Slug, Id, project


def register(server, bridge):
    @server.tool(structured_output=True, annotations=READ)
    async def get_example(workspace_slug: Slug, project_id: Id) -> dict[str, Any]:
        return await bridge.api(project(workspace_slug, project_id) + "example/", area="work")
```

- `bridge.api(path, params=None, *, area, access="read", method="GET", json=None, non_destructive_delete=False)` only
  takes absolute `/api/v1/` paths. It calls Plane with the person's own credential, checks what they allowed on every
  call and passes a denial on as a tool error. Credentials never enter a result.
- `area` is `work`, `structure` or `analysis`; `access` is `read`, `write` or `delete`. A method other than
  GET needs at least `write`, and `DELETE` needs `delete`. If a `DELETE` keeps the content (restore, reset a
  preference), say so with `non_destructive_delete=True` in the code, never as an argument of the tool.
- Every tool also needs its OikSys permission in [`plane_mcp/oiksys_tool_policies.py`](plane_mcp/oiksys_tool_policies.py).
  One that is not there is denied.
- Create or edit with `actions.mutation(...)`: it records the action before the request, so that a lost answer stays
  `pending` instead of being repeated, and keeps what is needed to undo it.
- What cannot be undone goes through `bridge.structural(...)`: the first call returns a preview and a `confirm_token`,
  and only the second one, with the same arguments and the data unchanged, applies it.
- Lists use `per_page <= 50` with `cursor`; `page(value, detail)` and `compact(value, detail)` shorten the answer. An
  unknown figure is `null`, never zero.

## Anuncios

`ANUNCIOS_TOOLS` is a comma-separated list of enabled ad tools. An empty list hides them all and rejects direct calls.
Set `ANUNCIOS_SERVICE_URL` and `ANUNCIOS_SERVICE_TOKEN_FILE` before enabling any. The names containing `analysis` and the
`analysis` consent area are part of the existing client contract. [The tool list](docs/tools.md#ads-and-results)
describes the available operations.

## CRM providers

Each installation names the CRM providers it uses. The five CRM tools offer exactly those, and without any they are not
in the list and a direct call is denied. Four settings go together:

| Variable | What it is |
|---|---|
| `PLANE_MCP_OIKSYS_BFF_URL`, `PLANE_MCP_OIKSYS_BFF_TOKEN_FILE` | The portal's internal address, which also leads to the CRM service, and the credential to ask for permissions |
| `PLANE_MCP_OIKSYS_CRM_TOKEN_FILE` | File with the credential of the CRM service |
| `PLANE_MCP_OIKSYS_CRM_PROVIDERS` | JSON object with one entry for each provider and one rule in each entry |

In the `.env` beside `deploy/compose.yaml`, inside single quotes so that Compose leaves it as it is:

```sh
PLANE_MCP_OIKSYS_CRM_TOKEN_FILE=/run/secrets/plane-mcp/crm-token
PLANE_MCP_OIKSYS_CRM_PROVIDERS='{"crm-north": {"lead_id": {"characters": "digits", "length": 8}}, "crm-south": {"manual_only": true}}'
```

The key is the identifier the CRM service knows the provider by, and it is sent as written. It starts with a
lowercase letter or a digit, and goes on with those, `-` and `_`, 64 characters at most. The rule says when `apply_crm_capture` may store the lead identifiers of its sources:

| Rule | A manual capture | Any other capture, or an unknown one |
|---|---|---|
| `"manual_only": true` | Accepted | Refused |
| `"lead_id": {"characters": "…", "length": …}` | Accepted | Accepted if each lead identifier has exactly that length and only those characters. A row without one (`null`) is accepted |

`length` is a whole number from 1 to 256, and `characters` one of these:

| `characters` | What it allows |
|---|---|
| `digits` | `0` to `9` |
| `hex` | Digits and the letters `a` to `f`, lowercase or uppercase |
| `letters_and_digits` | Digits and the letters `a` to `z`, lowercase or uppercase, without accents |

Choose the narrowest one that fits. If the identifiers of a provider vary in length or have other characters, use
`manual_only`.

- List every provider the CRM service has sources of. If a client has a source of one that is not listed, reading that
  client's sources fails, and so does applying a capture.
- The connector does not start with an invalid list, a provider without exactly one rule, or providers without the
  address and the credential of the CRM service. With the credential and no providers it starts, and the log says that
  the CRM tools are off.
- The list is read at start. Agents see a change when they ask for the tools again.

## Tools for maintenance

- `tools/generate_twins.py --repo <clone>`: rebuilds or, with `--check`, verifies `plane_mcp/catalogo/twins.json`, the
  list of capabilities the connector can read with its own credential. It reads a fixed commit of the previous
  repository, because the catalogue of the modules is not in this one yet.
- `tools/project-status/generate.py`: writes the project status that `get_project_status` returns, from a summary file
  and, with `--include-board OWNER/NUMBER`, a GitHub project. It refuses to write any name in the two lists it is given.

Third-party code and its licences: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
