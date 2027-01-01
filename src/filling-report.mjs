// What `oiksys fill` and `oiksys invite` say, from the plan of src/filling.mjs. It is read in a terminal: nothing that a file brings can move the
// cursor there or hide a word, and every name is whole, because the yes is for what is read here.
import { UNSEEN } from "./characters.mjs";
import T, { and, COLUMNS } from "./filling.es.mjs";

const plain = (text) => String(text ?? "").replace(UNSEEN, "�").replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, "�");
/** What somebody wrote and is wrong: enough of it to find it. */
const quoted = (word) => { const signs = [...plain(word)]; return `«${signs.length > 60 ? signs.slice(0, 60).join("") + "…" : signs.join("")}»`; };
const wordsOf = ({ name, phone, email }) => [name, phone, email].filter(Boolean).map(plain).join(", ");
/** A client of the line of a person, so that it is known which one it is. */
const calledOf = ({ name, line, id, twin, unlisted }) => id && twin && line ? T.which.line(plain(name), line) : unlisted ? T.which.unlisted(plain(name)) : plain(name);
/** One that a person has now, beside the ones that the list gives them. */
const nowOf = (one, scope) => one.archived ? T.which.archived(plain(one.name)) : one.twin && (scope === "*" || !scope.some(({ id }) => id === one.id)) ? T.which.another(plain(one.name)) : plain(one.name);
const inOrder = (scope, called) => scope === "*" ? T.scope.all : scope.length ? T.scope.some(scope.map(called).sort((a, b) => a.localeCompare(b, "es"))) : T.scope.none;
/** By which clients they are, in any order: two can have the same name. One that the list brings is in nobody's yet. */
const sameScope = (a, b) => a === "*" || b === "*" ? a === b : a.length === b.length && a.every((one) => one.id && b.some(({ id }) => id === one.id));

export function reporter({ roles, files }) {
  const roleOf = (id) => plain(roles.find((role) => role.id === id)?.label ?? T.noRole), allowed = and(["member", "client"].filter((id) => roles.some((role) => role.id === id)).map(roleOf));
  const at = (line, words) => `  ${T.line(line).padEnd(10)} ${words}`, block = (title, lines) => lines.length ? [title, ...lines] : [];
  function wrong({ list, line, code, word, of, other }) {
    const needed = COLUMNS[list], columns = and(Object.values(needed).map(([name]) => name));
    const say = T.problems[code], text = typeof say === "string" ? say : code === "column" || code === "no_headings" ? say(quoted(word), columns) : code.startsWith("role") ? say(quoted(word), allowed)
      : code === "client" ? say(quoted(word), other && quoted(other)) : say(quoted(word), of, other && quoted(other));
    return `  ${plain(files[list])}, ${T.line(line)}: ${text}${text.endsWith("?") ? "" : "."}`;
  }
  const sees = ({ role, scope, byRole }) => role === "client" ? T.guest : scope === "*" ? T.seesAll : scope.length ? T.sees(scope.map(calledOf))
    : byRole === "*" ? T.seesRole(T.scope.all) : byRole?.length ? T.seesRole(T.scope.some(byRole.map(plain))) : T.seesNone;
  /** What is not as the list says, of a client and of a person that are there. */
  const clientDiffers = ({ contact, there }) => [there.renamed && T.renamed(plain(there.renamed)), there.archived ? T.archived : there.differs && T.contact(wordsOf(contact)), there.unlinked && T.unlinked].filter(Boolean);
  function personDiffers({ name, role, scope, there }) {
    const now = there.owner ? T.owner : roleOf(there.role), different = [["name", plain(name), plain(there.name)], ["role", roleOf(role), now],
      ...(role === "member" && there.role === "member" && !sameScope(scope, there.scope) ? [["clients", inOrder(scope, calledOf), inOrder(there.scope, (one) => nowOf(one, scope))]] : [])].filter(([, listed, has]) => listed !== has);
    return [there.out && there.state === "rejected" ? T.refused : there.out && T.out, ...different.map(([field, listed, has]) => T.differs(T.fields[field], listed, has))].filter(Boolean);
  }
  const lineOf = { clients: (one) => [plain(one.name), one.contact && wordsOf(one.contact), one.address && T.linked(plain(one.address)), one.holders && T.holders(and([...one.holders.people, ...one.holders.roles.map(T.byRole)].map(plain)))], people: (one) => [plain(one.name), one.email, roleOf(one.role), sees(one), one.again && T.again, one.sameName && T.sameName(and(one.sameName.filter(Boolean)))] };
  const differs = { clients: clientDiffers, people: personDiffers }, thereOf = (list, one) => [plain(one.name), one.email, ...differs[list](one)].filter(Boolean).join(" · ");
  const counts = (plan) => ["clients", "people"].map((list) => plan[list].filter((one) => !one.there).length);
  const toDecide = (plan) => ["clients", "people"].some((list) => plan[list].some((one) => one.there && differs[list](one).length));

  return {
    counts,
    /** Everything that would happen, line by line. */
    plan(plan) {
      const parts = plan.given.map((list) => {
        const fresh = plan[list].filter((one) => !one.there), there = plan[list].filter((one) => one.there), bad = plan.wrong.some((one) => one.list === list);
        const lines = [...block(fresh.length && T.creates[list](fresh.length), fresh.map((one) => at(one.line, lineOf[list](one).filter(Boolean).join(" · ")))), ...block(T.there(there.length), there.map((one) => at(one.line, thereOf(list, one))))];
        return !lines.length && bad ? "" : [`${T.titles[list]} · ${plain(files[list])}`, ...(fresh.length || bad ? [] : [T.none[list]]), ...lines].join("\n");
      }).filter(Boolean);
      // What is wrong goes together and last: it is what has to be read, and a long list would leave it above.
      return [...parts, ...(toDecide(plan) ? [T.decide] : []), ...(plan.wrong.length ? [[T.wrong(plan.wrong.length), ...plan.wrong.map(wrong)].join("\n")] : [])].join("\n\n");
    },
    done: (plan, waiting) => { const [clients, people] = counts(plan); return [clients && T.created.clients(clients), people && T.created.people(people), waiting && T.next(waiting), T.forget].filter(Boolean).join("\n"); },
    waiting: (rows) => [T.invite.who(rows.length), ...rows.map((row) => `  ${plain(row.name)} · ${row.email}`), "", T.invite.note].join("\n"),
    invited(rows, asked) {
      const sent = rows.filter((row) => row.state === "sent"), left = rows.filter((row) => row.state !== "sent");
      return [T.invite.sent(sent.length, rows.length), rows.length < asked && T.invite.fewer(asked - rows.length), ...block(T.invite.left, left.map((row) => `  ${plain(row.name)} · ${row.email} · ${row.state === "rejected" ? T.invite.refused : T.invite.waits}`)), T.invite.look].filter(Boolean).join("\n");
    },
  };
}
