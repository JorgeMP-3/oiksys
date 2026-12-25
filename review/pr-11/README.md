# Probes of the review of PR 11 (not for merging)

What was run to review `installation-roles`, with invented data. The answer is in the pull request.

Inside a container, with the change in `/srv/new` and `integration` before it in `/srv/old`, both with their packages, and this folder in `/srv/new/review`:

| File | What it answers |
|---|---|
| `compare.mjs` | Who sees and administers what, before and after, and in 4,000 invented companies. Expects the two versions in `../old` and `../new` |
| `make.mjs` | Writes the companies in `/srv/company`: one of before, one without a role, and a shop with its own roles and sections |
| `shots.mjs`, `webs.mjs` | Open the portal of a company as each role. Expect its build in `/srv/dist/<name>` |
| `profile.test.mjs`, `tools.test.mjs` | What is left to a person whose role the company removed |
| `views.test.mjs` | Second round: whether a role with Inicio closed can still save its views |
| `closed.mjs`, `webs-agency.test.mjs` | Second round: what somebody with Webs closed finds, and Webs for each role of the agency |
| `kit.mjs` | A tool for one group, checked with each version of the kit |

`OIKSYS_INSTALLATION_DIR=/srv/company/<name>` chooses the company.
