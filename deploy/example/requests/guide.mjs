// The guide of the demonstration: who one is, what comes next in the story and what is real. It takes the place of the
// strip of the proposal, over a page already written; Peticiones knows nothing about it, and without the demonstration
// this file and public/guide.* are deleted.
import T from "./public/texts.js";

const t = T.guide;
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const NOTICE = 25_000;
const ORDER = ["ask", "draft", "decide", "close", "told", "apart"];

/** @param {{ config: object, team: object, root: string, other: string | null }} o */
export function storyGuide({ config: { areas, people, change, guide, order }, team, root, other = null }) {
  const lead = area => areas[area].lead, who = { ask: lead(change.from), decide: lead(change.to), close: lead(change.from), told: change.previousRequester, apart: Object.keys(people).find(key => people[key].only) };
  const first = key => people[key].name.split(" ")[0];
  // Who has been in Peticiones since the first day, the turns whose words the page of whoever asked has been given, and
  // the requests that a real agent closed for them, with how they found out.
  const visited = new Set(), given = new Set(), learnt = new Map();

  /** The strip, in the place of the one of the proposal. Who one is comes from the session, never from the address. */
  function strip(html, { person }) {
    const key = Object.keys(people).find(one => people[one].id === person.id);
    const about = key ? t.of(areas[people[key].area].name) : person.role ?? "";
    return html.replace("</head>", `<link rel="stylesheet" href="${root}guide.css">\n<script type="module" src="${root}guide.js"></script>\n</head>`)
      .replace(/<div class="ok-frame">|<main data-ok-frame\b/, start => `<aside class="rq-strip" data-rq-guide="${root}" aria-label="${esc(t.region)}">
<p>${esc(t.you)} <b>${esc(person.name)}</b><span>, ${esc(about)}</span></p><div data-rq-next></div><button type="button" data-rq-open aria-expanded="false">${esc(t.open)}</button>
</aside>\n${start}`);
  }

  // The request that began the story, to its end, whatever is decided about it. Their agent may ask without citing the saved answer.
  const rowOf = board => board.first(one => one.to === change.to && one.requester.person_id === team.ids[who.ask] && one.kind === "question" && one.client_id === board.client
    && (one.requester.agent || one.previous_id === change.id));
  const isFresh = row => Date.now() - Date.parse(row.updated_at ?? row.created_at) < NOTICE;
  const isDecided = row => Boolean(row?.answer) && ["answered", "closed"].includes(row.state);

  /** Whoever asks has an agent, and it starts the story while it can work. If not, why it cannot, or null without an agent. */
  function writer({ asker } = {}) {
    const { state = null, code = null } = asker ?? {};
    const why = !state ? null : code === "agent_off" ? "off" : code === "daily_limit" ? "spent" : state === "account_limit" ? state : null;
    return { can: Boolean(state) && !why, busy: code === "busy", why };
  }

  /** The turn in which the agent of whoever asked tells them the answer. The page gives the last one first. */
  const telling = (row, desk) => desk?.asker.turns.find(one => (one.kind === "answered" && one.request_id === row.id)
    || one.steps.some(step => step.action === "close" && step.ok && step.request_id === row.id));

  /**
   * A real agent closes what it asked and then tells its person: `telling` until it ends, `told` when its words are there
   * to be read and `untold` when it ended without them. Null when it is the person who closes the request.
   */
  function ending(row, desk) {
    if (!row?.requester.agent) return null;
    if (row.state === "answered") {
      const { state } = desk?.asker ?? {};
      return desk?.acted === false && (state === "busy" || (state === "ready" && isFresh(row))) ? "telling" : null;
    }
    if (row.state !== "closed" || !row.closed_by?.agent) return null;
    if (learnt.has(row.id)) return learnt.get(row.id);
    const turn = telling(row, desk);
    return ["waiting", "working"].includes(turn?.state) ? "telling" : turn?.state === "done" && turn.answer ? "told" : "untold";
  }

  /** Whoever asked has it in front: the words of their agent or, when it never said them, the request itself. */
  function look(row, desk, { ver, item }) {
    const how = ending(row, desk);
    if (how === "told" ? ver === "agente" && !item && given.has(telling(row, desk)?.id) : how === "untold" && item === row.id) learnt.set(row.id, how);
  }

  function story(board, desk) {
    const row = rowOf(board), decided = isDecided(row), { can, busy, why } = writer(desk ?? undefined);
    // Where no agent is going to prepare it, whoever is responsible answers by hand. A real one takes some seconds to notice.
    const { state } = desk?.agents.find(one => one.area === change.to) ?? {}, how = ending(row, desk);
    const byHand = Boolean(row) && row.state === "open" && !(state === "busy" || (state === "ready" && isFresh(row)));
    // What did not happen is not ticked: an answer that a person wrote, or one that takes the place of none, so nobody is told.
    const replaced = decided && Boolean(row.replaces), skipped = { draft: !row?.draft && (byHand || decided), told: decided && !replaced };
    const done = { ask: Boolean(row), draft: Boolean(row?.draft), decide: decided, close: row?.state === "closed" && (!how || learnt.has(row.id)),
      told: replaced && !board.notified(row.id, team.ids[who.told]), apart: visited.has(who.apart) };
    const now = ORDER.find(id => !done[id] && !skipped[id]) ?? null;
    return { row, done, now, skipped, how, why, writes: can && !busy, asks: row ? row.requester.agent : can, working: now === "draft" || (now === "ask" && busy) };
  }

  return {
    strip,
    visit: key => { visited.add(key); },
    begun: board => Boolean(rowOf(board)),
    /** What the page of one's own agent has just been given. */
    give(key, turns) { if (key === who.close) for (const one of turns) if (one.state === "done") given.add(one.id); },
    restart() { visited.clear(); given.clear(); learnt.clear(); },
    /** What the guide draws. `agent` is only there when it can be switched. Nothing here depends on what one may see: it is the story, and it is the same for everybody. `at`: what they have open. */
    read(board, desk, me, at = {}) {
      if (me === who.close) look(rowOf(board), desk, at);
      const { done, now, skipped, how, why, writes, asks, working } = story(board, desk), agent = areas[change.from].agent;
      const text = { ask: asks ? guide.steps.write : [why && t.cannot[why], guide.steps.ask].filter(Boolean).join(" "), draft: skipped.draft ? t.instead(first(who.decide)) : null,
        decide: skipped.draft ? t.asked : null, close: how && t[how === "untold" ? "untold" : "tells"], told: skipped.told ? t.same : null };
      // Whoever is already where their agent is going to say it only has to wait.
      const waits = now === "close" && how === "telling" && me === who.close && at.ver === "agente" && !at.item;
      return { me, name: guide.company, intro: guide.intro, acted: desk ? desk.acted : null, other,
        people: Object.entries(people).map(([key, { name, area }]) => ({ key, name, area: areas[area].name })),
        steps: ORDER.map(id => ({ id, who: who[id] ?? null, name: who[id] ? first(who[id]) : areas[change.to].agent, text: text[id] ?? guide.steps[id], done: done[id], now: id === now, skipped: skipped[id] === true,
          // Whose agent does this step for its person, and whether somebody is on it: then there is nothing to press.
          agent: (id === "ask" && asks) || (id === "close" && how) ? agent : null, working: id === now && (working || waits) })),
        agent: desk?.set ? { area: change.to, name: areas[change.to].agent, mode: { off: "off", spent: "spent" }[desk.agents.find(one => one.area === change.to)?.state] ?? "on" } : null, order: { subject: order.subject, text: order.text }, writer: writes ? first(who.ask) : null };
    },
    /** Where each step is done, as whom. The address is asked for when it is pressed, so the page never carries an identifier. */
    step(id, board, desk) {
      const { row, how } = story(board, desk), at = (key, query = {}) => root + "?" + new URLSearchParams({ rol: key, ...query });
      switch (id) {
        case "ask": return at(who.ask, { item: row?.id ?? change.id, ...(row ? {} : { ver: "respondidas" }) });
        case "decide": return at(who.decide, row ? { item: row.id } : {});
        case "close": return at(who.close, how && how !== "untold" ? { ver: "agente" } : row ? { item: row.id } : {});
        case "told": return "/next/?" + new URLSearchParams({ rol: who.told, ver: "llegado" });
        case "apart": return at(who.apart, { ver: "respondidas" });
        case "write": return at(who.ask, { ver: "agente", escribir: "1" });
        case "order": return at(who.ask, { nueva: "orden" });
        default: return null;
      }
    },
  };
}
