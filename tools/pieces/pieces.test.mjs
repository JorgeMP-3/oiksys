import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { owners, splitter, Stop } from "./pieces.mjs";

const LINES = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"], text = (change = {}) => LINES.map((line) => change[line] ?? line).join("\n") + "\n";
const MANIFEST = { base: "integration", pieces: [{ id: "a", branch: "piece-a", title: "First", own: ["a/**"] }, { id: "b", branch: "piece-b", title: "Second", own: ["b/*"] }], never: ["choices/*"], shared: { "both.txt": "a b" } };

/** A repository with its base, a proposal of two pieces, and both branches cut from it. */
function repository(t) {
  const cwd = mkdtempSync(join(tmpdir(), "pieces-test-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@example.invalid", GIT_COMMITTER_NAME: "Test", GIT_COMMITTER_EMAIL: "test@example.invalid" };
  for (const name of ["NAME", "EMAIL"]) process.env[`GIT_COMMITTER_${name}`] = env[`GIT_COMMITTER_${name}`];
  const git = (...args) => execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  const put = (files) => { for (const [path, content] of Object.entries(files)) { mkdirSync(join(cwd, dirname(path)), { recursive: true }); writeFileSync(join(cwd, path), content); } };
  const commit = (message, files, ...flags) => { put(files); git("add", "-A"); git("commit", "-q", "-m", message, ...flags); return git("rev-parse", "HEAD"); };
  git("init", "-q", "-b", "integration");
  commit("Base", { "both.txt": text(), "late.txt": text(), "a/old.txt": "old\n" });
  git("checkout", "-q", "-b", "proposal");
  const first = commit("Proposal", { "a/one.js": "export const one = 1;\n", "b/two.js": 'import { one } from "../a/one.js";\n', "both.txt": text({ two: "two of a", eight: "eight of b" }), "choices/x": "only to try\n" });
  const tool = splitter(cwd, MANIFEST), show = (rev, path) => execFileSync("git", ["show", `${rev}:${path}`], { cwd, encoding: "utf8" });
  const cut = (rev, options) => { const said = tool.cut(rev, options); if (!said.unowned.length && !said.asks.length && !said.clashes.some((one) => one.content)) tool.move(said.made); return said; };
  /** What a person does after `start`: the part of the shared file that is of this piece. */
  const byHand = (branch, files) => { git("checkout", "-q", branch); put(files); git("add", "-A"); git("commit", "-q", "--amend", "--no-edit"); };
  assert.deepEqual(tool.start("a", first).byHand, [{ path: "both.txt", with: ["b"] }]);
  byHand("piece-a", { "both.txt": text({ two: "two of a" }) });
  assert.deepEqual(tool.start("b", first).byHand, []);
  return { cwd, git, put, commit, tool, first, show, cut };
}
const propose = ({ git, commit }, files) => { git("checkout", "-q", "proposal"); return commit("The proposal changes", files); };

test("each file has one owner, or the list says who shares it", () => {
  const of = owners(MANIFEST);
  assert.deepEqual([of("a/deep/one.js"), of("b/two.js"), of("both.txt"), of("choices/x"), of("new.txt")], [["a"], ["b"], ["a", "b"], ["never"], null]);
  assert.throws(() => owners({ pieces: [{ id: "a", own: ["x/*"] }, { id: "b", own: ["x/y"] }] })("x/y"), Stop);
  assert.throws(() => owners({ ...MANIFEST, shared: { "both.txt": "a z" } }), /gives both\.txt to z/);
});

test("each branch has its files and its part of the shared ones, on the piece before", (t) => {
  const { git, show, tool, first } = repository(t);
  assert.equal(git("diff", "--name-only", "integration", "piece-a"), "a/one.js\nboth.txt");
  assert.equal(git("diff", "--name-only", "piece-a", "piece-b"), "b/two.js\nboth.txt");
  assert.equal(show("piece-a", "both.txt"), text({ two: "two of a" }));
  assert.equal(git("diff", "--name-only", "piece-b", "proposal"), "choices/x");
  const { rows, unowned } = tool.list(first);
  assert.deepEqual([rows.map((row) => [row.id, row.files, row.shared]), unowned], [[["a", 1, 1], ["b", 1, 1], ["never", 1, 0]], []]);
});

test("cutting twice from one revision gives the same branches", (t) => {
  const { git, cut, first } = repository(t), before = git("rev-parse", "piece-a", "piece-b");
  cut(first);
  assert.equal(git("rev-parse", "piece-a", "piece-b"), before);
});

test("what the proposal changes afterwards goes to its piece, and a new file that is nobody's stops everything", (t) => {
  const at = repository(t), { git, show, cut } = at, before = git("rev-parse", "piece-a", "piece-b");
  const next = propose(at, { "a/one.js": "export const one = 11;\n", "a/new.txt": "new\n", "both.txt": text({ two: "two of a", eight: "eight of b, better" }) });
  const { clashes } = cut(next);
  assert.deepEqual([show("piece-a", "a/one.js"), show("piece-a", "a/new.txt"), show("piece-b", "both.txt")], ["export const one = 11;\n", "new\n", text({ two: "two of a", eight: "eight of b, better" })]);
  assert.equal(show("piece-a", "both.txt"), text({ two: "two of a" }), "what is of the second piece is not in the first");
  assert.deepEqual(clashes.filter((one) => one.left).map(({ piece, path, content, left }) => [piece, path, content, left]), [["a", "both.txt", undefined, ["eight of b, better\n"]]], "and it is said");
  git("update-ref", "refs/heads/piece-a", before.split("\n")[0]);
  git("update-ref", "refs/heads/piece-b", before.split("\n")[1]);
  assert.deepEqual(cut(propose(at, { "stray.txt": "?\n" })).unowned, ["stray.txt"]);
  assert.equal(git("rev-parse", "piece-a", "piece-b"), before);
});

test("the same lines changed on both sides are settled by hand, once, and no branch moves until then", (t) => {
  const at = repository(t), { cwd, git, commit, show, cut } = at;
  git("checkout", "-q", "piece-a");
  commit("What the review asked for", { "both.txt": text({ two: "two of a, reviewed" }) });
  cut(at.first);
  assert.equal(show("piece-b", "both.txt"), text({ two: "two of a, reviewed", eight: "eight of b" }), "the piece on top takes the review");
  const before = git("rev-parse", "piece-a", "piece-b"), next = propose(at, { "both.txt": text({ two: "two of a, again", eight: "eight of b" }) }), resolved = join(cwd, ".settled");
  const [clash] = cut(next, { resolved }).clashes;
  assert.deepEqual([clash.piece, clash.path, git("rev-parse", "piece-a", "piece-b")], ["a", "both.txt", before]);
  assert.match(clash.content.toString(), /<{7} this piece\ntwo of a, reviewed\n[\s\S]*two of a, again\n>{7} what is under it, now/);
  for (const [piece, content] of [["a", text({ two: "two, settled" })], ["b", text({ two: "two, settled", eight: "eight of b" })]]) { mkdirSync(join(resolved, piece), { recursive: true }); writeFileSync(join(resolved, piece, "both.txt"), content); }
  cut(next, { resolved });
  assert.deepEqual([show("piece-a", "both.txt"), show("piece-b", "both.txt")], [text({ two: "two, settled" }), text({ two: "two, settled", eight: "eight of b" })]);
  assert.equal(git("rev-list", "--count", "integration..piece-a"), "2", "its commits are still two");
});

test("a piece of two commits, that are not to be mixed, is settled commit by commit", (t) => {
  const at = repository(t), { cwd, git, commit, show, cut } = at, resolved = join(cwd, ".settled");
  git("checkout", "-q", "piece-b");
  commit("What waits for an answer", { "both.txt": text({ eight: "eight of b", nine: "nine, that waits" }) });
  git("checkout", "-q", "piece-a");
  commit("What the review asked for", { "both.txt": text({ two: "two of a", eight: "eight, by a" }) });
  mkdirSync(join(resolved, "b.1"), { recursive: true });
  assert.deepEqual(cut(at.first, { resolved }).clashes.map(({ place, path }) => [place, path]), [["b.1", "both.txt"], ["b", "both.txt"]]);
  const own = { "b.1": { eight: "eight, settled" }, b: { eight: "eight, settled", nine: "nine, that waits" } };
  for (const [place, change] of Object.entries(own)) { mkdirSync(join(resolved, place), { recursive: true }); writeFileSync(join(resolved, place, "both.txt"), text({ two: "two of a", ...change })); }
  cut(at.first, { resolved });
  assert.deepEqual([show("piece-b~1", "both.txt"), show("piece-b", "both.txt")], Object.values(own).map((change) => text({ two: "two of a", ...change })));
});

test("the number of a piece stays while its difference does, and changes when it does not", (t) => {
  const at = repository(t), { git, commit, cut, tool } = at, number = (id) => execFileSync("sh", ["-c", `git diff piece-${id}^ piece-${id} | git patch-id --stable`], { cwd: at.cwd, encoding: "utf8" }).split(" ")[0];
  const before = tool.check("b").patch;
  assert.equal(before, number("b"));
  git("checkout", "-q", "piece-a");
  commit("What the review asked for", { "a/one.js": "export const one = 2;\n" });
  const said = cut(at.first).made;
  assert.deepEqual(said.map(({ piece, same, patch, tip, was }) => [piece.id, same, patch === before, tip === was]), [["a", true, false, true], ["b", true, true, false]]);
  assert.deepEqual(cut(propose(at, { "b/two.js": 'import { one } from "../a/one.js";\nexport const two = one;\n' })).made.map(({ same }) => same), [true, false]);
});

test("a file settled by hand counts also when nobody else has changed it, or when the piece did not touch it yet", (t) => {
  const at = repository(t), { cwd, git, commit, show, cut } = at, resolved = join(cwd, ".settled");
  git("checkout", "-q", "piece-a");
  commit("A file that only the piece has", { "a/own.txt": "as it was\n" });
  mkdirSync(join(resolved, "a/a"), { recursive: true });
  for (const [name, content] of [["own", "settled\n"], ["old", "settled too\n"]]) writeFileSync(join(resolved, `a/a/${name}.txt`), content);
  cut(at.first, { resolved });
  assert.deepEqual([show("piece-a", "a/own.txt"), show("piece-b", "a/own.txt"), show("piece-a", "a/old.txt")], ["settled\n", "settled\n", "settled too\n"]);
  assert.equal(git("diff", "--name-only", "piece-a~2", "piece-a~1"), "a/one.js\nboth.txt", "each file in the commit that touches it");
});

test("a file that a piece left out whole, and that the proposal changes again, is said", (t) => {
  const at = repository(t), { git, tool, cut, show } = at;
  // The piece leaves out what the proposal did to a file of its own.
  const once = propose(at, { "a/old.txt": "new\n" });
  cut(once);
  git("checkout", "-q", "piece-a");
  git("checkout", "-q", "integration", "--", "a/old.txt");
  git("commit", "-q", "--amend", "--no-edit");
  assert.deepEqual(cut(once).clashes, []);
  const again = propose(at, { "a/old.txt": "newer\n" }), said = tool.cut(again);
  assert.deepEqual(said.clashes.map(({ piece, path, content }) => [piece, path, content]), [["a", "a/old.txt", undefined]]);
  cut(again);
  assert.equal(show("piece-a", "a/old.txt"), "old\n", "it is said, and it stays out");
});

test("a piece that asks for a file, or for a name, of a later one stops the cut", (t) => {
  const at = repository(t), { git, commit, cut } = at;
  git("checkout", "-q", "piece-a");
  commit("A part that is not of this piece", { "a/more.js": 'import "../b/two.js";\n' });
  assert.deepEqual(cut(at.first).asks, ["a: a/more.js asks for b/two.js, and it is not there"]);
  commit("It asks for a name", { "a/more.js": 'import { one, other as mine } from "./one.js";\n' });
  assert.deepEqual(cut(at.first).asks, ["a: a/more.js asks a/one.js for «other», and it is not there"]);
});

test("a style that the scripts of a piece need, and that was left behind, is said", (t) => {
  const at = repository(t), { git, tool, commit, cut } = at;
  cut(propose(at, { "a/one.js": "export const one = 1;\n", "a/page.css": ".ok-form input { a: b; }\n.ok-form textarea { a: b; }\n.ok-later .ok-form { a: b; }\n", "a/page.js": 'draw("ok-form");\n' }));
  git("checkout", "-q", "piece-a");
  commit("Half of the styles", { "a/page.css": ".ok-form input { a: b; }\n", "a/page.js": 'draw("ok-form");\n' });
  assert.deepEqual(tool.check("a").unstyled, ["page.css: .ok-form textarea"]);
});

test("several pieces are cut at the same time from one, each says what it lacks, and the next cut puts them in order", (t) => {
  const { git, put, tool, show, cut } = repository(t), manifest = { ...MANIFEST, pieces: [...MANIFEST.pieces, { id: "c", branch: "piece-c", title: "Third", own: ["c/*"] }, { id: "d", branch: "piece-d", title: "Fourth", own: ["d/*"] }], shared: { "both.txt": "a b", "late.txt": "c d" } };
  const wide = splitter(tool.git(["rev-parse", "--show-toplevel"]).out.trim(), manifest), amend = (branch, files) => { git("checkout", "-q", branch); put(files); git("add", "-A"); git("commit", "-q", "--amend", "--no-edit"); };
  git("checkout", "-q", "proposal");
  put({ "c/three.js": 'import { four } from "../d/four.js";\nexport const three = four;\n', "d/four.js": "export const four = 4;\n", "late.txt": text({ two: "two of c", eight: "eight of d" }) });
  git("add", "-A"); git("commit", "-q", "-m", "Two more");
  const next = git("rev-parse", "proposal"), said = wide.cut(next); wide.move(said.made);
  for (const id of ["c", "d"]) assert.deepEqual(wide.start(id, next, { over: "a" }).byHand.map(({ path }) => path), ["late.txt"]);
  assert.deepEqual([git("rev-parse", "piece-c^"), git("rev-parse", "piece-d^")], Array(2).fill(git("rev-parse", "piece-a")));
  amend("piece-c", { "late.txt": text({ two: "two of c" }) });
  amend("piece-d", { "late.txt": text({ eight: "eight of d" }), "stray.txt": "?\n" });
  assert.deepEqual([wide.check("c").asks, wide.check("d").asks, wide.check("d").foreign, wide.check("d").left.map(({ path }) => path)], [["c/three.js asks for d/four.js"], [], ["stray.txt"], ["late.txt"]]);
  assert.throws(() => wide.start("d", next, { over: "z" }), Stop);
  amend("piece-c", { "c/three.js": "export const three = 3;\n" });
  // While somebody is still at the third one, it is left as it is; and what they commit meanwhile is not lost.
  const some = wide.cut(next, { joined: ["c"] }), mine = git("rev-parse", "piece-d"); assert.deepEqual(some.made.map(({ piece }) => piece.id), ["a", "b", "d"]);
  amend("piece-d", { "d/four.js": "export const four = 44;\n" }); assert.throws(() => wide.move(some.made), Stop); assert.notEqual(git("rev-parse", "piece-d"), mine);
  const all = wide.cut(next); assert.deepEqual([all.asks, all.clashes.filter((one) => one.content)], [[], []]); wide.move(all.made);
  assert.equal(git("rev-parse", "piece-d^"), git("rev-parse", "piece-c"));
  assert.equal(show("piece-d", "late.txt"), text({ two: "two of c", eight: "eight of d" }));
});

test("the server that a piece needs goes under it and not in it, until the base has it", (t) => {
  const at = repository(t), { cwd, git, commit, show, first } = at, wide = splitter(cwd, { ...MANIFEST, pieces: [MANIFEST.pieces[0], { ...MANIFEST.pieces[1], server: "server" }] });
  const cut = (rev) => { const said = wide.cut(rev); wide.move(said.made); return said; }, files = () => git("diff", "--name-only", "piece-b^", "piece-b");
  git("checkout", "-q", "-b", "server", "integration");
  const server = commit("The server", { "server.js": "1\n" });
  assert.deepEqual(cut(first).clashes, []);
  assert.deepEqual([git("log", "-1", "--format=%P", "piece-b^"), show("piece-b", "server.js"), files()], [`${git("rev-parse", "piece-a")} ${server}`, "1\n", "b/two.js\nboth.txt"]);
  assert.deepEqual(wide.check("b").touched.map(({ path }) => path), ["b/two.js", "both.txt"]);
  const once = git("rev-parse", "piece-b");
  cut(first);
  assert.equal(git("rev-parse", "piece-b"), once, "the same branch when nothing changes");
  commit("The server, reviewed", { "server.js": "2\n" });
  cut(first);
  assert.deepEqual([show("piece-b", "server.js"), files()], ["2\n", "b/two.js\nboth.txt"]);
  // What does not merge by itself is said, and no branch moves.
  const before = git("rev-parse", "piece-a", "piece-b");
  commit("It clashes", { "both.txt": text({ two: "two of the server" }) });
  assert.throws(() => cut(first), /does not merge by itself under it: both\.txt/);
  assert.equal(git("rev-parse", "piece-a", "piece-b"), before);
  git("reset", "-q", "--hard", "HEAD^");
  git("checkout", "-q", "integration");
  git("merge", "-q", "--no-ff", "-m", "Merge the server", "server");
  git("checkout", "-q", "proposal");
  git("merge", "-q", "--no-edit", "integration");
  cut("proposal");
  assert.deepEqual([git("rev-parse", "piece-b^"), show("piece-b", "server.js")], [git("rev-parse", "piece-a"), "2\n"]);
});

test("a piece that has been joined is left out, and the rest is made over the new base", (t) => {
  const at = repository(t), { git, show, cut } = at;
  git("checkout", "-q", "integration");
  git("merge", "-q", "--no-ff", "-m", "Merge the first piece", "piece-a");
  git("checkout", "-q", "proposal");
  git("merge", "-q", "-m", "Merge the base", "-X", "ours", "integration");
  cut("proposal", { joined: ["a"] });
  assert.equal(git("rev-parse", "piece-b^"), git("rev-parse", "integration"));
  assert.equal(git("diff", "--name-only", "integration", "piece-b"), "b/two.js\nboth.txt");
  assert.equal(show("piece-b", "both.txt"), text({ two: "two of a", eight: "eight of b" }));
});

test("the names and the files the base calls in another way are called so in a piece cut before", (t) => {
  const at = repository(t), { git, commit, show, cut } = at, uses = (name, file) => `import { ${name} } from "../lib/${file}.js";\nexport const one = ${name}(1);\n`;
  const library = (name) => `export const ${name} = (n) => n + 1;\n` + LINES.map((line) => `export const ${line} = "${line}";\n`).join("");
  const base = (message, files) => { git("checkout", "-q", "integration"); return commit(message, files); };
  const joined = (files) => { git("checkout", "-q", "proposal"); git("merge", "-q", "--no-edit", "integration"); return commit("The proposal follows", files); };
  base("A part of the base", { "lib/caja.js": library("leerCaja") });
  cut(joined({ "a/one.js": uses("leerCaja", "caja") }));
  // The review writes in the piece a line that the proposal does not have: no merge would find the old name in it.
  git("checkout", "-q", "piece-a");
  commit("What the review asked for", { "a/one.js": uses("leerCaja", "caja") + "export const again = leerCaja(2);\n" });
  git("checkout", "-q", "integration");
  git("mv", "lib/caja.js", "lib/box.js");
  base("English names", { "lib/box.js": library("readBox") });
  const { clashes, asks } = cut(joined({ "a/one.js": uses("readBox", "box") }));
  assert.deepEqual([clashes, asks], [[], []]);
  assert.equal(show("piece-a", "a/one.js"), uses("readBox", "box") + "export const again = readBox(2);\n");
});
