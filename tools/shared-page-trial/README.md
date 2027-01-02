# Shared page trial

This branch is a stand-alone experiment. It changes no portal setting, contract or permission.
All directories are invented. The endpoints select fixtures and grant no real access.

## Try it

In this worktree on the development machine, run `bash tools/shared-page-trial/run.sh open`.
When it prints the URL, open [Bea's meeting](http://127.0.0.1:4387/) through local port forwarding.
Press a row and watch the count fall. Compare [Nora's meeting](http://127.0.0.1:4387/nora/r1-claude-meeting)
or [an empty directory](http://127.0.0.1:4387/empty/r1-claude-meeting).
The routes are `/bea/<case>`, `/nora/<case>` and `/empty/<case>`. Ctrl+C removes the box.

Run `bash tools/shared-page-trial/run.sh check` for the offline three-engine test.
Both commands create their own disposable box. They copy only the trial, template files and
the TypeScript from rounds r1 and r2 in `~/oiksys/notes/night-0101/page-look/lab/cases`.
The supplied directory had 48 entries including guides, edits and older examples.
The case list in [build.mjs](build.mjs) fixes the 13 inputs. No generated page is checked in.

## What runs where

- [Remote DOM](https://github.com/Shopify/remote-dom) (MIT) transfers tree changes to a receiver
  with an explicit element and member list. We borrowed the division of work. Our small receiver
  accepts a complete component tree on each change. No Remote DOM package is installed.
- A [browser worker](https://developer.mozilla.org/en-US/docs/Web/API/WorkerGlobalScope) still has
  network functions. The worker here runs [QuickJS compiled to WebAssembly](https://github.com/justjake/quickjs-emscripten).
  Only QuickJS interprets the guest. It gets JSON, no browser objects, host callbacks or module loader.
  Each fresh interpreter has 16 MiB of heap, a 512 KiB stack and a 250 ms interrupt budget per turn.
  The host terminates the worker after 2.5 seconds, on failure or on leaving the page.
- The host preselects one reader snapshot. A guest cannot choose the reader or cause another read.
  It can return text and a tree made of the template parts, div, span and h1. The receiver checks
  every property, style token and event before handing rebuilt props to React. Only the host can
  open the print dialog on an actual press of a fixed print button. The app supplies no HTML or CSS.
- A list of banned names alone cannot determine [computed property names](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Property_accessors).
  We counted source incompatibilities and dropped that design. A truly restricted language would need
  its own positive grammar, authority model and evaluator.

## Scope of the evidence

All 13 opened from unchanged source with Bea's three clients in Chromium, Firefox and WebKit.
The two meetings and the draw name neither document nor window. The other ten use the same print
handler once. The compiler converts it to a print button. With a source ban the agent would
have to make that one change in each. The check exercises row toggling, reset, drawing without
replacement, sorting, choosing copies, scheduling, badges and the print request up to the dialog.
It changes from Nora's marked list to Bea's fresh one and checks an empty directory.

[Checks](checks.mjs) submit 16 forbidden descriptions through the interpreter, including all the
name lookup routes in the [box contract](../../docs/contracts/oiksys-caja-v1.md#known-limit).
Rejection happens before DOM creation. There is no link to hover or click. A separate interpreter
check tests for 25 absent globals, including navigation, WebRTC and direct network APIs.
A loopback-only network namespace has its own DNS responder. Each browser makes a positive control
lookup. The test fails on any other `*.trial.test` query or any outside browser request.
No Connection-Allowlist header, browser request interception or portal guard is used.
The comparison executes only a hash-pinned meeting directly in React in this offline harness.
The demo never serves that path. Timings use 15 alternating pairs with no HTTP cache from navigation
to the second animation frame after commit. This measures local rendering with a snapshot.

First run on 2 January 2027, before adding the accented sort check. The worker bundle was
873 kB uncompressed. Each column of timings is a separate median. Added time is computed per pair.

| Linux browser engine | DNS control queries | Trial queries | Direct | Isolated | Added |
|---|---:|---:|---:|---:|---:|
| Chromium 161.0.8219.4 | 1 | 0 | 51 ms | 134 ms | 82 ms |
| Firefox 162.0.1 | 5 | 0 | 135 ms | 230 ms | 96 ms |
| WebKit 27.2 | 4 | 0 | 42 ms | 151 ms | 109 ms |

A second run from a clean box included accented client name ordering. All checks passed again,
with paired medians of +73 ms, +106 ms and +103 ms in the same order.
WebKit is the Playwright build on Linux. No Apple device or older engine was tested.
DNS control counts can vary with retries. The only required result for the control is at least one.

The guest adapter supports one read, a stable sequence of state hooks, two Spanish date formats and
client name ordering. Arbitrary DOM, effects, styles, live reads and existing tool bundles need
separate work. A dishonest page could display misleading text. These tests cover the named routes.
They do not certify every possible side channel or the interpreter itself. Before real data, build
reader-scoped snapshot selection and revocation, guarded print and limits into the portal, and review
the common runtime. Keep reviewed tools on their current path until rebuilt for this model.

## Installation

The trial pins Node 24.24.0, the kit's React 19.3.1 and style libraries, esbuild 0.28.2 and
TypeScript 5.9.3. New trial runtime dependencies are `quickjs-emscripten-core` and
`@jitl/quickjs-singlefile-cjs-release-sync` 0.32.0 (MIT). Playwright Core 1.66.1 is test-only
for current engines. The check installs Chromium headless shell, Firefox, WebKit and their system
dependencies in the box. The root lockfile and deployment are untouched.
