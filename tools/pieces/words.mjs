// The names of the code that the base has changed between two revisions. A piece that was cut before says the old ones in
// the lines it adds, and no merge of text finds them: here they are read from what the base did, to say the new ones.
const WORD = /[A-Za-z_$][\w$]*/g, TOKEN = /[A-Za-z_$][\w$]*|\S/g, isWord = (token) => /^[A-Za-z_$]/.test(token);
const TEXT = ["js", "mjs", "ts", "tsx", "json", "css", "html", "sh", "md"], CODE = /\.(?:m?js|tsx?)$/;

/**
 * @param {(args: string[], options?: object) => { out: string }} git
 * @returns {(path: string, source: string) => string} what a file of a piece says with the names of now. `path`, also of now.
 */
export function renamed(git, from, to) {
  if (from === to) return (_, source) => source;
  const all = new Set(git(["grep", "-hoE", "[A-Za-z_$][A-Za-z0-9_$]*", to, "--", "*.js", "*.mjs", "*.ts", "*.tsx"], { ok: [0, 1] }).out.split("\n"));
  const inAll = new Map(), byFile = new Map(), seen = new Map();
  const add = (map, was, is) => { const some = map.get(was) ?? map.set(was, new Map()).get(was); some.set(is, (some.get(is) ?? 0) + 1); };
  let path = null, taken = null;
  const diff = git(["diff", "-M50%", "-U0", "--word-diff=porcelain", "--word-diff-regex=[A-Za-z_$][A-Za-z0-9_$]*|[^[:space:]]", from, to, "--", ...TEXT.map((kind) => `*.${kind}`)]).out;
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) { path = line.startsWith("+++ b/") ? line.slice(6) : null; taken = null; continue; }
    if (line.startsWith("--- ")) continue;
    if (line[0] === "-") { taken = line.slice(1).match(TOKEN) ?? []; continue; }
    const put = line[0] === "+" && taken && path ? line.slice(1).match(TOKEN) ?? [] : [];
    // Only one word for another in the same place: the rest is a sentence written again, and says no name.
    if (put.length && put.length === taken.length) put.forEach((is, i) => {
      if (is === taken[i] || !isWord(is) || !isWord(taken[i])) return;
      if (CODE.test(path)) add(inAll, taken[i], is);
      add(byFile.get(path) ?? byFile.set(path, new Map()).get(path), taken[i], is);
    });
    taken = null;
  }
  // And the files that have another name, by the end of their path, where one is asked for.
  const moved = new Map(), left = new Set(git(["ls-tree", "-r", "--name-only", to]).out.split("\n").map((file) => file.split("/").at(-1)));
  for (const line of git(["diff", "-M50%", "--diff-filter=R", "--name-status", from, to]).out.split("\n").filter(Boolean)) {
    const [, was, is] = line.split("\t").map((file) => file.split("/").at(-1));
    if (CODE.test(was) && was !== is && !left.has(was)) moved.set(was, is);
  }
  const most = (some) => { const [is, times] = [...some].sort((a, b) => b[1] - a[1])[0]; return times / [...some.values()].reduce((a, b) => a + b) > .6 ? is : null; };
  const everywhere = new Map();
  // A plain word («attach») can be of a sentence. One with a capital, a line or a dollar is a name.
  for (const [was, some] of inAll) { const is = /[A-Z_$]/.test(was.slice(1)) && !all.has(was) && most(some); if (is) everywhere.set(was, is); }
  const here = (file) => {
    if (seen.has(file)) return seen.get(file);
    const map = new Map(everywhere), some = byFile.get(file);
    if (some) { const left = new Set(git(["show", `${to}:${file}`]).out.match(WORD) ?? []); for (const [was, others] of some) { const is = !left.has(was) && most(others); if (is) map.set(was, is); } }
    return seen.set(file, map).get(file);
  };
  return (file, source) => {
    const map = here(file), said = map.size ? source.replace(WORD, (word) => map.get(word) ?? word) : source;
    return moved.size ? said.replace(/(?<=\/)[\w.-]+(?=["'`)\s])/g, (name) => moved.get(name) ?? name) : said;
  };
}
