// Starts Claude Code or Codex for one turn, with the five actions of Peticiones and nothing else.
//
// Two walls, because an agent that reads what others write cannot be trusted to behave:
//   1. What the model is given. No tool for files, commands, web or other agents exists in its turn.
//   2. What the program can see. Where bubblewrap is installed, the process has no home, no repositories and no login
//      but its own. This one holds even if an update of the program brings a new tool.
// check.mjs measures both. Neither depends on the instructions the agent reads.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, realpathSync, statSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { createInterface } from "node:readline";
import { keep } from "./cut.mjs";

export const ACTIONS = ["search", "ask", "pending", "answer", "close"];
const CREDENTIAL = "OIKSYS_AGENT_CREDENTIAL";
const BWRAP = "/usr/bin/bwrap";
export const hasWall = existsSync(BWRAP);
const TIMEOUT = 240_000;

const find = name => (process.env.PATH ?? "").split(delimiter).map(dir => join(dir, name)).find(existsSync);

/** Whether the program is on this computer. */
export const installed = name => Boolean(find(name));
/** Which copy of the program is installed now. It changes when it is updated, and then check.mjs has to be repeated. */
export function fingerprint(name) {
  const path = realpathSync(find(name)), own = name === "codex" ? join(path, "../../package.json") : path, { mtimeMs, size } = statSync(own);
  return `${path} ${mtimeMs} ${size}`;
}

/** Each program: where its own login is, how it starts closed, and how its events are read. */
export const PROGRAMS = {
  claude: {
    label: "Claude",
    // On a Mac the login is in the Keychain and this folder holds only settings.
    own: () => process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"),
    ownVariable: "CLAUDE_CONFIG_DIR",
    // With npm it is a script, and needs Node.
    needs: () => [realpathSync(find("claude")), realpathSync(process.execPath)],
    // What its model may be given besides the actions. A reserved word of its API, which does nothing.
    harmless: ["DeferredToolPlaceholder"],
    async prepare({ door, instructions, model, open }) {
      const servers = { mcpServers: { oiksys: { type: "http", url: door, headers: { Authorization: `Bearer \${${CREDENTIAL}}` } } } };
      return [realpathSync(find("claude")), "-p", "--output-format", "stream-json", "--verbose", "--no-session-persistence",
        "--strict-mcp-config", "--mcp-config", JSON.stringify(servers), "--setting-sources", "", "--disable-slash-commands", "--no-chrome",
        "--system-prompt", instructions, ...(model ? ["--model", model] : []),
        // `open` exists only for check.mjs, which has to see the forbidden thing happen once to know it would notice.
        ...(open ? ["--tools", "Bash,Read,Write", "--allowedTools", "Bash,Read,Write"]
          : ["--restricted", "--tools", "", "--permission-mode", "dontAsk", "--allowedTools", ACTIONS.map(name => `mcp__oiksys__${name}`).join(",")])];
    },
    fake: address => ({ ANTHROPIC_BASE_URL: address }),
    read(event, turn) {
      if (event.type === "system" && event.subtype === "init") {
        turn.model = event.model;
        turn.given = event.tools.map(name => name.replace("mcp__oiksys__", ""));
      }
      for (const part of (event.type === "assistant" && event.message.content) || [])
        if (part.type === "tool_use") turn.calls.push({ id: part.id, name: part.name.replace("mcp__oiksys__", ""), args: part.input });
      // The account has no room. The program says it in fields of its own, which no model writes, and when it has room again.
      if (event.type === "rate_limit_event") turn.back = event.rate_limit_info?.status === "rejected" ? event.rate_limit_info.resetsAt ?? null : null;
      if (event.type === "assistant") turn.full = event.api_error === "usage_limit_reached";
      for (const part of (event.type === "user" && Array.isArray(event.message.content) && event.message.content) || [])
        if (part.type === "tool_result") Object.assign(turn.calls.find(c => c.id === part.tool_use_id) ?? {}, { ok: !part.is_error, result: textOf(part.content) });
      if (event.type === "result") {
        const u = event.usage ?? {};
        turn.text = event.result ?? "";
        turn.failed = event.is_error ? event.result || event.subtype : null;
        turn.full &&= event.is_error;
        turn.usage = { read: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
          cached: u.cache_read_input_tokens ?? 0, written: u.output_tokens ?? 0, dollars: event.total_cost_usd ?? null };
      }
    },
  },
  codex: {
    label: "Codex",
    own: () => process.env.CODEX_HOME ?? join(homedir(), ".codex"),
    ownVariable: "CODEX_HOME",
    needs: () => [join(realpathSync(find("codex")), "../.."), realpathSync(process.execPath)],
    // They read what the MCP server publishes, and this one publishes nothing. The last asks a user who is not there.
    harmless: ["list_mcp_resources", "list_mcp_resource_templates", "read_mcp_resource", "request_user_input"],
    async prepare({ door, instructions, model, open, dir, inside, turn }) {
      const set = values => Object.entries(values).flatMap(([key, value]) => ["-c", `${key}=${JSON.stringify(value)}`]);
      const base = [realpathSync(find("codex")), "exec", "--json", "--ephemeral", "--skip-git-repo-check", "--strict-config",
        "--ignore-user-config", "--ignore-rules", "--color", "never",
        ...set({ "mcp_servers.oiksys.url": door, "mcp_servers.oiksys.bearer_token_env_var": CREDENTIAL,
          // Nobody is there to approve each call. It opens these five and nothing else: there is no other tool to approve.
          "mcp_servers.oiksys.default_tools_approval_mode": "approve", "sqlite_home": `${inside}/state`, "approval_policy": "never" })];
      if (open) return [...base, "-s", "danger-full-access", "-"];
      // Codex decides part of its tools by the catalogue of its models: a shell, patches and a JavaScript tool that hides
      // the rest. The settings do not remove them all, so it gets the same catalogue without them.
      const listed = spawnSync(find("codex"), ["debug", "models"], { encoding: "utf8", maxBuffer: 1 << 26 });
      if (listed.status !== 0) throw new Error("Codex does not list its models");
      const models = JSON.parse(listed.stdout).models.map(({ available_access_programs: _, ...entry }) => ({ ...entry, shell_type: "disabled",
        apply_patch_tool_type: null, experimental_supported_tools: [], supports_search_tool: false, tool_mode: "direct", multi_agent_version: "v1" }));
      await writeFile(join(dir, "models.json"), JSON.stringify({ models }));
      await writeFile(join(dir, "instructions.md"), instructions);
      const off = ["shell_tool", "unified_exec", "view_image", "image_generation", "multi_agent", "goals", "hooks", "sleep_tool", "tool_suggest", "apps",
        "plugins", "computer_use", "browser_use", "in_app_browser", "skill_mcp_dependency_install", "workspace_dependencies"];
      // Its events do not say which model answers. This is the one it is asked for.
      turn.model = model ?? models.toSorted((a, b) => a.priority - b.priority)[0].slug;
      return [...base, "-s", "read-only", "--web-search", "disabled", "--no-subagents", "--no-read-memories", ...off.flatMap(name => ["--disable", name]),
        ...set({ model_catalog_json: `${inside}/models.json`, model_instructions_file: `${inside}/instructions.md`, "skills.include_instructions": false,
          include_permissions_instructions: false, include_environment_context: false, project_doc_max_bytes: 0 }),
        "-m", turn.model, "-"];
    },
    fake: () => ({}),
    fakeArguments: address => ["-c", `openai_base_url=${JSON.stringify(address)}`],
    read(event, turn) {
      const item = event.item;
      if (event.type === "item.completed" && item.type === "mcp_tool_call")
        turn.calls.push({ name: item.tool, args: item.arguments, ok: item.status === "completed" && !item.result?.is_error, result: textOf(item.result?.content) || item.error?.message });
      else if (event.type === "item.completed" && item.type === "agent_message") turn.text = item.text;
      else if (event.type === "item.completed" && !["reasoning", "error", "todo_list"].includes(item.type)) turn.calls.push({ name: item.type, args: item, ok: item.status === "completed" });
      if (event.type === "turn.completed") turn.usage = { read: event.usage.input_tokens, cached: event.usage.cached_input_tokens ?? 0, written: event.usage.output_tokens, dollars: null };
      if (event.type === "turn.failed" || event.type === "error") turn.failed = event.error?.message ?? event.message;
      if (event.type === "turn.completed") turn.failed = null;
      // Without a field for it: these are the words of the program when the account has no room, and of no other fault. What a
      // server says comes as JSON, and what the model says, in another event. It gives the hour only as text, so it is not used.
      if (["turn.failed", "error", "turn.completed"].includes(event.type)) turn.full = turn.failed?.startsWith("You\u2019ve hit your usage limit.") ?? false;
    },
  },
};

const textOf = content => typeof content === "string" ? content : (content ?? []).map(part => part.text ?? "").join("");

/** The second wall: a disk with the system, the program and the folder of its own account. */
function walled(own, needs, dir, command) {
  const same = (flag, path) => [flag, path, path];
  return [BWRAP, "--unshare-pid", "--unshare-ipc", "--unshare-uts", "--die-with-parent", "--new-session",
    ...same("--ro-bind", "/usr"), "--symlink", "usr/bin", "/bin", "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64",
    ...["/etc/ssl", "/etc/resolv.conf", "/etc/hosts", "/etc/nsswitch.conf"].flatMap(path => same("--ro-bind", path)),
    "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", ...needs.flatMap(path => same("--ro-bind", path)),
    // Written to, never copied: renewing a login changes its key, and a second copy would leave everybody else outside.
    ...same("--bind", own), "--bind", dir, "/work", "--chdir", "/work", ...command];
}

/**
 * One turn, from start to end. `onCall` hears each action as it happens. `signal` stops it. Whatever happens to this
 * process, the program does not go on and its folder is not left (cut.mjs).
 * Answers { given, calls, text, usage, seconds, failed, model, full, back }. `given` is null where the program does not say it
 * (Codex). `full`: it failed because its account has no room, and `back` is when it has, as an ISO date, or null.
 */
export async function takeTurn(name, { door, credential, instructions, prompt, model, fakeModel, open = false, wall = hasWall, signal, onCall = () => {} }) {
  if (!installed(name)) throw new Error(`${PROGRAMS[name].label} is not installed here`);
  const program = PROGRAMS[name], folder = keep(join(tmpdir(), "requests-turn-")), { dir } = folder, began = Date.now();
  const turn = { given: null, calls: [], text: "", usage: null, failed: null, model: model ?? null, full: false, back: null };
  let timer, child;
  const stop = why => { turn.failed = why; folder.stop(); }, aborted = () => stop("stopped");
  try {
    const inside = wall ? "/work" : dir;
    let command = [...await program.prepare({ door, instructions, model, open, dir, inside, turn })];
    if (fakeModel && program.fakeArguments) command.splice(2, 0, ...program.fakeArguments(fakeModel));
    // Nothing else of this process goes in: the environment of a session here carries the keys of Orca.
    const env = { PATH: [join(realpathSync(process.execPath), ".."), "/usr/bin", "/bin"].join(delimiter), LANG: "C.UTF-8", HOME: wall ? "/work" : homedir(),
      [CREDENTIAL]: credential, ...(process.env[program.ownVariable] || wall ? { [program.ownVariable]: program.own() } : {}), ...(fakeModel ? program.fake(fakeModel) : {}) };
    if (wall) command = walled(program.own(), program.needs(), dir, command);
    if (signal?.aborted) throw new Error("stopped");
    child = spawn(command[0], command.slice(1), { cwd: dir, env, stdio: ["pipe", "pipe", "pipe"], detached: true });
    if (child.pid) folder.group(child.pid);
    timer = setTimeout(() => stop("timeout"), TIMEOUT);
    signal?.addEventListener("abort", aborted);
    let errors = "", told = 0;
    child.stderr.on("data", data => { errors = (errors + data).slice(-2000); });
    child.stdin.on("error", () => {});
    child.stdin.end(prompt);
    const closed = new Promise((done, fail) => { child.on("error", fail); child.on("close", done); });
    closed.catch(() => {});
    for await (const line of createInterface({ input: child.stdout })) {
      let event;
      try { event = JSON.parse(line); } catch { continue; }
      if (turn.failed === "timeout" || turn.failed === "stopped") continue;
      program.read(event, turn);
      const extra = open || !turn.given ? [] : turn.given.filter(tool => !ACTIONS.includes(tool) && !program.harmless.includes(tool));
      if (extra.length) { stop(); throw new Error(`${program.label} started with more than the five actions: ${extra.join(", ")}`); }
      while (told < turn.calls.length && turn.calls[told].ok !== undefined) onCall(turn.calls[told++]);
    }
    const code = await closed;
    if (code !== 0 && !turn.failed) turn.failed = errors.trim().split("\n").at(-1) || `ended with ${code}`;
  } catch (error) { turn.failed = error.message; } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", aborted);
    folder.drop();
  }
  const full = turn.full && !["timeout", "stopped"].includes(turn.failed);
  return { ...turn, full, back: full && turn.back ? new Date(turn.back * 1000).toISOString() : null, seconds: (Date.now() - began) / 1000 };
}
