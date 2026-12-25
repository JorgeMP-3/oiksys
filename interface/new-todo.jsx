// «Nuevo pendiente»: a short form in the place of the open item. What is half written stays in this tab (home.draft)
// until it is saved, also if the person changes page or the server does not answer.
import { useEffect, useRef, useState } from "react";
import T from "../public/_frame/v1/es-work.js";
import { todoRows } from "../public/_frame/v1/home-model.js";
import { problemOf, problemText } from "../public/_frame/v1/work-actions.js";
import { Button } from "./controls.jsx";

const t = T.todo, KEY = "new-todo";
const blank = (me) => ({ title: "", client_id: "", due: "", assignee_id: me ?? "" });

export function NewTodo({ home, people, clients, send, me }) {
  const [saving, setSaving] = useState(false), [problem, setProblem] = useState(""), title = useRef(null);
  const kept = home.draftOf(KEY), form = { ...blank(me), ...(kept ? JSON.parse(kept) : {}) };
  const change = (name) => (event) => { setProblem(""); home.draft(KEY, JSON.stringify({ ...form, [name]: event.target.value })); };
  const close = () => home.go({ view: home.state().view });
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  async function save(event) {
    event.preventDefault();
    if (!form.title.trim()) { setProblem(t.missing); return title.current.focus(); }
    setSaving(true);
    const answer = await send("/api/work/v1/todos", { title: form.title.trim(), client_id: form.client_id || null, due: form.due || null, assignee_id: form.assignee_id || null }).catch(() => null);
    setSaving(false);
    if (answer?.status !== 201) return setProblem(problemText(answer ? problemOf(answer.status, answer.body) : { kind: "unknown" }));
    const [row] = todoRows({ schema_version: "oiksys-work.v1", items: [answer.body.item] });
    home.draft(KEY, "");
    home.go({ view: "mine" }, { replace: true });
    home.add("todos", row, { action: "saved", title: row.title, needs: "todos", undo: null });
  }
  return (
    <article className="ok-panel" aria-labelledby="ok-new-title" onKeyDown={(event) => { if (event.key === "Escape") close(); }}>
      <header className="ok-panel-top"><h2 className="ok-panel-title" id="ok-new-title">{t.new}</h2><span className="ok-panel-close"><Button variant="ghost" icon="close" only label={T.close} onClick={close} /></span></header>
      <form className="ok-fill" onSubmit={save} noValidate>
        <label><span>{t.title}</span><input ref={title} type="text" maxLength={200} value={form.title} onChange={change("title")} aria-invalid={problem === t.missing || undefined} aria-describedby={problem ? "ok-new-problem" : undefined} enterKeyHint="done" /></label>
        <label><span>{t.client}</span><select value={form.client_id} onChange={change("client_id")}><option value="">{t.none}</option>{clients.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}</select></label>
        <div className="ok-fill-pair">
          <label><span>{t.due}</span><input type="date" value={form.due} onChange={change("due")} /></label>
          <label><span>{t.who}</span><select value={form.assignee_id} onChange={change("assignee_id")}><option value="">{T.home.nobody}</option>{people.map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}</select></label>
        </div>
        {problem && <p className="ok-problem" id="ok-new-problem" role="alert"><span>{problem}</span></p>}
        <div className="ok-fill-end"><Button onClick={close}>{T.cancel}</Button><Button type="submit" variant="primary" needs="todos" disabled={saving}>{t.save}</Button></div>
      </form>
    </article>
  );
}
