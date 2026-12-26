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
  // Who has been in Peticiones since the first day, and the requests whose answer has been seen by whoever asked.
  const visited = new Set(), reached = new Set();

  /** The strip, in the place of the one of the proposal. Who one is comes from the session, never from the address. */
  function strip(html, { person }) {
    const key = Object.keys(people).find(one => people[one].id === person.id);
    const about = key ? t.of(areas[people[key].area].name) : person.role ?? "";
    return html.replace("</head>", `<link rel="stylesheet" href="${root}guide.css">\n<script type="module" src="${root}guide.js"></script>\n</head>`)
      .replace(/<div class="ok-frame">|<main data-ok-frame\b/, start => `<aside class="rq-strip" data-rq-guide="${root}" aria-label="${esc(t.region)}">
<p>${esc(t.you)} <b>${esc(person.name)}</b><span>, ${esc(about)}</span></p><div data-rq-next></div><button type="button" data-rq-open aria-expanded="false">${esc(t.open)}</button>
</aside>\n${start}`);
  }

  const rowOf = board => board.follow(change.id, one => one.to === change.to && one.requester.person_id === team.ids[who.ask] && one.kind === "question" && one.client_id === board.client);
  const isDecided = row => Boolean(row?.answer) && ["answered", "closed"].includes(row.state);

  /** Whoever asks has an agent, and it starts the story while it can work. If not, why it cannot, or null without an agent. */
  function writer({ asker } = {}) {
    const { state = null, code = null } = asker ?? {};
    const why = !state ? null : code === "agent_off" ? "off" : code === "daily_limit" ? "spent" : state === "account_limit" ? state : null;
    return { can: Boolean(state) && !why, busy: code === "busy", why };
  }

  function story(board, desk) {
    const row = rowOf(board), decided = isDecided(row), { can, busy, why } = writer(desk ?? undefined);
    // Where no agent is going to prepare it, whoever is responsible answers by hand. A real one takes some seconds to notice.
    const { state } = desk?.agents.find(one => one.area === change.to) ?? {}, fresh = Boolean(row) && Date.now() - Date.parse(row.updated_at ?? row.created_at) < NOTICE;
    const byHand = Boolean(row) && row.state === "open" && !(state === "busy" || (state === "ready" && fresh));
    // A real agent closes what it asked and then tells its person the answer. That step is over when it has said it and its person has been there.
    const tells = Boolean(row?.requester.agent) && (row.state === "closed" ? row.closed_by?.agent
      : row.state === "answered" && desk?.acted === false && (desk.asker.state === "busy" || (desk.asker.state === "ready" && fresh)));
    const done = { ask: Boolean(row), draft: Boolean(row) && row.state !== "open", decide: decided, close: row?.state === "closed" && (!tells || (reached.has(row.id) && desk?.asker.request_id !== row.id)),
      told: decided && !board.notified(row.id, team.ids[who.told]), apart: visited.has(who.apart) };
    const now = ORDER.find(id => !done[id] && !(id === "draft" && byHand)) ?? null;
    return { row, done, now, byHand, tells, why, same: decided && Boolean(row.confirms), asks: row ? row.requester.agent : can,
      working: now === "draft" || (now === "ask" && busy) || (now === "close" && tells && reached.has(row.id)) };
  }

  return {
    strip,
    visit(key, board) {
      visited.add(key);
      const row = key === who.close ? rowOf(board) : null;
      if (isDecided(row)) reached.add(row.id);
    },
    restart() { visited.clear(); reached.clear(); },
    /** What the guide draws. `agent` is only there when it can be switched. Nothing here depends on what one may see: it is the story, and it is the same for everybody. */
    read(board, desk, me) {
      const { done, now, byHand, same, tells, why, asks, working } = story(board, desk), agent = areas[change.from].agent;
      const text = { ask: asks ? guide.steps.write : [why && t.cannot[why], guide.steps.ask].filter(Boolean).join(" "), decide: byHand ? t.asked : null, close: tells ? t.tells : null, told: same ? t.same : null };
      return { me, name: guide.company, intro: guide.intro, acted: desk ? desk.acted : null, other,
        people: Object.entries(people).map(([key, { name, area }]) => ({ key, name, area: areas[area].name })),
        steps: ORDER.map(id => ({ id, who: who[id] ?? null, name: who[id] ? first(who[id]) : areas[change.to].agent, text: text[id] ?? guide.steps[id], done: done[id], now: id === now,
          // Whose agent does this step for its person, and whether somebody is on it: then there is nothing to press.
          agent: (id === "ask" && asks) || (id === "close" && tells) ? agent : null, working: id === now && working })),
        agent: desk?.set ? { area: change.to, name: areas[change.to].agent, mode: { off: "off", spent: "spent" }[desk.agents.find(one => one.area === change.to)?.state] ?? "on" } : null, order: { subject: order.subject, text: order.text }, writer: first(who.ask) };
    },
    /** Where each step is done, as whom. The address is asked for when it is pressed, so the page never carries an identifier. */
    step(id, board, desk) {
      const { row, tells } = story(board, desk), at = (key, query = {}) => root + "?" + new URLSearchParams({ rol: key, ...query });
      switch (id) {
        case "ask": return at(who.ask, { item: row?.id ?? change.id, ...(row ? {} : { ver: "respondidas" }) });
        case "decide": return at(who.decide, row ? { item: row.id } : {});
        case "close": return at(who.close, tells ? { ver: "agente" } : row ? { item: row.id } : {});
        case "told": return "/next/?" + new URLSearchParams({ rol: who.told, ver: "llegado" });
        case "apart": return at(who.apart, { ver: "respondidas" });
        case "write": return at(who.ask, { ver: "agente", escribir: row ? "1" : "ejemplo" });
        case "order": return at(who.ask, { nueva: "orden" });
        default: return null;
      }
    },
  };
}
