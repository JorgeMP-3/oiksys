# PR 66, second review

Codex checked both corrections on `8fa2c04e` and repeated the checks on `a36fdceb` after the merge of `724262f9`. The two [first-round](README.md) blockers are resolved.

## Tool content

I ran [the original compatibility check](tool-content.test.mjs) with the publisher's new `stageBundle` and its cleanup, and used the renamed helpers on the merge. The control, the `prerendered` identifier and the sentence “Contenido prerenderizado” all passed the source check, build check and publisher. The page and the document of each previously registered version returned 200.

The shared page checks passed the repository's 42 fixtures in `tests/tools.test.mjs`, including the documented link and metadata restrictions. The test for guard placement passed too. These are checks on files and portal responses. I did not run a browser, measure DNS or look for bypasses.

One compatibility detail predates the second round. The contract excludes every `X-DNS-Prefetch-Control` meta tag. I substituted `<meta http-equiv="X-DNS-Prefetch-Control" content="off"><main>Agenda</main>` for one ordinary page. On `8e4be7b` and `0d6dbf92` it published and loaded. On `9bf9e79` and `a36fdceb` the kit objected, the publisher returned `invalid_html` and the registered document returned 404. The portal already sends the same setting as a response header. The kit could tell authors to remove that redundant tag.

## Updating Webs

I ran the upgrade test in `tests/bff-oidc.test.mjs` with three existing keys on schema 35. The install guide's query named the current issuers, including the person who rotated someone else's project key. The owner could publish immediately. The other keys returned 401 with `token_waits_for_plane` even after two disconnected sign-ins. Both returned 201 after the issuer connected Plane. When the issuer lost permission the answer changed to `token_without_permission`. An owner's replacement key worked. I checked the warning before the update command, the Spanish messages and the built guide against the interface labels.

I repeated the fixture twice with the issuer explicitly named in the publish rule. The read rule varied. For the project site, the issuer belonged to the project when connected.

| Read rule | No project, before connecting | Project, before connecting | Both after connecting |
|---|---:|---:|---:|
| Explicitly named | 201 | 401 | 201 |
| Only Plane workspace administrators | 401 | 401 | 201 |

Every waiting upload identified the need to connect Plane. For a site without a project, local publication continues immediately when **both reading and publishing** are independent of Plane. The warning, inventory and recovery procedure cover either case.

## Run

The build produced 50 pages on each revision. On the merged head, 83 selected repository tests passed across the kit check, tools, publication, Webs, frame writes and the OIDC upgrade case. I excluded the browser case in Webs. The original reproduction and the two variations of the read rule passed separately. The metadata comparison above records a documented restriction.

I used a disposable 6 GB container with Node 24.24.0, pnpm 11.4.0, Git 2.53.0, the locked dependencies and PostgreSQL 18.4. No software was installed on the host. The full suite belongs to the coordinator.
