// Inicio, drawn with the kit. What the rows are is in home-model.js, what a person has chosen in home-state.js and what a
// button does in work-actions.js: here there are no requests, no permissions and no rules.
import "./kit.css";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import T from "../public/_frame/v1/es-work.js";
import { flat, laterDays, placeOf, addressOf } from "../public/_frame/v1/home-model.js";
import { clientPageOf } from "../public/_frame/v1/client-id.js";
import PAGES from "../public/_frame/v1/pages.js";
import { needsOf, problemText, wayOut } from "../public/_frame/v1/work-actions.js";
import { longDay, longMoment, shortDay, shortMoment } from "./dates.js";
import { Ask, AskEnd, Button, Icon, Label, LinkButton, Menu } from "./controls.jsx";
import { Done, Empty, Loading } from "./parts.jsx";
import { NewTodo } from "./new-todo.jsx";

const t = T.home, a = T.actions;
const SOURCE_ICON = { tasks: "task", todos: "task", pieces: "piece", reception: "chat", ads: "ads", offers: "signal", notifications: "notice", agents: "agent", clients: "clients", ready: "piece" };
// The first of these a row admits is its button in the list; the panel has them all.
const FIRST = ["done", "review", "classify", "seen", "see", "back", "open", "openPlane"];
const firstOf = (row) => FIRST.find((id) => row.actions.includes(id)) ?? null;
const plain = (event) => !(event.metaKey || event.ctrlKey || event.shiftKey || event.button);
const missingName = (id) => (id === "signals" ? t.missingNames.ads : t.missingNames[id]);

const laterItems = (home, row, needs) => laterDays().map(({ id, until }) => ({ id, label: t.when[id], hint: shortDay(until), needs, run: () => home.act("later", row.key, { until }) }));

/** The button of a row in the list. A decision and a signal open; the rest is done there and then. */
function RowButton({ home, row, view, busy }) {
  if (view === "later") return <Button needs={needsOf("back", row)} disabled={busy} onClick={() => home.act("back", row.key)}>{a.back}</Button>;
  const id = firstOf(row);
  if (!id) return null;
  if (["review", "classify", "see"].includes(id)) return <Button needs={needsOf(id, row)} onClick={() => home.go({ view, open: row.key })}>{a[id]}</Button>;
  if (id === "openPlane" || id === "open") return row.href ? <LinkButton href={row.href} target={row.out ? "_blank" : undefined} rel={row.out ? "noopener" : undefined}>{a.open}</LinkButton> : null;
  return <Button needs={needsOf(id, row)} disabled={busy} onClick={() => home.act(id, row.key)}>{a[id]}</Button>;
}

function Problem({ home, row, problem }) {
  const way = wayOut(problem);
  return (
    <p className="ok-problem" role="alert">
      <span>{problemText(problem)}</span>
      {way === "retry" && <button type="button" onClick={() => home.act(problem.action, row.key, problem.input)}>{T.retry}</button>}
      {way === "check" && <button type="button" onClick={() => home.check(row.key)}>{a.check}</button>}
    </p>
  );
}

function Row({ home, row, view, open }) {
  const state = home.state(), busy = state.busy.has(row.key), problem = state.problems.get(row.key), late = row.urgency === "late", canWait = view !== "later" && row.actions.includes("later");
  const when = view === "later" ? shortDay(row.until) : row.due ? shortDay(row.due) : row.at ? shortMoment(row.at) : "", address = addressOf(location.search, { view, open: row.key });
  return (
    <li className="ok-row" data-key={row.key} data-open={open || undefined} data-busy={busy || undefined} data-new={row.unread || undefined}>
      <span className="ok-row-source" title={t.sources[row.source]}><Icon name={SOURCE_ICON[row.source]} /></span>
      <a className="ok-row-main" href={address || location.pathname} aria-current={open ? "true" : undefined} onClick={(event) => { if (plain(event)) { event.preventDefault(); home.go({ view, open: open ? null : row.key }); } }}>
        <b>{row.title}</b>
        <span className="ok-row-context">{row.context && <span>{row.context}</span>}{when && <span className="ok-row-when-in" data-late={late || undefined}>{when}</span>}</span>
      </a>
      {when && <span className="ok-row-when" data-late={late || undefined} aria-hidden="true">{when}</span>}
      <span className="ok-row-do">
        {canWait && <span className="ok-row-wait"><Menu title={a.later} items={laterItems(home, row, needsOf("later", row))} trigger={(own) => <Button {...own} variant="ghost" icon="later" only label={a.later} disabled={busy} />} /></span>}
        <RowButton home={home} row={row} view={view} busy={busy} />
      </span>
      {problem && !open && <Problem home={home} row={row} problem={problem} />}
    </li>
  );
}


/** What this person can put right about their own account: one line above the list, with where it is done. */
const Notes = ({ notes }) => notes.map(({ id, href }) => <p key={id} className="ok-own-note"><span>{t.notes[id][0]}</span>{href && <a href={href}>{t.notes[id][1]}</a>}</p>);

function List({ home, view, open, notes, clients }) {
  const state = home.state(), lists = home.lists(), [older, setOlder] = useState(false);
  const sources = Object.entries(state.sources), waiting = sources.some(([, source]) => source.kind === "loading"), down = sources.filter(([, source]) => source.kind === "down").map(([id]) => id);
  const rows = (items) => <ul className="ok-rows">{items.map((row) => <Row key={row.key} home={home} row={row} view={view} open={row.key === open} />)}</ul>;
  const empty = !flat(lists, view).length;
  const move = (event) => {
    const step = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 }[event.key];
    if (!step || event.altKey || event.ctrlKey || event.metaKey || !event.target.closest(".ok-row-main")) return;
    const links = [...event.currentTarget.querySelectorAll(".ok-row-main")], next = links[links.indexOf(event.target.closest(".ok-row-main")) + step];
    if (next) { event.preventDefault(); next.focus(); }
  };
  if (!state.together) return <section className="ok-list-area" aria-label={t.views[view]} aria-busy>{view === "mine" && <Notes notes={notes} />}<Loading /></section>;
  return (
    <section className="ok-list-area" aria-label={t.views[view]} aria-busy={waiting} onKeyDown={move}>
      {view === "mine" && <Notes notes={notes} />}
      {down.length > 0 && <p className="ok-problem is-list" role="alert"><span>{t.missing(new Intl.ListFormat("es").format(down.map(missingName)))}</span><button type="button" onClick={() => down.forEach((id) => home.load(id))}>{T.retry}</button></p>}
      {view === "mine" ? lists.mine.map((group) => (
        <section key={group.id} aria-labelledby={`ok-g-${group.id}`}>
          <h2 className="ok-group" id={`ok-g-${group.id}`} data-late={group.id === "late" || undefined}>{t.groups[group.id]} <span>{group.rows.length}</span></h2>
          {rows(group.rows)}
        </section>
      )) : !empty && rows(flat(lists, view))}
      {waiting && empty ? <Loading /> : empty && !down.length && <Empty texts={t.empty[view]} />}
      {/* Where nothing sends rows yet, the page has their clients and not only a sentence. */}
      {view === "mine" && !sources.length && clients.length > 0 && <section aria-labelledby="ok-g-clients"><h2 className="ok-group" id="ok-g-clients">{t.clients} <span>{clients.length}</span></h2><ul className="ok-rows">{clients.map((one) => <li key={one.id} className="ok-client"><a className="ok-row-main" href={clientPageOf(one.id, PAGES.clients)}><b>{one.name}</b></a></li>)}</ul></section>}
      {view === "arrived" && lists.seen.length > 0 && (older
        ? <section aria-labelledby="ok-g-seen"><h2 className="ok-group" id="ok-g-seen">{t.seen} <span>{lists.seen.length}</span></h2>{rows(lists.seen)}</section>
        : <button className="ok-older" type="button" onClick={() => setOlder(true)}>{t.seen} <span>{lists.seen.length}</span></button>)}
      {view === "mine" && sources.map(([id, source]) => source.next && <button key={id} className="ok-older" type="button" onClick={() => home.load(id, true)}>{t.older}</button>)}
    </section>
  );
}

const Facts = ({ items }) => { const known = items.filter(([, value]) => value); return known.length > 0 && <dl className="ok-about">{known.map(([name, value, late]) => <div key={name}><dt>{name}</dt><dd data-late={late || undefined}>{value}</dd></div>)}</dl>; };
const names = (people) => people.map((person) => person.name).join(", ");

function Preview({ row }) {
  if (!row.preview?.src) return null;
  const { src, width, height } = row.preview;
  return <figure className="ok-shot"><img src={src} width={width} height={height} alt={row.name} /><figcaption><span>{row.format}</span><details><summary><Label needs="preview">{t.preview}</Label></summary><p>{T.needs.preview}</p></details></figcaption></figure>;
}

function Changes({ home, row, onDone }) {
  const text = home.draftOf(row.key), field = useRef(null);
  useEffect(() => field.current?.focus({ preventScroll: true }), []);
  return (
    <form className="ok-fill" onSubmit={(event) => { event.preventDefault(); if (text.trim()) home.act("changes", row.key, { text: text.trim() }); else field.current.focus(); }}>
      <label><span>{t.draft}</span><textarea ref={field} rows={4} maxLength={2000} value={text} onChange={(event) => home.draft(row.key, event.target.value)} /></label>
      <p className="ok-fill-note">{t.draftHint}</p>
      <div className="ok-fill-end"><Button onClick={onDone}>{T.cancel}</Button><Button type="submit" variant="primary" needs={needsOf("changes", row)}>{a.changes}</Button></div>
    </form>
  );
}

function Classify({ home, row, clients }) {
  const [client, setClient] = useState("");
  return (
    <form className="ok-fill" onSubmit={(event) => { event.preventDefault(); if (client) home.act("classify", row.key, { client }); }}>
      <fieldset><legend>{t.classify}</legend>{clients.map((one) => <label key={one.id} className="ok-pick"><input type="radio" name="client" value={one.id} checked={client === one.id} onChange={() => setClient(one.id)} /><span>{one.name}</span></label>)}</fieldset>
      <div className="ok-fill-end"><Button type="submit" variant="primary" disabled={!client} needs={needsOf("classify", row)}>{a.classify}</Button></div>
    </form>
  );
}

function Panel({ home, row, view, people, clients }) {
  const state = home.state(), busy = state.busy.has(row.key), problem = state.problems.get(row.key), has = (id) => row.actions.includes(id), top = useRef(null);
  const [asking, setAsking] = useState(false), [writing, setWriting] = useState(() => Boolean(home.draftOf(row.key)));
  useEffect(() => { top.current?.focus({ preventScroll: true }); }, [row.key]);
  const main = view === "later" ? "back" : ["done", "approve", "seen"].find(has), close = () => home.go({ view, open: null });
  const doMain = () => (main === "approve" ? setAsking(true) : home.act(main, row.key));
  const rest = [
    ...(view !== "later" && has("openPlane") && row.href ? [{ id: "plane", label: a.openPlane, icon: "out", href: row.href, out: true }] : []),
    ...(has("assign") ? people.filter((person) => !row.people.some((own) => own.id === person.id)).map((person) => ({ id: "to-" + person.id, label: `${a.assign} a ${person.name}`, icon: "profile", needs: needsOf("assign", row), run: () => home.act("assign", row.key, { person: person.id, people: [person] }) })) : []),
  ];
  return (
    <article className="ok-panel" aria-labelledby="ok-panel-title" onKeyDown={(event) => { if (event.key === "Escape" && !event.defaultPrevented) close(); }}>
      <header className="ok-panel-top">
        <p className="ok-panel-kind"><Icon name={SOURCE_ICON[row.source]} />{t.sources[row.source]}</p>
        <span className="ok-panel-close"><Button variant="ghost" icon="close" only label={T.close} onClick={close} /></span>
      </header>
      <h2 className="ok-panel-title" id="ok-panel-title" ref={top} tabIndex={-1}>{row.title}</h2>
      <div className="ok-panel-do">
        {main && <Button variant="primary" needs={needsOf(main, row)} disabled={busy} onClick={doMain}>{a[main]}</Button>}
        {has("changes") && !writing && <Button needs={needsOf("changes", row)} disabled={busy} onClick={() => setWriting(true)}>{a.changes}</Button>}
        {has("see") && <LinkButton variant="primary" href={row.href}>{a.see}</LinkButton>}
        {has("open") && row.href && <LinkButton href={row.href}>{a.open}</LinkButton>}
        {view !== "later" && has("later") && <Menu title={a.later} items={laterItems(home, row, needsOf("later", row))} align="start" trigger={(own) => <Button {...own} needs={needsOf("later", row)} disabled={busy}>{a.later}</Button>} />}
        {rest.length > 0 && <Menu title={T.more} items={rest} trigger={(own) => <Button {...own} icon="dots" only label={T.more} />} />}
      </div>
      {problem && <Problem home={home} row={row} problem={problem} />}
      {row.blocked && <p className="ok-note">{t.notMine[row.blocked] ?? t.notMine.author}</p>}
      {writing && has("changes") && <Changes home={home} row={row} onDone={() => { home.draft(row.key, ""); setWriting(false); }} />}
      <Preview row={row} />
      {row.source === "pieces" && row.body && <p className="ok-panel-text">{row.body}</p>}
      <Facts items={[
        [t.facts.client, row.client?.name], [t.facts.due, row.due && (row.urgency === "late" ? t.late(longDay(row.due)) : longDay(row.due)), row.urgency === "late"],
        [t.facts.who, row.kind === "work" && (names(row.people) || t.nobody)], [t.facts.author, row.author], [t.facts.since, row.since && longMoment(row.since)],
        [t.facts.from, row.sender], [t.facts.channel, row.source === "reception" && row.channel], [t.facts.received, row.kind === "notice" || row.source === "reception" ? longMoment(row.at) : ""],
      ]} />
      {row.body && row.source !== "pieces" && (row.source === "reception" || row.kind === "notice" ? <blockquote className="ok-said-text">{row.body}</blockquote> : <p className="ok-panel-text">{row.body}</p>)}
      {row.ads?.length > 0 && <ul className="ok-panel-list">{row.ads.map((ad) => <li key={ad}>{ad}</li>)}</ul>}
      {has("classify") && <Classify home={home} row={row} clients={clients} />}
      {row.source === "pieces" && <Ask open={asking} onOpenChange={setAsking} title={t.confirm.title(row.name)} text={t.confirm.text}><AskEnd><Button variant="primary" onClick={() => { setAsking(false); home.act("approve", row.key); }}>{t.confirm.action}</Button></AskEnd></Ask>}
    </article>
  );
}

function Home({ home, data, load, notes }) {
  const state = useSyncExternalStore(home.subscribe, home.state), root = useRef(null), [people, setPeople] = useState([]), [clients, setClients] = useState([]);
  const lists = home.lists(), row = state.open ? home.find(state.open) : null, shown = row && { ...row, ...[...flat(lists, "mine"), ...lists.later].find((one) => one.key === row.key) };
  const loading = Object.values(state.sources).some((source) => source.kind === "loading");
  // Who there is to assign to and which clients there are, once the rows are in sight: only the buttons need them.
  useEffect(() => { if (!state.together) return; load.people().then(setPeople, () => {}); load.clients().then(setClients, () => {}); }, [load, state.together]);
  // After an action the focus goes to the next row, or to the title of the page when none is left.
  useEffect(() => {
    if (!state.focus || state.open) return;
    const next = state.focus.key && root.current?.querySelector(`[data-key="${CSS.escape(state.focus.key)}"] .ok-row-main`);
    (next || document.querySelector(".ok-band-title"))?.focus({ preventScroll: Boolean(!next) });
  }, [state.focus]);
  const left = flat(lists, state.view)?.length ?? 0, side = state.form || shown;
  return (
    <div className="ok-split" data-side={side ? "" : undefined} ref={root}>
      <List home={home} view={state.view} open={state.open} notes={notes} clients={clients} />
      {state.form ? <NewTodo home={home} people={people} clients={clients} send={load.send} me={data.person?.id} /> : shown ? <Panel key={shown.key} home={home} row={shown} view={state.view} people={people} clients={clients} />
        : state.open && !loading ? <article className="ok-panel"><Empty texts={[T.problems.gone, ""]} /><div className="ok-panel-do"><Button onClick={() => home.go({ view: state.view, open: null })}>{T.close}</Button></div></article> : null}
      <div role="status" className="ok-done-place"><Done done={state.done} name={state.done && (a.did[state.done.action] ?? state.done.action)} undo={state.done?.undo && home.undo} dismiss={home.dismiss} left={t.left(left)} /></div>
    </div>
  );
}

export function mountHome(place, { home, data, read, send, notes = [] }) {
  const load = {
    send, people: () => (data.sources?.some((id) => ["tasks", "todos"].includes(id)) ? read("/api/work/v1/people").then((body) => body.people ?? []) : Promise.resolve([])),
    clients: () => read("/api/bff/v1/my-clients").then((body) => (body.clients ?? []).map(({ id, name }) => ({ id, name }))),
  };
  createRoot(place).render(<Home home={home} data={data} load={load} notes={notes} />);
}
export { placeOf };
