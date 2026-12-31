// What the portal itself answers to each read of Inicio (home-reads.js), for the agent of a person (agent-home.mjs): the same functions as its routes, with who that person
// is now in the place of a session. Only what reads: none of these can write, and nothing else of the portal is reached from here.
import { fail, handleContext } from "./context.mjs";
import { TURN } from "./handed-in.mjs";
import { LEFT } from "./left-waiting.mjs";
import { myClients } from "./my-clients.mjs";
import { askedPeople, peopleOf } from "./people.mjs";
import { handleProposedTexts } from "./proposed-texts.mjs";
import { handleRequests } from "./requests.mjs";
import { API as PROBLEMS } from "../public/_frame/v1/problems-model.js";
import { PROPOSALS } from "../public/_frame/v1/proposals-model.js";

/** `changes()`, `left()` and `handedIn()`: null where this installation has none. */
export function homePortal({ db, membership, permissions, context, requests, proposedTexts, problems, changes, left, handedIn }) {
  const reads = (handle, store) => path => identity => handle(store, { path, search: "", method: "GET", identity, personId: () => identity.id, authorized: () => null });
  const known = reads(handleContext, context), at = (path, read) => [path, read(path)];
  return Object.fromEntries([
    at("/api/bff/v1/requests", reads(handleRequests, requests)), at("/api/bff/v1/proposed-texts", reads(handleProposedTexts, proposedTexts)),
    at("/api/bff/v1/context-changes", known), at("/api/bff/v1/context-unconfirmed", known),
    [PROPOSALS, ({ id }) => (changes() ?? fail(404, "not_found")).list(id)], [LEFT, ({ id }) => (left() ?? fail(404, "not_found")).list(id)], [TURN, identity => (handedIn() ?? fail(404, "not_found")).turn(identity)],
    [PROBLEMS + "/home", async identity => {
      const { status, body } = await problems.perform("GET", "/home", new URLSearchParams(), null, identity, () => null);
      return status === 200 ? body : fail(status, "unavailable");
    }],
    ["/api/bff/v1/my-clients", identity => myClients(permissions, identity, false)],
    ["/api/bff/v1/people", (_, params) => peopleOf(db, membership, askedPeople(params) ?? fail(400, "invalid_request"))],
  ]);
}
