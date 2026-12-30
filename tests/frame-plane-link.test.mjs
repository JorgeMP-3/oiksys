import assert from "node:assert/strict";
import test from "node:test";
import { planeLinkNeeded, planeLinkOfSession, planeProjectCount } from "../public/_frame/v1/plane-link.js";

const CONNECT = "/auth/plane/connect";
// What is not a path of this site is never a link: the page then says to ask who administers.
const NOT_A_PATH = [undefined, null, 7, "", "https://evil.example/", "//evil.example/", "/\\evil.example", "auth/plane/connect", "javascript:alert(1)"];

test("planeLinkNeeded: only the 409 with its code; connect only if it is a path of this site", () => {
  for (const error of [null, undefined, new Error("x"), { status: 409, code: "read_limit" }, { status: 409 }, { status: 503, code: "plane_link_required" }, { status: 403, code: "plane_link_required", connect: CONNECT }])
    assert.equal(planeLinkNeeded(error), null);
  assert.deepEqual(planeLinkNeeded({ status: 409, code: "plane_link_required", connect: CONNECT }), { connect: CONNECT });
  for (const connect of NOT_A_PATH) assert.deepEqual(planeLinkNeeded({ status: 409, code: "plane_link_required", connect }), { connect: null }, String(connect));
});

test("planeLinkOfSession: only the session that says Plane is not connected; the link, only if the person can connect it", () => {
  for (const session of [null, undefined, {}, { plane_connected: true, plane_connectable: true }, { plane_connectable: true }]) assert.equal(planeLinkOfSession(session), null);
  assert.deepEqual(planeLinkOfSession({ plane_connected: false, plane_connectable: true }), { connect: CONNECT });
  for (const connectable of [false, undefined, "true", 1]) assert.deepEqual(planeLinkOfSession({ plane_connected: false, plane_connectable: connectable }), { connect: null });
});

test("planeProjectCount only counts the projects confirmed by a connected Plane session", () => {
  const connected = { plane_connected: true };
  assert.equal(planeProjectCount({ ...connected, user: { plane_role: 15, projects: [{ id: "project" }] } }), 1);
  assert.equal(planeProjectCount({ ...connected, user: { plane_role: 15, projects: [] } }), 0);
  assert.equal(planeProjectCount({ ...connected, user: { plane_role: null, projects: [] } }), null);
  assert.equal(planeProjectCount({ ...connected, user: { plane_role: 15 } }), null);
  assert.equal(planeProjectCount({ plane_connected: false, user: { plane_role: 15, projects: [] } }), null);
});
