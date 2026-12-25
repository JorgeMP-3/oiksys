// Clientes, drawn with the kit: the list with its figures and, beside it, the open client with a block from each
// application. What is read, what is remembered and who may do what is decided before (clients-reads.js,
// clients-state.js): here there are no requests, no permissions and no rules.
import "./kit.css";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import T from "../public/_frame/v1/es-work.js";
import { count, delta, money } from "../public/inicio-anuncios.js";
import { CLIENT_PERIODS, FILTER_MAX } from "../public/_frame/v1/clients-model.js";
import { needsOf, problemText } from "../public/_frame/v1/work-actions.js";
import { shortDay } from "./dates.js";
import { Ask, AskEnd, Button, Icon, Label, Menu } from "./controls.jsx";
import { Done, Empty, Loading } from "./parts.jsx";

const t = T.clients, a = T.actions;
const plain = (event) => !(event.metaKey || event.ctrlKey || event.shiftKey || event.button);
const today = () => new Intl.DateTimeFormat("sv-SE").format(new Date());

/** More leads is good and a higher cost is bad: the word says it as well as the colour. */
function Change({ value, lowerIsBetter = false }) {
  const text = delta(value);
  if (!text) return null;
  const good = value === 0 ? null : (value > 0) !== lowerIsBetter;
  return <span className="ok-change" data-good={good ?? undefined}>{text}{good != null && <span className="ok-sr"> {good ? t.better : t.worse}</span>}</span>;
}
/** What is not known is a dash, never a zero. */
const Value = ({ children }) => (children == null || children === "—" ? <><span aria-hidden="true">—</span><span className="ok-sr">{t.crm.unknown}</span></> : children);

/** «Cifras simuladas»: said beside every invented figure, and why when it is pressed. */
const Simulated = ({ app }) => <details className="ok-simulated"><summary><Label needs="simulated">{t.simulated}</Label></summary><p>{t.simulatedAbout(app)}</p></details>;

function Client({ clients, one, open, figures, todos }) {
  const own = figures?.of.get(one.id), shown = own?.kind === "ready" ? own.figures : null, next = todos?.[0];
  return (
    <li className="ok-client" data-key={one.id} data-open={open || undefined}>
      <a className="ok-row-main" href={clients.href(one.id)} aria-current={open ? "true" : undefined} onClick={(event) => { if (plain(event)) { event.preventDefault(); clients.open(one.id); } }}>
        <b>{one.name}</b>
        {figures && figures.kind === "ready" && !shown ? <span className="ok-client-next">{own ? t.figuresFailed : t.noFigures}</span> : figures && <>
          <span className="ok-client-n"><i>{t.cols.spend} </i><Value>{shown && money(shown.spend, shown.currency)}</Value></span>
          <span className="ok-client-n is-leads"><i>{t.cols.leads} </i><Value>{shown && count(shown.leads)}</Value><em aria-hidden="true"> leads</em></span>
          <span className="ok-client-n is-cpl"><i>{t.cols.cpl} </i><Value>{shown && shown.cpl != null ? money(shown.cpl, shown.currency) : null}</Value></span>
          <span className="ok-client-n is-change"><i>{t.cols.change} </i>{shown && <Change value={shown.change.leads} />}</span>
        </>}
        {todos && <span className="ok-client-next">{next ? <><i>{t.yours}: </i>{next.title}{next.due && <span data-late={next.due < today() || undefined}> · {shortDay(next.due)}</span>}</> : t.nothingYours}</span>}
      </a>
    </li>
  );
}

function List({ clients, blocks, manages }) {
  const state = clients.state(), { list, figures } = state, shown = clients.shown(), open = state.chosen.id, ads = blocks.find((block) => block.id === "ads"), columns = ads && ["ready", "loading"].includes(figures.kind);
  const move = (event) => {
    const step = { ArrowDown: 1, j: 1, ArrowUp: -1, k: -1 }[event.key], own = event.target.closest(".ok-row-main");
    if (!step || !own || event.altKey || event.ctrlKey || event.metaKey) return;
    const links = [...event.currentTarget.querySelectorAll(".ok-row-main")], next = links[links.indexOf(own) + step];
    if (next) { event.preventDefault(); next.focus(); }
  };
  if (list.kind === "loading") return <section className="ok-list-area" aria-busy="true"><Loading /></section>;
  if (list.kind !== "ready") return <section className="ok-list-area"><Empty texts={list.kind === "denied" ? t.denied : list.kind === "ended" ? [T.problems.session, ""] : t.down}>{list.kind === "down" && <Button onClick={clients.start}>{T.retry}</Button>}</Empty></section>;
  return (
    <section className="ok-list-area" aria-label={T.titles.clients} onKeyDown={move} data-figures={columns || undefined}>
      {list.clients.length > 4 && <p className="ok-filter"><label><span className="ok-sr">{t.filter}</span><input type="search" value={state.filter} maxLength={FILTER_MAX} placeholder={t.filter} autoComplete="off" spellCheck={false} onChange={(event) => clients.filter(event.target.value)} /></label></p>}
      {list.missing && <p className="ok-list-note">{t.missing[list.missing]}</p>}
      {figures.kind === "down" && <p className="ok-list-note">{t.figuresDown}</p>}
      {columns && shown.length > 0 && <div className="ok-client-head" aria-hidden="true"><span>{t.cols.client}</span><span>{t.cols.spend}</span><span>{t.cols.leads}</span><span>{t.cols.cpl}</span><span>{t.cols.change}</span></div>}
      <ul className="ok-rows">{shown.map((one) => <Client key={one.id} clients={clients} one={one} open={one.id === open} figures={columns ? figures : null} todos={state.todos.kind === "ready" ? clients.todosOf(one.id) : null} />)}</ul>
      {!shown.length && (list.clients.length ? <p className="ok-list-note" role="status">{t.noMatch}</p> : <Empty texts={manages ? t.emptyNew : t.empty} />)}
      {columns && shown.length > 0 && <div className="ok-list-foot"><span>{t.figures}</span>{ads.simulated && <Simulated app={ads.label} />}</div>}
    </section>
  );
}

const Figures = ({ items }) => <dl className="ok-figures">{items.map(([name, value, change]) => <div key={name}><dt>{name}</dt><dd><Value>{value}</Value>{change}</dd></div>)}</dl>;
const Quiet = ({ children }) => <p className="ok-quiet">{children}</p>;

const Ads = ({ answer }) => (answer.kind === "empty" ? <Quiet>{t.ads.empty}</Quiet> : <>
  <Figures items={[
    [t.ads.leads, count(answer.figures.leads), <Change key="c" value={answer.figures.change.leads} />],
    [t.ads.spend, money(answer.figures.spend, answer.figures.currency), answer.figures.change.spend == null ? null : <span key="c" className="ok-change">{delta(answer.figures.change.spend)}</span>],
    [t.ads.cpl, answer.figures.cpl == null ? null : money(answer.figures.cpl, answer.figures.currency), <Change key="c" value={answer.figures.change.cpl} lowerIsBetter />],
  ]} />
  {answer.figures.otherGroups > 0 && <Quiet>{t.ads.otherGroups}</Quiet>}
</>);

function Crm({ answer, costs }) {
  if (answer.kind === "why") return <Quiet>{t.crm.why[answer.status]}</Quiet>;
  if (answer.kind === "empty") return <Quiet>{t.crm.empty}</Quiet>;
  const cost = costs(answer);
  return (
    <>
      <div className="ok-scroll"><table className="ok-sources">
        <thead><tr>{[t.crm.source, t.crm.leads, t.crm.appointments, t.crm.sales, ...(cost ? [t.crm.cpl, t.crm.cpa, t.crm.cps] : [])].map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
        <tbody>{answer.sources.map((source, i) => (
          <tr key={i}><th scope="row">{source.name ?? t.crm.unnamed}{!source.complete && <small>{t.crm.incomplete}</small>}</th>
            {[source.leads, source.appointments, source.sales].map((n, at) => <td key={at}><Value>{n == null ? null : count(n)}</Value></td>)}
            {cost?.rows[i].map((n, at) => <td key={at}><Value>{n == null ? null : money(n, cost.currency)}</Value></td>)}
          </tr>))}</tbody>
      </table></div>
      {answer.sources.length > 1 && <Quiet>{t.crm.apart}</Quiet>}
    </>
  );
}
const Plan = ({ answer }) => (answer.kind === "empty" ? <Quiet>{t.plan.empty}</Quiet> : <Figures items={[[t.plan.pieces, count(answer.pieces)], [t.plan.published, count(answer.published)], [t.plan.alerts, count(answer.alerts)]]} />);

const Pieces = ({ name, part }) => part && (
  <div><h4>{name}</h4>{part.items.length ? <ul>{part.items.map((item, i) => <li key={i}>{item.href ? <a href={item.href} target="_blank" rel="noopener">{item.name}<Icon name="out" /></a> : item.name}</li>)}{(part.extra > 0) && <li className="ok-quiet">{t.studio.more(part.extra)}</li>}</ul> : <Quiet>{t.studio.none}</Quiet>}</div>
);
const Studio = ({ answer }) => (answer.kind === "empty" ? <Quiet>{t.studio.empty}</Quiet> : <div className="ok-pieces"><Pieces name={t.studio.review} part={answer.review} /><Pieces name={t.studio.pending} part={answer.pending} /></div>);
const Webs = ({ answer, href }) => (answer.kind === "empty" ? <Quiet>{t.webs.empty}</Quiet> : <ul className="ok-links">{answer.webs.map((web) => <li key={web.slug}><a href={`${href}?web=${encodeURIComponent(web.slug)}`}>{web.name}</a></li>)}</ul>);

/** The to-dos of this client, of everybody: one line to add another without leaving the page. */
function Todos({ clients, answer, me }) {
  const state = clients.state(), [text, setText] = useState(""), [problem, setProblem] = useState(null), field = useRef(null);
  async function add(event) {
    event.preventDefault();
    if (!text.trim()) return field.current.focus();
    const why = await clients.add(text.trim(), me);
    setProblem(why);
    if (!why) setText("");
    field.current?.focus();
  }
  return (
    <>
      {answer.kind === "empty" ? <Quiet>{t.todos.empty}</Quiet> : <ul className="ok-todos">{answer.rows.map((row) => {
        const why = state.problems.get(row.key), who = row.people[0];
        return (
          <li key={row.key} data-busy={state.busy.has(row.key) || undefined}>
            <span><b>{row.title}</b><small>{[who && (who.id === me ? t.todos.mine : who.name), row.due && shortDay(row.due)].filter(Boolean).map((part, i) => <span key={i} data-late={(part !== who?.name && row.due && row.due < today() && i > 0) || undefined}>{part}</span>)}</small></span>
            {row.actions.includes("done") && <Button needs={needsOf("done", row)} disabled={state.busy.has(row.key)} onClick={() => clients.finish(row)}>{a.done}</Button>}
            {why && <p className="ok-problem" role="alert">{problemText(why)}</p>}
          </li>);
      })}</ul>}
      <form className="ok-add" onSubmit={add}>
        <label><span className="ok-sr">{t.todos.add}</span><input ref={field} type="text" maxLength={200} value={text} placeholder={t.todos.add} onChange={(event) => { setText(event.target.value); setProblem(null); }} enterKeyHint="done" /></label>
        {text.trim() && <Button type="submit" needs="todos">{t.todos.save}</Button>}
      </form>
      {problem && <p className="ok-problem" role="alert">{problemText(problem)}</p>}
    </>
  );
}

/** A block of the client: which application it comes from, what it says, and the way in. It loads alone and fails alone. */
function Block({ clients, block, one, data, costs }) {
  const answer = clients.answer(block.id), tool = block.id.startsWith("tool:"), about = tool && data.catalogue?.flatMap((group) => group.items).find((item) => item.id === block.id)?.about;
  if (["studio", "plan", "webs"].includes(block.id) && !one.plane) return null;
  // Nothing of it is this person's: the block is not there, as one that they do not have.
  if (["omit", "ended", "link"].includes(answer?.kind)) return null;
  const Shown = { ads: Ads, crm: Crm, plan: Plan, studio: Studio, webs: Webs, todos: Todos }[block.id], ready = answer && !["loading", "down", "big"].includes(answer.kind);
  const href = block.href && (["ads", "crm"].includes(block.id) ? `${block.href}?cliente=${encodeURIComponent(one.id)}` : block.href), name = block.id === "plan" && answer?.month ? t.plan.name(answer.month) : block.label;
  return (
    <section className="ok-block-of" data-block={block.id} aria-labelledby={`ok-b-${block.id}`} aria-busy={answer?.kind === "loading" || undefined}>
      <header><h3 id={`ok-b-${block.id}`}>{name}</h3>{ready && "dates" in answer && <span>{answer.dates ?? t.noDates}</span>}{block.simulated && ready && <Simulated app={block.label} />}
        {href && <a href={href} aria-label={t.open(block.label)}>{T.actions.open}</a>}</header>
      {tool ? <>{about && <p>{about}</p>}<details className="ok-simulated"><summary><Label needs="toolClient">{T.needs.toolAlone}</Label></summary><p>{T.needs.toolClient}</p></details></>
        : !answer || answer.kind === "loading" ? <div className="ok-block-wait" aria-hidden="true"><i /><i /></div>
        : answer.kind === "big" ? <Quiet>{t.plan.big}</Quiet>
        : answer.kind === "down" ? <p className="ok-problem" role="alert"><span>{t.blockDown(block.label)}</span><button type="button" onClick={() => clients.retry(block.id)}>{T.retry}</button></p>
        : <Shown answer={answer} clients={clients} me={data.person?.id} href={block.href} costs={(crm) => costs(crm, clients.answer("ads"))} />}
    </section>
  );
}

function Page({ clients, one, blocks, data, costs, manages }) {
  const top = useRef(null), state = clients.state(), periodic = blocks.some((block) => ["ads", "crm"].includes(block.id));
  useEffect(() => { top.current?.focus({ preventScroll: true }); top.current?.closest(".ok-panel")?.scrollTo?.(0, 0); }, [one.id]);
  const items = [{ id: "rename", label: t.rename, run: () => clients.ask("rename") }, { id: "archive", label: t.archive, run: () => clients.ask("archive") }];
  return (
    <article className="ok-panel is-client" aria-labelledby="ok-client-title" onKeyDown={(event) => { if (event.key === "Escape" && !event.defaultPrevented && !/^(INPUT|SELECT)$/.test(event.target.tagName)) clients.open(null); }}>
      <header className="ok-client-top">
        <h2 className="ok-panel-title" id="ok-client-title" ref={top} tabIndex={-1}>{one.name}</h2>
        {manages && <Menu title={T.more} items={items} trigger={(own) => <Button {...own} variant="ghost" icon="dots" only label={T.more} />} />}
        <span className="ok-panel-close"><Button variant="ghost" icon="close" only label={T.close} onClick={() => clients.open(null)} /></span>
      </header>
      {periodic && <p className="ok-period"><label><span className="ok-sr">{t.choose}</span><select value={state.period.key} onChange={(event) => clients.choosePeriod(event.target.value)}>{CLIENT_PERIODS.map((key) => <option key={key} value={key}>{t.periods[key]}</option>)}</select></label></p>}
      <div className="ok-blocks">{blocks.map((block) => <Block key={block.id} clients={clients} block={block} one={one} data={data} costs={costs} />)}</div>
      {blocks.some((block) => ["studio", "plan", "webs"].includes(block.id)) && !one.plane && <Quiet>{data.notes?.includes("connect_plane") ? t.link : t.noPlane}</Quiet>}
    </article>
  );
}

const formProblem = (problem) => (problem.kind === "changed" && problem.name ? t.form.changed(problem.name) : t.form[problem.kind] && typeof t.form[problem.kind] === "string" ? t.form[problem.kind] : problemText(problem));
/** Creating, renaming and archiving ask in the same place. What is written stays there until it is saved. */
function Form({ clients, one }) {
  const { form } = clients.state(), last = useRef(form), field = useRef(null), shown = form ?? last.current;
  useEffect(() => { if (form) last.current = form; });
  useEffect(() => { if (form?.problem && form.kind !== "archive") field.current?.focus(); }, [form?.problem]);
  if (!shown) return null;
  const archive = shown.kind === "archive", waiting = shown.saving || (shown.kind !== "create" && shown.version == null && !shown.problem);
  const submit = (event) => { event.preventDefault(); clients.save(); }, change = (event) => clients.type(event.target.value);
  const why = shown.problem && <p className="ok-problem" id="ok-form-problem" role="alert"><span>{formProblem(shown.problem)}</span></p>;
  return (
    <Ask open={Boolean(form)} onOpenChange={(open) => { if (!open) clients.closeForm(); }} title={archive ? t.form.archive(one?.name ?? "") : shown.kind === "create" ? t.new : t.rename} text={archive ? t.form.archiveAbout : ""}>
      <form className="ok-fill" onSubmit={submit} noValidate>
        {!archive && <label><span>{t.form.name}</span><input ref={field} type="text" maxLength={200} value={shown.name} onChange={change} aria-invalid={Boolean(shown.problem) || undefined} aria-describedby={shown.problem ? "ok-form-problem" : undefined} autoComplete="off" enterKeyHint="done" /></label>}
        {why}
        <AskEnd><Button type="submit" variant="primary" disabled={waiting}>{archive ? t.archive : shown.kind === "create" ? t.form.create : t.form.save}</Button></AskEnd>
      </form>
    </Ask>
  );
}

function Clients({ clients, blocks, data, costs, manages }) {
  const state = useSyncExternalStore(clients.subscribe, clients.state), root = useRef(null), one = clients.client(), { list, chosen, done } = state;
  // Whoever closes a client goes back to it in the list.
  useEffect(() => {
    if (!state.focus || chosen.id) return;
    (root.current?.querySelector(`[data-key="${CSS.escape(state.focus.key ?? "")}"] .ok-row-main`) || document.querySelector(".ok-band-title"))?.focus({ preventScroll: true });
  }, [state.focus]);
  const side = chosen.kind !== "list" && list.kind !== "loading";
  return (
    <div className="ok-split is-clients" data-side={side ? "" : undefined} ref={root}>
      <List clients={clients} blocks={blocks} manages={manages} />
      {side && (one ? <Page clients={clients} one={one} blocks={blocks} data={data} costs={costs} manages={manages} />
        : list.kind === "ready" && <article className="ok-panel"><Empty texts={t.unknown}><Button onClick={() => clients.open(null)}>{t.list}</Button></Empty></article>)}
      <Form clients={clients} one={one} />
      <div role="status" className="ok-done-place"><Done done={done} name={done && (t.did[done.action] ?? a.did[done.action])} undo={(done?.undo || done?.todo) && clients.undo} dismiss={clients.dismiss} /></div>
    </div>
  );
}

export function mountClients(place, props) { createRoot(place).render(<Clients {...props} />); }
