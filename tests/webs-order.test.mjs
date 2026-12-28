// Webs with its answers in any order. Two people use it at once, and each read and each save reaches the server when it can,
// and answers when it can, or never does. Whatever happens, what is on screen is never older than something that has
// already arrived, no decision is offered over a version that is not the last one there was on coming in, and none is sent
// before saying that there is a newer one. What was sent and got no answer is said until something read since tells what became of it.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { createWebs } from "../public/_frame/v1/webs-state.js";
import { joinDecisions, joinVersions, laterSettings } from "../public/_frame/v1/webs-model.js";

const ALL = { can_read: true, can_add: true, can_admin: true, can_decide: true, can_upload: true, can_publish: true }, DECIDED = ["aprobada", "descartada"];
// The clock is that of the test: with a real one, a run would not always be the same.
const settle = async () => { mock.timers.tick(1); for (let i = 0; i < 6; i++) await new Promise(setImmediate); };
const failing = (status) => Object.assign(new Error("no"), { status });

/** Webs in the server, as `docs/contracts/nexo-webs-v1.md` says it: nothing is taken away, and each decision has a greater number. */
function server() {
  let clock = 0, last = 0;
  const sites = new Map(["quick", "slow"].map((slug) => [slug, { slug, versions: [], caps: { ...ALL }, open: true }])), settings = { revision: 1, audit: [], used: 10 };
  const state = (version) => version.decisions.at(-1)?.to_state ?? "propuesta", value = (version) => ({ label: version.label, created_at: version.created_at, state: state(version), source: version.source });
  const upload = (site, label = `v${site.versions.length + 1}`, ref = "Otra persona") => { const version = { label, source: { type: "upload", ref }, created_at: new Date(Date.UTC(2026, 11, 1) + 1000 * ++clock).toISOString(), decisions: [] }; site.versions.unshift(version); settings.used += 1; return version; };
  const decide = (version, to_state, comment) => { const decision = { id: ++last, from_state: state(version), to_state, comment }; version.decisions.push(decision); return decision; };
  const save = () => { settings.revision += 1; settings.audit.unshift({ id: settings.revision, action: "settings_changed" }); };
  const administration = () => ({ revision: settings.revision, permissions: {}, audit: settings.audit, storage: { used_bytes: settings.used } });
  for (const site of sites.values()) { upload(site); upload(site); }
  /** What it answers to `url` at this moment. */
  function answer(url, body, method) {
    const [, , , slug, , label] = url.split("?")[0].split("/"), site = sites.get(slug);
    if (slug === "admin") { if (method === "PUT") { if (body.expected_revision !== settings.revision) return { status: 409, body: {} }; save(); } return { status: 200, body: administration() }; }
    if (!slug && method) { const site = { slug: body.slug, versions: [], caps: { ...ALL }, open: true }; sites.set(site.slug, site); return { status: 201, body: { web: { id: site.slug, slug: site.slug, name: site.slug, project_id: null } } }; }
    if (!slug) return { status: 200, body: { webs: [...sites.values()].filter((one) => one.open).map(({ slug }) => ({ id: slug, slug, name: slug, project_id: null })), capabilities: ALL } };
    if (!site.open) return { status: 404, body: {} };
    if (method === "gzip") { const query = new URLSearchParams(url.split("?")[1]); return { status: 201, body: { version: value(upload(site, query.get("label"), query.get("source_ref"))) } }; }
    if (url.endsWith("/publish-token")) return site.caps.can_upload ? { status: 200, body: method === "POST" ? { publish_token: "invented" } : { revoked: true } } : { status: 403, body: {} };
    const version = site.versions.find((one) => one.label === label);
    if (!method) return { status: 200, body: label ? { version: value(version), decisions: version.decisions, capabilities: site.caps } : { versions: site.versions.map(value), capabilities: site.caps } };
    if (!site.caps.can_decide) return { status: 403, body: {} };
    if (state(version) !== body.expected_state) return { status: 409, body: {} };
    const decision = decide(version, body.state, body.comment);
    return { status: 200, body: { version: value(version), decision } };
  }
  return { sites, settings, state, upload, decide, save, administration, answer: (...what) => structuredClone(answer(...what)) };
}

/** Each run is always the same one: what fails here is repeated with its number. */
async function story(run, steps) {
  let seed = run * 7919, time = 0, query = "", entered = [];
  const dice = (n) => (seed = (seed * 48271) % 2147483647) % n, one = (list) => list[dice(list.length)];
  const there = server(), waiting = [], told = [], learnt = { labels: new Map(), counts: new Map(), caps: new Map(), settings: there.administration(), gone: new Set(), created: new Set() };
  /** Each decision that somebody confirms, by its comment: the versions there were then, and which one the page had said was the last. */
  let sentBefore = null;
  /** What was sent and got no answer: which request it was, and how the page says it. */
  const unheard = new Set(), asks = { last: 0 };
  const confirmed = new Map(), labelsOf = (slug) => there.sites.get(slug).versions.map((version) => version.label);
  const ask = (url, body, method) => {
    const { web, labels, last } = confirmed.get(body?.comment) ?? {};
    // It is said by `check`: what fails here is for the page an answer that did not come.
    if (web && (web.all[0].label !== last || labels.some((label) => !web.all.some((version) => version.label === label)))) sentBefore = body.comment;
    return new Promise((come, fail) => waiting.push({ url, body, method, come, fail, answer: null, n: ++asks.last }));
  };
  const read = async (url) => { const { status, body } = await ask(url); if (status !== 200) throw failing(status); return body; };
  const webs = createWebs({ read, send: (url, body, method = "POST") => ask(url, body, method), ingest: (url) => ask(url, null, "gzip"), session: async () => ({ user: { projects: [] } }), together: 1, address: { search: () => query, push: (next) => { query = next; }, replace: (next) => { query = next; } } });

  const reach = (request) => { request.answer = there.answer(request.url, request.body, request.method); request.at = ++time; };
  async function arrive(request, fails) {
    const { place } = webs.state, was = webs.current(), looked = was?.seen && webs.chosen();
    await come(request, fails);
    // What somebody is looking at does not become another version by itself.
    if (looked && was === webs.current() && was.versions && place.web === webs.state.place.web) assert.equal(webs.chosen(), looked, `run ${run}, after ${told.join(" ")}: ${looked.label} was on screen`);
  }
  async function come(request, fails) {
    waiting.splice(waiting.indexOf(request), 1);
    if (fails && request.method) lose(request);
    else if (!fails && request.answer.status === 200) for (const one of unheard) if (one.tells(request)) unheard.delete(one);
    if (fails) request.method ? request.fail(new Error("offline")) : request.fail(failing(503));
    else {
      const { url, answer: { status, body }, at } = request, [, , , slug, , label] = url.split("?")[0].split("/"), key = `${slug}/${label}`;
      const counts = (name, n) => learnt.counts.set(name, Math.max(learnt.counts.get(name) ?? 0, n)), site = there.sites.get(slug);
      if (status === 404) learnt.gone.add(slug);
      if (status === 201 && body.web) learnt.created.add(body.web.slug);
      if (status < 300 && slug === "admin") learnt.settings = laterSettings(learnt.settings, body);
      else if (status < 300 && slug && !learnt.gone.has(slug)) {
        const labels = learnt.labels.get(slug) ?? learnt.labels.set(slug, new Set()).get(slug);
        for (const version of body.versions ?? [body.version].filter(Boolean)) labels.add(version.label);
        // How many decisions there were of each version when it answered.
        for (const [name, n] of request.counted) counts(`${slug}/${name}`, n);
        if (body.decisions) counts(key, body.decisions.length);
        if (body.capabilities && !(learnt.caps.get(slug)?.at > at)) learnt.caps.set(slug, { at, caps: body.capabilities });
        assert.ok(site);
      }
      request.come(request.answer);
    }
    await settle();
  }
  /** From now on the page says that nobody knows, until something that is asked for since tells it, or it is seen to be there. */
  function lose({ url, body, method }) {
    const [, , , slug, what, label] = url.split("?")[0].split("/"), web = webs.state.webs.find((one) => one.slug === slug), since = asks.last, read = (path) => (request) => !request.method && request.n > since && request.url === path;
    if (slug === "admin" || slug && !web) return;
    const add = (name, said, tells) => unheard.add({ name, slug, said, tells });
    if (!slug) return add(`the new web ${body.slug}`, () => webs.state.lost.some((one) => one.slug === body.slug) || webs.state.webs.some((one) => one.slug === body.slug), read("/api/webs"));
    if (what === "publish-token") return add("the key", () => web.keyLost, (request) => request.method && request.url === url);
    if (method === "gzip") { const sent = new URLSearchParams(url.split("?")[1]).get("label"); return add(sent, () => web.lost.some((one) => one.label === sent) || web.all.some((one) => one.label === sent), read(`/api/webs/${slug}`)); }
    const version = web.all.find((one) => one.label === label);
    add(`what was decided of ${label}`, () => version.sent?.open || version.decisions?.some((one) => one.comment === body.comment), read(url.replace("/decisions", "")));
  }
  // An upload and a decision only speak of their own version, and a key of none.
  const serve = (request) => { reach(request); const slug = request.url.split("?")[0].split("/")[3], label = request.url.split("/")[5]?.split("?")[0] ?? (request.method && request.answer.body.version?.label), site = there.sites.get(slug); request.counted = (request.url.endsWith("/publish-token") ? [] : site?.versions ?? []).filter((version) => !label || version.label === label).map((version) => [version.label, version.decisions.length]); };

  const offered = () => { const web = webs.current(), version = webs.chosen(); return web && version && web.caps.can_decide && webs.settled(web, version) ? { web, version } : null; };
  function check() {
    const where = `run ${run}, after ${told.join(" ")}`;
    assert.equal(sentBefore, null, `${where}: it is sent without saying that there was a newer version`);
    if (webs.state.kind === "ready") for (const slug of learnt.created) assert.ok(learnt.gone.has(slug) || webs.state.webs.some((web) => web.slug === slug), `${where}: ${slug} has just been created`);
    for (const { name, slug, said } of unheard) assert.ok(webs.state.kind !== "ready" || learnt.gone.has(slug) || said(), `${where}: nobody knows what became of ${name}${slug ? " in " + slug : ""}, and it is not said`);
    for (const web of webs.state.webs) {
      const site = there.sites.get(web.slug);
      assert.ok(!learnt.gone.has(web.slug), `${where}: a web that was refused is still there`);
      if (!web.versions) continue;
      const labels = web.versions.map((version) => version.label);
      if (!web.reading) for (const label of learnt.labels.get(web.slug) ?? []) assert.ok(labels.includes(label), `${where}: ${web.slug} ${label} was known`);
      assert.deepEqual(labels, site.versions.map((version) => version.label).filter((label) => labels.includes(label)), `${where}: the order of the versions`);
      for (const version of web.versions) {
        const real = site.versions.find(({ label }) => label === version.label), least = learnt.counts.get(`${web.slug}/${version.label}`) ?? 0;
        // In doubt nothing is offered about it, and it is being read.
        if (!version.doubt) assert.ok([null, ...real.decisions].slice(least).some((decision) => (decision?.to_state ?? "propuesta") === version.state), `${where}: ${web.slug} ${version.label} says «${version.state}» and there were ${least} decisions`);
        if (version.decisions) assert.deepEqual(version.decisions, real.decisions.filter(({ id }) => version.decisions.some((decision) => decision.id === id)), `${where}: the decisions of ${version.label}`);
      }
      const may = learnt.caps.get(web.slug)?.caps;
      if (may) for (const [key, can] of Object.entries(web.caps)) assert.ok(!can || may[key], `${where}: ${key} was taken away`);
    }
    if (webs.state.admin) assert.deepEqual(laterSettings(webs.state.admin, learnt.settings).revision, webs.state.admin.revision, `${where}: the permissions`);
    const now = offered();
    if (now && !webs.state.place.version) for (const label of entered) assert.ok(now.web.versions.some((version) => version.label === label), `${where}: ${label} was there on coming in, and ${now.version.label} is offered`);
  }
  const enter = (where) => { const from = webs.state.place; webs.open(where); if (where?.web && (where.web !== from.web || !where.version)) entered = there.sites.get(where.web).versions.map((version) => version.label); };
  let named = 0;
  const site = () => one([...there.sites.values()].filter((one) => one.versions.length));
  const acts = {
    opens: () => enter({ web: one(["quick", "slow"]) }), closes: () => webs.open(), looks: () => { const slug = one(["quick", "slow"]); enter({ web: slug, version: one(there.sites.get(slug).versions).label }); }, admin: () => webs.open({ admin: true }),
    again: () => { learnt.gone.clear(); learnt.caps.clear(); entered = webs.state.place.web ? there.sites.get(webs.state.place.web).versions.map((version) => version.label) : []; webs.start(); },
    decides: () => {
      const now = offered(), comment = `Texto ${confirmed.size}`;
      if (!now) return;
      confirmed.set(comment, { web: now.web, labels: labelsOf(now.web.slug), last: now.web.versions[0].label });
      webs.decide(now.web, now.version, now.version.state === "aprobada" ? "descartada" : "aprobada", comment, now.version.state);
    },
    "comes back": () => webs.fresh(), "comes back after long": () => webs.fresh(true),
    uploads: () => { const web = webs.current(); if (web?.caps.can_upload && web.versions && !web.checking) webs.upload(web, { label: `own${++named}`, source: "upload", note: "Lo mío" }, null); },
    "makes a key": () => { const web = webs.current(); if (web?.caps.can_publish) webs.key(web, one(["POST", "DELETE"])); },
    checks: () => {
      const web = webs.current(), version = web?.all?.find((one) => one.sent?.open), [upload] = web?.lost ?? [], [made] = webs.state.lost;
      if (version) webs.check(web, version); else if (upload) webs.checkUpload(web, upload.fields); else if (made) webs.checkNew(made);
    },
    saves: () => { const { admin } = webs.state; if (admin) webs.write("/api/webs/admin", { expected_revision: admin.revision }, "PUT", null).then(({ value }) => value && webs.learnSettings(value)); },
    creates: () => { if (!dice(4)) webs.create({ slug: `own${++named}`, name: `own${named}` }); },
    "somebody decides": () => { const version = one(site().versions), was = there.state(version); there.decide(version, was === "propuesta" ? one(DECIDED) : DECIDED.find((state) => state !== was), "Otra persona"); },
    "somebody uploads": () => there.upload(site()), "somebody saves": () => there.save(),
    // Whoever is in a web learns it from the refusal, and the same answer may bring what was uploaded meanwhile.
    "somebody uploads, and takes away «Subir»": () => { const web = webs.current(), own = web && there.sites.get(web.slug); if (own) { there.upload(own); own.caps.can_upload = false; acts["makes a key"](); } },
    "the rights change": () => { const { caps } = site(), key = one(["can_decide", "can_upload"]); caps[key] = !caps[key]; },
    "a web is closed": () => { if (!dice(6)) there.sites.get("slow").open = false; },
  };
  const names = Object.keys(acts);
  webs.start();
  await settle();
  for (let step = 0; step < steps; step++) {
    const pending = waiting.filter((request) => !request.answer), answered = waiting.filter((request) => request.answer), turn = dice(10);
    if (turn < 4 && answered.length) { const request = one(answered), fails = !dice(5); told.push(`${fails ? "✗" : "✓"}${request.method ?? ""}${request.url}`); await arrive(request, fails); }
    else if (turn < 7 && pending.length) { const request = one(pending); told.push(`→${request.method ?? ""}${request.url}`); serve(request); }
    else { const name = one(names); told.push(name); acts[name](); await settle(); }
    check();
  }
  // It all calms down, and they come in again: what is there is what there is.
  const calm = async () => { for (let i = 0; waiting.length; i++) { assert.ok(i < 300, `run ${run}: it never stops asking`); const [request] = waiting; if (!request.answer) serve(request); await arrive(request, false); check(); } };
  await calm();
  acts.again();
  await settle();
  await calm();
  await settle();
  webs.open();
  enter({ web: "quick" });
  await calm();
  const { versions, decisions } = { versions: webs.current().versions, decisions: webs.chosen().decisions }, real = there.sites.get("quick");
  assert.deepEqual([versions.map(({ label, state }) => [label, state]), decisions, webs.current().checking, webs.chosen().doubt ?? 0], [real.versions.map((version) => [version.label, there.state(version)]), real.versions[0].decisions, null, 0], `run ${run}, at the end`);
  assert.deepEqual([webs.current().caps.can_decide, webs.current().caps.can_upload], [real.caps.can_decide, real.caps.can_upload], `run ${run}, at the end`);
  webs.open({ admin: true });
  await calm();
  assert.deepEqual([webs.state.renewing, webs.state.admin], [false, there.administration()], `run ${run}, at the end`);
}

test("whatever the order of the answers, and whichever fail, nothing goes back to what was there before", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  for (let run = 1; run <= 300; run++) await story(run, 60);
});
