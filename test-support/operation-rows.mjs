// The same rows drive the walk and the table. Adding a card or a tool alone must fail.
import { globSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = new URL("../", import.meta.url);
export const cards = new Map();
for (const file of globSync("deploy/*/oiksys-modulo.json", { cwd: fileURLToPath(root) })) {
  const card = JSON.parse(readFileSync(new URL(file, root)));
  for (const op of card.agent_operations ?? []) {
    const id = op.id + "@" + op.version;
    if (cards.has(id)) throw Error("Duplicate operation " + id);
    cards.set(id, op);
  }
}

export const rows = new Map();
const home = "oiksys-home.read@1", search = "oiksys.search@1", pages = "oiksys-pages.draft@1";
function row(group, id, permission, line, client, colleague, program, cut) {
  if (rows.has(id)) throw Error("Duplicate row " + id);
  rows.set(id, { group, id, permission, line, client, colleague, program, cut });
}
const direct = "At connection", context = "Context read", questions = "Context + MCP write", personal = "No, personal";
row("connector", "whoami", "mcp:leer", direct, "No, identity", "Own profile", null, "permissions");
row("connector", "list_my_changes", "mcp:leer", direct, "Per project", "Own connection", null, "permissions");
row("connector", "list_client_changes", "mcp:leer", "Source area", "Per event", "Own scope", "installation", "permissions");
row("desk", "how_to_in_oiksys", "mcp:leer", direct, "No, guides", "Own menu", null, "last check");
row("tasks", "list_app_reads", "mcp:leer", direct, "No, catalogue", "Own choices", null, "after access");
row("connector", "read_app", "mcp:leer", "Read below", "By read", "By read");
row("connector", "prepare_change", "mcp:editar", "Change below", "By change", "By change");
row("withdraw", "withdraw_change", "mcp:editar", "MCP write", "No, pending ID", "Own connection", null, "in queue");
row("requests", "get_client_context", "context:leer", context, "Yes", "Shared facts", null, "in queue");
row("requests", "propose_client_facts", "context:editar", questions, "Yes", "Own proposals", null, "in queue");
row("requests", "ask_area", "context:leer", questions, "Yes", "Unsent is private", null, "in queue");
row("requests", "my_requests", "context:leer", questions, "Yes", "Own or area", null, "in queue");
row("requests", "prepare_message", "context:leer", questions, "Yes", "Own turn or area", null, "in queue");
row("requests", "draft_answer", "context:editar", questions, "Yes", "Answering area", null, "in queue");
row("desk", "search_oiksys", "mcp:leer", search, "Per source", "Own results", "oiksys", "last check");
const activity = "oiksys-activity.read@1";
row("activity", "what_was_done", "mcp:leer", activity, "Per source", "Admins only", "oiksys-activity", "last check");
row("desk", "my_home", "mcp:leer", home, "Per source", "Own inbox and reply checks", "oiksys-home", "last check");
row("waiting", "leave_in_home", "mail:leer", "oiksys-home.leave@1", "No, personal item", "Own item", "oiksys-home", "after access");
row("connector", "page_guide", "mcp:leer", direct, "No, static guide", "Same guide", "installation", "identity");
for (const id of ["list_pages", "read_page", "write_page"]) row("pages", id, "mcp:leer", pages, "No, source", "Own drafts", "installation", id === "write_page" ? "in queue" : "last check");

function app(group, id, colleague, client = "Yes") {
  const card = cards.get(id);
  if (!card) throw Error("Obsolete operation row " + id);
  const line = { inicio: home, busqueda: search, activity }[card.tipo] ?? id;
  row(group, id, card.permisos[0], line, client, colleague, card.dueno, card.path ?? card.prepare);
}
app("tasks", "plane-tasks.mine@1", "Own assignments");
app("tasks", "plane-tasks.team@1", "Open team tasks");
app("task-updates", "plane-tasks.finish@2", "Own tasks");
app("task-updates", "plane-tasks.handover@2", "Own tasks");
app("task-updates", "plane-tasks.reschedule@1", "Own tasks");
app("task-creation", "plane-tasks.copy@1", "Readable source");
app("task-creation", "plane-tasks.give@1", "Recipient gets no draft");
app("desk", "plane-tasks.search@1", "Own assignments");
app("desk", "plane-tasks.home@1", "Own assignments");
app("desk", "appointments.next@1", "Shared calendar");
app("desk", "appointments.search@1", "Shared calendar");
app("desk", "appointments.home@1", "Shared calendar");
app("desk", "appointments.make@1", "Own draft");
app("desk", "appointments.move@1", "Shared slot, own draft");
app("desk", "campaigns.search@1", "Shared pieces");
app("desk", "campaigns.home@1", "Own decisions");
app("activity", "plane-tasks.activity@1", "Visible completions");
app("activity", "appointments.activity@1", "Shared changes");
app("activity", "campaigns.activity@1", "Shared decisions");
app("mail", "mail.home@1", "Admins only", "No, registration");
app("mail", "mail.written-by@1", "Own + shared inboxes", personal);
app("mail", "mail.recent@1", "Own mailbox");
app("mail", "mail.reply@1", "Own letter", personal);
app("mail", "mail.write@1", "Own draft", "Contact or sender");
app("slack", "slack.recent@1", "Own channels");
app("slack", "slack.channel@1", "Own channels", "No, channel");
app("slack", "slack.say@1", "Own channels", "No, channel");
app("canva", "canva.comments@1", "Own designs", "No, design");
app("canva", "canva.comment@1", "Own designs", "No, design");
app("telegram", "telegram.say@1", "Recipient gets no draft", "No, teammate");

function consent({ id, line }, apart) {
  if (!line.includes("@")) return line;
  const op = cards.get(id), proposal = op?.tipo === "accion";
  const label = apart({ id: line, proposal }) ? "Separate" : proposal ? "Prepare" : "Read";
  const extra = ["inicio", "busqueda"].includes(op?.tipo) && [...cards.values()].some(other => other.dueno === op.dueno && other.tipo === "lectura") && op.por_cliente
    ? " + app read" : id === "mail.reply@1" ? " + mail read" : id === "leave_in_home" ? " + source" : id === "what_was_done" ? " + my_requests for excerpts" : "";
  return label + (id === line ? "" : " " + line) + extra;
}

export const contract = new URL("docs/contracts/oiksys-app-reads-v1.md", root);
export const start = "<!-- agent operations -->", end = "<!-- end agent operations -->";
const cutLabels = { "in queue": "Queued", permissions: "Permissions", identity: "Identity" };
function cutAt(row) {
  if (row.id === "write_page") return "Queued + build";
  if (row.cut) return cutLabels[row.cut] ?? "Checked";
  return ["read_app", "prepare_change"].includes(row.id) ? "By row" : "Pending";
}
export async function table() {
  const { apart } = await import("../public/_frame/v1/agents-model.js");
  const lines = [start, "| Operation | Person | Tu agente | Client | Colleague | Guest | Switch | Cut |",
    "|---|---|---|---|---|---|---|---|"];
  for (const r of rows.values()) {
    const gate = r.program === "installation" ? "Install" : r.program ?? (["read_app", "prepare_change"].includes(r.id) ? "By row" : "None");
    const person = r.id === "leave_in_home" ? "Source read" : r.id === "mail.home@1" || r.line === activity ? r.permission + " + admin" : r.permission;
    lines.push(["", "`" + r.id + "`", person, consent(r, apart), r.client, r.colleague, "None", gate, cutAt(r), ""].join(" | ").trim());
  }
  return [...lines, end].join("\n");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const previous = readFileSync(contract, "utf8");
  if (!previous.includes(start) || !previous.includes(end)) throw Error("Missing table markers");
  writeFileSync(contract, previous.slice(0, previous.indexOf(start)) + await table() + previous.slice(previous.indexOf(end) + end.length));
}
