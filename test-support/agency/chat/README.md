# Canales · the invented chat of Agencia Tejado

Only for a closed lab. Anyone can be anybody with one press. No real accounts, notifications, or traffic to Slack. No changes to the portal.

From the host, in this checkout, use one of these. The last number is the port the browser sees when a copy keeps the original addresses inside.

```sh
test-support/agency-chat.sh CONTAINER 8499
test-support/agency-chat.sh COPY 8499 9499
```

Open the HTTPS address it prints, choose Marta Roble and read Obrador Lumbre. Refresh after sending through MCP. The newest message is last. Switch with «Cambiar de persona». As in the agency's plan, all five have Obrador Lumbre, Cocinas Brizal and Librería Papel de Río. Luis lacks Autoescuela Timón. Only Marta and Jorge have Café de la Plazuela and their private conversation. General is for everyone. The agency's local day at first start sets the dates. Updating with the same command keeps the dates, messages, registration, grants and rehearsal settings.

## Connect a client

In the Incus container, the independent service lives in `/srv/agency-chat`. No dependencies beyond Python 3.11+, systemd and OpenSSL. Files below are relative to that folder.

1. The installer generates `data/client.json` with `client_id` and `client_secret`. Pass them privately to the client, never print them. Set its one exact HTTPS callback from the host, before connecting (replace the example).
   ```sh
   incus exec CONTAINER -- /srv/agency-chat/control register https://portal.example/canales/_key/return
   ```
2. **MCP** is `https://mcp.canales.tejado.test:18499/mcp`. Inside the lab resolve that host to `172.17.0.1` (Docker bridge) and trust `data/root.crt`. Stateless Streamable HTTP, JSON replies, Bearer. GET has no event stream. Discovery at `/.well-known/oauth-protected-resource` and `/.well-known/oauth-authorization-server`.
3. **OAuth** is on the page's origin (outside port), paths `/oauth/v2_user/authorize` and `/api/oauth.v2.user.access`. The latter also works privately at `https://canales.tejado.test:18499/api/oauth.v2.user.access` with the same bridge and CA. No dynamic registration. Send `response_type=code`, `client_id`, `redirect_uri`, `state` and optionally S256 PKCE. Choose a person and consent. The redirect returns state and code (single use, 60 seconds) or error. Exchange with form POST, client credentials in the form or HTTP Basic, `grant_type=authorization_code`, code, redirect_uri, and code_verifier if used. Refresh with `grant_type=refresh_token` and refresh_token. Both return JSON with access_token, token_type Bearer, expires_in (3600 seconds), a rotating refresh_token and user_id. One fixed grant for the lab tools, no scope selection.

## Wire contract for this lab

`tools/list` is the authority for names, descriptions and schemas. Each `tools/call` returns one text content block containing JSON. A channel is `{id,name}`, for example `{"id":"C01","name":"Obrador Lumbre"}`. A message is `{ts,user,user_name,text,reply_count}`, plus `thread_ts` on a reply. Times are Slack-style Unix seconds as strings with six decimals. Inputs are strings, all required except query. Only members can see or use a channel, including by ID.

| Tool | Arguments | JSON in text |
|---|---|---|
| slack_search_channels | query (optional substring of name, omit to list) | {channels:[channel,…]} |
| slack_read_channel | channel_id | {channel,messages:[…]} newest roots first |
| slack_read_thread | channel_id, thread_ts | {channel,messages:[…]} parent then replies |
| slack_send_message | channel_id, message (1–4000 characters) | {channel,message} as the signed-in person |
| slack_delete_message | channel_id, ts | {deleted:ts} own message only |
| slack_create_channel | name | {channel} creator only |
| slack_list_channel_members | channel_id | {members:[user_id,…]} |

Tool failures have `isError:true` and `{"error":"channel_not_found"}` for both hidden and missing channels. A send always posts a new message. After losing a response, check the page without resending.

[Slack's guide](https://docs.slack.dev/ai/slack-mcp-server/) documents the transport, two hosts, confidential OAuth, PKCE, per-action limits and categories of operations. The [Speakeasy catalog](https://www.speakeasy.com/product/mcp-gateway/catalog/slack) lists the first four names and describes channel and thread order. I could not verify the live tool schemas or message result format from Slack's public pages. The precise arguments, JSON in text, extra tools, faults, token lifetime and fixed grant are lab choices. No pagination or real rate budget.

## Rehearse a failure

On the host (substitute the actual container name):

```sh
chat() { incus exec CONTAINER -- /srv/agency-chat/control "$@"; }
chat description slack_read_channel 'Changed description'
chat schema slack_send_message       # require one more string, reason
chat drop                            # commit the next successful send and close without an answer, once
chat expire marta                    # access ends, refresh still works
chat revoke marta                    # end both and invalidate outstanding codes
chat remove nora C01                 # immediately lose Obrador Lumbre
chat slow 15                         # delay each tools/call by 15 seconds
chat rate                            # HTTP 429 on tools/call with Retry-After: 30
chat normal                          # clear drift, drop, delay and rate, keep messages and membership
chat reset                           # discard messages and grants, seed today, retain client and callback
```

People are `marta jorge luis nora bea`. In order above, the clients are C01 through C05, General is C06, private is D01. Changing the registered callback also clears grants, codes and pending consents. Run the same command with the same callback to keep them.

For the gateway developer, a disposable Incus lab can run the inner installation alone. Copy the files as in [agency-chat.sh](../../agency-chat.sh) and run `bash /srv/agency-chat/up.sh http://127.0.0.1:28499` inside it. The origin argument is where the browser reaches the consent form. Use the private token URL for a server that cannot reach that address.

**Destructive test in a disposable copy only.** Resolve both private names to the Docker bridge in that copy. From `/srv/agency-chat`, using a test environment with the official Python SDK (tried with mcp 1.26.0), run `python check.py --reset-disposable-lab`. It changes the callback, tests OAuth and posts as Marta, tries the same hidden channels as Luis, loses a response and resets. The running service needs none of those packages.

To stop it, `systemctl disable --now agency-chat` inside the lab, and disable the matching tail socket if enabled. Remove the two Incus devices webPORT and tailPORT on the host and use `sudo tailscale serve --https=OUTSIDE off` for that page only. The database and registration stay in `data/`.
