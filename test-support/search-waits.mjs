/**
 * How long the search waits in the portals of the tests: for each source of the portal, and for each application when an agent searches.
 * With the machine full, what is found within the second of production would depend on what came in time. That limit has tests of its own
 * (search.test.mjs, and «a portal has the limits of the contracts», in agent-search.test.mjs).
 */
export const searchWaits = { source: 30_000, application: 30_000 };
