# Security

## Report a vulnerability

Report it in private, never in an issue or a pull request: in this repository on GitHub, **Security** → **Report a vulnerability**. If that button is not there, ask the maintainers for a private channel without giving the details.

Say which version it affects (the commit), which piece, what someone could do with it and how to reproduce it. Leave out passwords, keys and data of real people.

There is no published version yet, so there are no older versions to support: fixes go through `integration` before the owner approves a revision for `main`.

## What the design relies on

- **If it cannot be confirmed, it is denied.** A permission that is not written does not exist, and one that cannot be read counts as a no.
- **Every piece checks again.** The portal signs a pass that lasts 15 seconds and serves one application only. The application checks the pass and asks for the permission itself.
- **An agent never has more than its person.** Each action of the connector needs what the person allowed that agent, what the person may do in OikSys and what the application admits.
- **A tool made by the team runs in a closed box:** without the session, without network and reading only what it declared.
- **An installed application is kept apart,** whoever made it: its page in a frame with an origin of its own, and its server in a network, a disk and a user of its own. It has what it was given. [What that does not stop](docs/application-barrier.md#what-it-does-not-stop) is written too.

[How it is built](docs/architecture.md) explains each one and links its contract. The tests try to break them, but **nobody from outside has reviewed the security of OikSys yet**. See the [checks before activation](docs/open-points.md#before-activation) and [access decisions](docs/open-points.md#access-decisions).
