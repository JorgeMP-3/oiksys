#!/usr/bin/env node
// Splits the interface proposal into branches that are joined one by one. It only reads and writes git objects and
// branches: the working tree is not touched. How it is used and why it is made like this: README.md, beside this file.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, mkdtempSync } from "node:fs";
import { basename, dirname, join, matchesGlob } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { renamed } from "./words.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export class Stop extends Error {}

/** One git command in `cwd`. `ok`: the exit codes that are an answer and not a failure. */
export function gitIn(cwd) {
  return (args, { input, env, ok = [0], raw = false } = {}) => {
    const done = spawnSync("git", args, { cwd, input, env: { ...process.env, ...env }, maxBuffer: 1 << 30, encoding: raw ? "buffer" : "utf8" });
    if (done.error) throw done.error;
    if (!ok.includes(done.status)) throw new Stop(`git ${args.join(" ")}\n${done.stderr}`);
    return raw ? done : { out: done.stdout, status: done.status };
  };
}

/** Whose each path is: the pieces that carry a part of it, in the order they are joined, "never", or null. */
export function owners({ pieces, never = [], shared = {} }) {
  const order = pieces.map((piece) => piece.id);
  for (const [path, ids] of Object.entries(shared)) for (const id of ids.split(" ")) if (!order.includes(id)) throw new Stop(`«shared» gives ${path} to ${id}, which is no piece.`);
  return (path) => {
    if (Object.hasOwn(shared, path)) return shared[path].split(" ").sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const own = pieces.filter((piece) => piece.own.some((glob) => matchesGlob(path, glob))).map((piece) => piece.id);
    if (never.some((glob) => matchesGlob(path, glob))) own.push("never");
    if (own.length > 1) throw new Stop(`${path} is in the list of ${own.join(" and ")}: say it once, or in «shared».`);
    return own.length ? own : null;
  };
}

export function splitter(cwd, manifest) {
  const git = gitIn(cwd), text = (...args) => git(args).out.trim();
  const sha = (rev) => text("rev-parse", "--verify", `${rev}^{commit}`);
  const maybe = (rev) => { const { out, status } = git(["rev-parse", "--verify", "--quiet", `${rev}^{commit}`], { ok: [0, 1] }); return status ? null : out.trim(); };
  const base = (a, b) => text("merge-base", a, b);
  const ownerOf = owners(manifest);

  /** path → "mode oid" of every file of a revision. */
  function files(rev) {
    const all = new Map();
    for (const line of git(["ls-tree", "-r", "-z", rev]).out.split("\0")) {
      const [, mode, oid, path] = /^(\d+) \w+ (\w+)\t([\s\S]+)$/.exec(line) ?? [];
      if (path) all.set(path, `${mode} ${oid}`);
    }
    return all;
  }
  /** The names that changed between two revisions of the base: new → old. A rename of the proposal itself is not one. */
  function renames(from, to) {
    const names = new Map(), parts = git(["diff-tree", "-r", "-z", "-M50%", "--diff-filter=R", "--name-status", from, to]).out.split("\0");
    for (let i = 0; i + 2 < parts.length; i += 3) names.set(parts[i + 2], parts[i + 1]);
    return names;
  }
  function write(all) {
    const index = join(mkdtempSync(join(tmpdir(), "pieces-")), "index");
    try {
      git(["update-index", "-z", "--index-info"], { env: { GIT_INDEX_FILE: index }, input: [...all].map(([path, entry]) => `${entry}\t${path}\0`).join("") });
      return git(["write-tree"], { env: { GIT_INDEX_FILE: index } }).out.trim();
    } finally { rmSync(dirname(index), { recursive: true, force: true }); }
  }
  /** Three versions of a file in one. With files and not with `--object-id`, that fails in a worktree with git 2.53. */
  function merge(mine, first, next, side) {
    const folder = mkdtempSync(join(tmpdir(), "pieces-")), named = [["mine", mine], ["first", first], ["next", next]].map(([name, entry]) => {
      writeFileSync(join(folder, name), entry ? git(["cat-file", "blob", entry.split(" ")[1]], { raw: true }).stdout : "");
      return join(folder, name);
    });
    try {
      const { stdout, status } = git(["merge-file", "-p", "--diff3", "-L", "this piece", "-L", `${side}, as it was`, "-L", `${side}, now`, ...named], { ok: Array.from({ length: 128 }, (_, i) => i), raw: true });
      return { content: stdout, places: status };
    } finally { rmSync(folder, { recursive: true, force: true }); }
  }
  /**
   * Of the places that both sides have changed, the ones the piece had already left out: there it has nothing, or what was
   * there before it. They stay out, and only the rest is asked. `before`: the file as the piece before leaves it.
   */
  function leaveOut(content, before) {
    const was = "\n" + (before ? git(["cat-file", "blob", before.split(" ")[1]]).out : ""), out = [];
    const kept = content.toString().replace(/^<{7} .*\n([\s\S]*?)^\|{7} .*\n[\s\S]*?^={7}\n([\s\S]*?)^>{7} .*\n/gm, (place, mine, next) => (was.includes("\n" + mine) ? (out.push(next), mine) : place));
    return { content: Buffer.from(kept), places: (kept.match(/^<{7} /gm) ?? []).length, left: out };
  }
  const trailer = (commit, name) => text("log", "-1", `--format=%(trailers:key=${name},valueonly)`, commit).split("\n").filter(Boolean).at(-1) ?? null;

  /**
   * The commits of a piece, from the first one, which says `Piece:`, to the last. What a review adds after it says nothing,
   * and what is under it is of the piece before, also when that one has moved since.
   */
  function commitsOf(id, tip, under) {
    const all = text("log", "--first-parent", "--format=%H %(trailers:key=Piece,valueonly,separator=%x2C)", `${under}..${tip}`).split("\n").filter(Boolean).map((line) => line.split(" "));
    const other = all.findIndex(([, piece]) => piece && piece !== id), own = other < 0 ? all : all.slice(0, other);
    return own.slice(0, own.findLastIndex(([, piece]) => piece === id) + 1).map(([commit]) => commit).reverse();
  }
  /** The branches there are, in order: what each one was cut from, and its commits. */
  function started({ joined = [], unmarked = false } = {}) {
    const chain = [];
    for (const piece of manifest.pieces) {
      if (joined.includes(piece.id)) continue;
      const local = maybe(`refs/heads/${piece.branch}`), remote = maybe(`refs/remotes/origin/${piece.branch}`);
      if (local && remote && local !== remote && base(local, remote) === local) throw new Stop(`${piece.branch}: GitHub has commits that are not here. Bring them first.`);
      const tip = local ?? remote;
      if (!tip) continue;
      const cut = git(["log", "--first-parent", "--format=%H", "--grep=^Cut-from: ", "-1", tip]).out.trim();
      const from = cut && sha(trailer(cut, "Cut-from")), under = cut && sha(trailer(cut, "Cut-base")), commits = cut ? commitsOf(piece.id, tip, under) : [];
      if (!commits.length && unmarked) continue;
      if (!commits.length) throw new Stop(`${piece.branch} does not say which piece it is or what it was cut from («Piece:», «Cut-from:»).`);
      chain.push({ piece, tip, from, under, start: `${commits[0]}^`, commits });
    }
    return chain;
  }

  /**
   * One commit of a piece, on another revision of the proposal and on what the piece before it is now. For each file there
   * are three answers: this commit does not touch it, and it stays as the commit before leaves it; it takes it whole, and
   * it is the one of the new revision; or it takes a part, and then two things are merged into that part: what has changed
   * under it, and what the proposal has changed since the last cut. A file settled by hand goes before all three: in every
   * commit that touches it, and in the last one if none did. With a folder PIECE.1, each commit has its own: PIECE.1,
   * PIECE.2… and PIECE for the last.
   */
  function carry({ piece, commit, number, last, old, now, before, resolved }) {
    const place = !last && resolved && existsSync(join(resolved, `${piece.id}.1`)) ? `${piece.id}.${number}` : piece.id;
    const tree = files(commit), parent = files(`${commit}^`), out = new Map(), clashes = [], unowned = [];
    const { proposal: p0, base: i0 } = old, { proposal: p1, base: i1, names, say } = now;
    const paths = new Set([...i1.keys(), ...p1.keys(), ...before.keys(), ...[...tree.keys()].filter((path) => ![...names.values()].includes(path))]);
    const put = (path, entry) => { if (entry) out.set(path, entry); };
    const contentOf = (entry) => git(["cat-file", "blob", entry.split(" ")[1]], { raw: true }).stdout;
    /** The file as somebody has settled it by hand, or null. */
    const settled = (path, entry) => {
      const hand = resolved && join(resolved, place, path);
      return hand && entry && existsSync(hand) && !/^(<{7}|>{7}|\|{7})/m.test(readFileSync(hand, "utf8")) ? `${entry.split(" ")[0]} ${text("hash-object", "-w", hand)}` : null;
    };
    for (const path of paths) {
      const was = names.get(path) ?? path, under = before.get(path), next = p1.get(path);
      let mine = tree.get(was), above = parent.get(was), first = p0.get(was);
      const hand = last || mine !== above ? settled(path, mine ?? next ?? under) : null;
      if (hand) { put(path, hand); continue; }
      // The proposal starts to touch it now: only the list can say whose it is.
      if (last && first === i0.get(was) && mine === above && next !== i1.get(path) && next !== first) {
        const whose = ownerOf(path);
        if (!whose) unowned.push(path);
        else if (whose[0] === piece.id) {
          if (next && whose.length > 1) clashes.push({ path, why: `new, and shared: leave in it only what is not of ${whose.slice(1).join(", ")}`, content: contentOf(next) });
          put(path, next);
          continue;
        }
      }
      if (mine === above) { put(path, under); continue; }
      if (!mine) { if (under !== above || next !== first) clashes.push({ path, why: "this piece deletes it, and it has changed since" }); continue; }
      // The names that the base has changed under the piece, changed in it too: what is left is what really differs.
      if (mine !== next) [mine, above, first] = [mine, above, first].map((entry) => entry && say(path, entry));
      const below = under !== above && under !== mine, ahead = next !== first && next !== mine;
      let entry = mine;
      for (const [moved, from, to, side] of [[below, above, under, "what is under it"], [ahead, first, next, "the proposal"]]) {
        if (!moved) continue;
        if (!to) { clashes.push({ path, why: `${side} has deleted it, and it stays` }); continue; }
        if (entry === from) {
          entry = to;
          if (side === "the proposal" && ownerOf(path)?.length > 1) clashes.push({ path, why: "shared, and what the proposal has changed came in whole" });
          continue;
        }
        let merged = merge(entry, from, to, side);
        if (merged.places && side === "the proposal") {
          merged = leaveOut(merged.content, above);
          if (merged.left.length) clashes.push({ path, why: `${merged.left.length} places that this piece leaves out have changed, and stay out`, left: merged.left });
        }
        const oid = git(["hash-object", "-w", "--stdin"], { input: merged.content, raw: true }).stdout.toString().trim();
        entry = `${mine.split(" ")[0]} ${oid}`;
        if (merged.places) { clashes.push({ path, why: `${merged.places} places to settle, changed here and in ${side}`, content: merged.content }); break; }
      }
      put(path, entry);
    }
    return { out, clashes: clashes.map((clash) => ({ place, ...clash })), unowned };
  }

  /**
   * What a piece goes on when it needs a branch of the server that the base does not have yet: the piece before, and that
   * branch joined to it. It is under the piece and not in it, because it is reviewed where it is made.
   */
  function withServer({ piece, start }, tip) {
    const server = piece.server && (maybe(`refs/remotes/origin/${piece.server}`) ?? sha(piece.server));
    if (!server || base(tip, server) === server) return tip;
    const here = sha(start);
    if (text("log", "-1", "--format=%P", here) === `${tip} ${server}`) return here;
    const { out, status } = git(["merge-tree", "--write-tree", "--name-only", "--no-messages", tip, server], { ok: [0, 1] }), [tree, ...clashes] = out.trim().split("\n");
    if (status) throw new Stop(`${piece.server}, the server of piece ${piece.id}, does not merge by itself under it: ${clashes.join(", ")}. Join it by hand to the branch under the piece, or in its own branch.`);
    return git(["commit-tree", tree, "-p", tip, "-p", server, "-F", "-"], { input: `Merge the server that piece ${piece.id} needs, ${piece.server}\n\nIt is reviewed in its own pull request. When integration has it, this commit goes away.\n` }).out.trim();
  }

  /**
   * Makes the branches again from `rev`. Nothing is moved unless every piece could be made.
   * @returns {{ made: { piece: object, tip: string, was: string }[], clashes: object[], unowned: string[], asks: string[], from: string, under: string }}
   */
  function cut(rev, { resolved = null, joined = [], onto = null } = {}) {
    const from = sha(rev), chain = started({ joined }), under = base(from, onto ?? manifest.base);
    const now = { proposal: files(from), base: files(under) }, made = [], clashes = [], unowned = new Set();
    let tip = under, before = now.base;
    for (const step of chain) {
      const old = { proposal: files(step.from), base: files(step.under) }, names = renames(step.under, under);
      if (chain[0] === step) for (const [to, was] of names) if (files(step.start).has(to) && !files(step.start).has(was)) names.delete(to);
      const on = withServer(step, tip), words = renamed(git, step.under, under), said = new Map();
      if (on !== tip) before = files(tip = on);
      const say = (path, entry) => {
        const key = `${path} ${entry}`;
        if (!said.has(key)) {
          const source = git(["cat-file", "blob", entry.split(" ")[1]], { raw: true }).stdout, text = source.includes(0) ? null : source.toString(), other = text && words(path, text);
          said.set(key, other && other !== text ? `${entry.split(" ")[0]} ${git(["hash-object", "-w", "--stdin"], { input: other }).out.trim()}` : entry);
        }
        return said.get(key);
      };
      step.commits.forEach((commit, i) => {
        const last = i === step.commits.length - 1, { out, ...found } = carry({ piece: step.piece, commit, number: i + 1, last, old, now: { ...now, names, say }, before, resolved });
        for (const clash of found.clashes) clashes.push({ piece: step.piece.id, ...clash });
        for (const path of found.unowned) unowned.add(path);
        const message = git(["log", "-1", "--format=%B", commit]).out.trim().replace(/^Cut-from: .*$/m, `Cut-from: ${from}`).replace(/^Cut-base: .*$/m, `Cut-base: ${under}`);
        const [name, email, date] = text("log", "-1", "--format=%an%n%ae%n%aI", commit).split("\n"), tree = write(out);
        // The same commit when nothing changes: cutting twice from one revision gives the same branch.
        const same = tree === text("rev-parse", `${commit}^{tree}`) && tip === text("rev-parse", `${commit}^`) && message === text("log", "-1", "--format=%B", commit);
        tip = same ? commit : git(["commit-tree", tree, "-p", tip, "-F", "-"], { input: message + "\n", env: { GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_AUTHOR_DATE: date } }).out.trim();
        before = out;
      });
      const patch = patchOf(on, tip);
      made.push({ piece: step.piece, tip, was: step.tip, on, patch, same: patch === patchOf(step.start, step.tip) });
    }
    // A file that the proposal had already changed, that these pieces left as the base has it, and that it changes again.
    const ids = chain.map(({ piece }) => piece.id), was = chain.length ? files(chain.at(-1).from) : now.proposal;
    for (const [path, next] of now.proposal) {
      if (next === was.get(path) || !was.has(path) || next === now.base.get(path) || before.get(path) !== now.base.get(path)) continue;
      const whose = ownerOf(path)?.find((id) => ids.includes(id));
      if (whose && !(resolved && ids.some((id) => existsSync(join(resolved, id, path)))) && !clashes.some((one) => one.path === path)) clashes.push({ piece: whose, path, why: "the proposal has changed it again, and none of these pieces has any of it" });
    }
    const asks = made.flatMap(({ piece, tip: made, on }) => missing(made, on, now.proposal).map((what) => `${piece.id}: ${what}, and it is not there`));
    return { made, clashes, unowned: [...unowned], asks, from, under };
  }

  /**
   * What a changed file of a tree asks for and is not there, a file or one of the names it gives: a part of another piece.
   * The test without a browser does not see it, and the page that asks for it does not start.
   */
  function missing(tree, before, proposal) {
    const all = files(tree), was = files(before), out = new Set(), read = new Map();
    const sourceOf = (path) => read.get(path) ?? read.set(path, git(["cat-file", "blob", all.get(path).split(" ")[1]]).out).get(path);
    const changed = new Set([...all.keys()].filter((path) => /\.m?js$/.test(path) && was.get(path) !== all.get(path)));
    if (!changed.size) return [];
    // Also who was there before and asks a changed file for something.
    const ask = git(["grep", "-lF", ...[...new Set([...changed].map((path) => basename(path)))].flatMap((name) => ["-e", `/${name}"`]), tree, "--", "*.js", "*.mjs"], { ok: [0, 1] }).out.split("\n").filter(Boolean).map((line) => line.slice(tree.length + 1));
    for (const path of new Set([...changed, ...ask])) {
      const own = changed.has(path), source = sourceOf(path);
      if (own) for (const [, name] of source.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*"(\.{1,2}\/[^"]+\.m?js)"/g)) {
        const asked = join(dirname(path), name);
        if (!all.has(asked) && proposal.has(asked)) out.add(`${path} asks for ${asked}`);
      }
      for (const [, names, name] of source.matchAll(/(?:^|[;\n])\s*import\s+(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*"(\.{1,2}\/[^"]+\.m?js)"/g)) {
        const asked = join(dirname(path), name);
        if (!all.has(asked)) continue;
        const given = sourceOf(asked);
        if (/\bexport\s*\*/.test(given)) continue;
        for (const one of names.replace(/\/\*[\s\S]*?\*\//g, "").split(",").map((part) => part.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
          const word = one.replaceAll("$", "\\$");
          if (!new RegExp(`\\bexport\\b[^;]*?(?<![\\w$.])${word}(?![\\w$])`).test(given)) out.add(`${path} asks ${asked} for «${one}»`);
        }
      }
    }
    return [...out];
  }

  /**
   * The rules of style of the proposal that a tree does not have, for what its changed scripts draw: a form whose
   * `textarea` has no rule looks like the browser's, and no test says it. Some are of a later piece: they are to be read.
   */
  function unstyled(tree, before, proposal) {
    const all = files(tree), was = files(before), source = (entry) => git(["cat-file", "blob", entry.split(" ")[1]]).out;
    const drawn = new Set([...all].filter(([path, entry]) => /\.m?js$/.test(path) && !/\.test\.mjs$|^test-support\//.test(path) && was.get(path) !== entry).flatMap(([, entry]) => source(entry).match(/[a-z][a-z0-9-]*/g)));
    const rules = (some) => [...some].filter(([path]) => /^(?!deploy\/).*\.css$/.test(path) && all.has(path)).flatMap(([path, entry]) => [...source(entry).replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{[^{}]*\}/g)].map(([, rule]) => `${basename(path)}: ${rule.trim().replace(/\s+/g, " ")}`));
    const here = new Set(rules(all));
    return [...new Set(rules(proposal))].filter((rule) => { const names = rule.slice(rule.indexOf(": ")).match(/(?<=\.)[a-z][a-z0-9-]*/g); return names?.every((name) => drawn.has(name)) && !here.has(rule); });
  }

  /**
   * The branch of a piece that has none: the one before it, with its own files whole. The shared ones are cut by hand.
   * `over`: the piece it goes on, when several are cut at the same time from one. The next `cut` puts them in their order.
   */
  function start(id, rev, { over = null } = {}) {
    const from = sha(rev), under = base(from, manifest.base), at = manifest.pieces.findIndex((piece) => piece.id === id), piece = manifest.pieces[at];
    if (!piece) throw new Stop(`There is no piece ${id}.`);
    if (maybe(`refs/heads/${piece.branch}`) ?? maybe(`refs/remotes/origin/${piece.branch}`)) throw new Stop(`${piece.branch} is there already.`);
    // Another one may be half done, without its last lines yet: that is not of this one.
    const all = started({ unmarked: over !== null }), chain = over === null ? all : all.slice(0, all.findIndex((one) => one.piece.id === over) + 1), before = chain.at(-1);
    if (over !== null && !before) throw new Stop(`Piece ${over} has no branch to go on.`);
    if (before && before.from !== from) throw new Stop(`${before.piece.branch} was cut from another revision: «cut» first.`);
    const proposal = files(from), own = files(under), out = files(before?.tip ?? under), byHand = [], has = new Set([...chain.map((one) => one.piece.id), id]);
    for (const path of new Set([...proposal.keys(), ...own.keys()])) {
      if (proposal.get(path) === own.get(path)) continue;
      const whose = ownerOf(path);
      if (!whose?.includes(id)) continue;
      if (whose.every((one) => has.has(one))) proposal.has(path) ? out.set(path, proposal.get(path)) : out.delete(path);
      else byHand.push({ path, with: whose.filter((one) => !has.has(one)) });
    }
    const message = `${piece.title}\n\nPiece: ${id}\nCut-from: ${from}\nCut-base: ${under}\n`;
    const tip = git(["commit-tree", write(out), "-p", before?.tip ?? under, "-F", "-"], { input: message }).out.trim();
    git(["update-ref", `refs/heads/${piece.branch}`, tip, "0".repeat(40)]);
    return { piece, tip, byHand };
  }

  /**
   * One branch by itself, without moving anything: what it asks for and is not there, the files that are not of this piece,
   * and how much of each of its files is not as the proposal has it, which is what it has left for others or left out.
   */
  function check(id) {
    const step = started({ unmarked: true }).find((one) => one.piece.id === id);
    if (!step) throw new Stop(`Piece ${id} has no branch.`);
    const proposal = files(step.from), touched = numbers(step.start, step.tip), left = new Map(numbers(step.tip, step.from).map((one) => [one.path, one]));
    const marks = git(["grep", "-lE", "^(<{7}|>{7}) ", step.tip], { ok: [0, 1] }).out.split("\n").filter(Boolean).map((line) => line.slice(step.tip.length + 1));
    return { piece: step.piece, tip: step.tip, from: step.from, under: sha(step.start), patch: patchOf(step.start, step.tip), touched, marks, asks: missing(step.tip, step.start, proposal), unstyled: unstyled(step.tip, step.start, proposal),
      foreign: touched.filter(({ path }) => !ownerOf(path)?.includes(id)).map(({ path }) => path),
      left: [...left.values()].filter(({ path }) => ownerOf(path)?.includes(id)) };
  }

  /** What each piece weighs: its own files in the proposal, and the branch it has, if there is one. */
  function list(rev) {
    const from = sha(rev), under = base(from, manifest.base), rows = new Map(manifest.pieces.map((piece) => [piece.id, { id: piece.id, title: piece.title, files: 0, added: 0, deleted: 0, shared: 0, branch: null }])), unowned = [];
    rows.set("never", { id: "never", title: "Never joined", files: 0, added: 0, deleted: 0, shared: 0, branch: null });
    for (const { path, added, deleted } of numbers(under, from)) {
      const whose = ownerOf(path);
      if (!whose) unowned.push(path);
      else if (whose.length === 1) { const row = rows.get(whose[0]); row.files++; row.added += added; row.deleted += deleted; }
      else for (const id of whose) rows.get(id).shared++;
    }
    for (const { piece, start, tip } of started({ unmarked: true })) {
      const all = numbers(start, tip), sum = (some) => some.reduce((total, one) => [total[0] + one.added, total[1] + one.deleted, total[2] + 1], [0, 0, 0]);
      const kind = ({ path }) => /^(?:tests|test-support)\/|\.test\.mjs$/.test(path) ? "tests" : /^docs\/|\.md$/.test(path) ? "docs" : /^(?:deploy|example)\//.test(path) ? "example" : /^pnpm-lock/.test(path) ? "docs" : "code";
      rows.get(piece.id).branch = { name: piece.branch, all: sum(all), ...Object.fromEntries(["code", "tests", "example", "docs"].map((one) => [one, sum(all.filter((file) => kind(file) === one))])) };
    }
    return { from, under, rows: [...rows.values()], unowned };
  }
  function numbers(a, b) {
    return git(["diff", "--numstat", "--no-renames", "-z", a, b]).out.split("\0").filter(Boolean).map((line) => { const [added, deleted, path] = line.split("\t"); return { path, added: Number(added) || 0, deleted: Number(deleted) || 0 }; });
  }
  /**
   * The number of what a piece changes: `git diff UNDER..PIECE | git patch-id --stable`. While it is the same, what somebody
   * said when they reviewed it still holds, however much has moved under it.
   */
  const patchOf = (under, tip) => git(["patch-id", "--stable"], { input: git(["diff", under, tip], { raw: true }).stdout }).out.split(" ")[0].trim() || "nothing";
  /** It moves a branch only from where it was read: a commit made meanwhile is not lost. */
  const move = (made) => { for (const { piece, tip, was } of made) { const ref = `refs/heads/${piece.branch}`, here = maybe(ref); if (tip !== here) git(["update-ref", "-m", "pieces: cut", ref, tip, here ? was : "0".repeat(40)]); } };
  const checkedOut = (branch) => text("worktree", "list", "--porcelain").split("\n\n").find((one) => one.includes(`branch refs/heads/${branch}\n`) || one.endsWith(`branch refs/heads/${branch}`))?.split("\n")[0].slice("worktree ".length) ?? null;
  return { git, sha, files, started, cut, start, check, list, move, checkedOut };
}

const USE = `pieces.mjs list [REVISION]            what each piece carries, and what is nobody's
pieces.mjs cut [REVISION]             makes every branch again from that revision
    --resolved FOLDER                 where the clashes are written and, once settled there, read
    --joined 0a,0b                    pieces that are already in the base
    --without 3,6                     pieces that somebody is still cutting: they stay as they are
    --try                             says what would happen and moves nothing
    --push                            and leaves them on GitHub
pieces.mjs start PIECE [REVISION]     the branch of the next piece, with the files it takes whole
    --over PIECE                      on this one, and not on the last there is
pieces.mjs check PIECE                what that branch lacks, and what it leaves out; it moves nothing
Without a revision: the last one of the proposal in GitHub (git fetch first).`;

function main(argv) {
  const manifest = JSON.parse(readFileSync(join(here, "pieces.json"), "utf8")), cwd = join(here, "../.."), tool = splitter(cwd, manifest);
  const flag = (name) => { const at = argv.indexOf(name); if (at < 0) return null; return argv.splice(at, 2)[1]; }, on = (name) => { const at = argv.indexOf(name); if (at < 0) return false; argv.splice(at, 1); return true; };
  const folder = flag("--resolved") ?? join(tmpdir(), "pieces-clashes"), joined = ["--joined", "--without"].flatMap((name) => flag(name)?.split(",") ?? []), over = flag("--over"), only = on("--try"), push = on("--push"), [command, ...rest] = argv;
  if (command === "list") {
    const { from, under, rows, unowned } = tool.list(rest[0] ?? manifest.source);
    console.log(`${from.slice(0, 7)} over ${under.slice(0, 7)}\n`);
    for (const row of rows) {
      console.log(`${row.id.padEnd(6)}${row.title}\n      own files ${row.files}, +${row.added} −${row.deleted}; a part of ${row.shared} more`);
      if (row.branch) console.log(`      ${row.branch.name}: ` + ["all", "code", "tests", "example", "docs"].map((kind) => `${kind} ${row.branch[kind][2]} files +${row.branch[kind][0]} −${row.branch[kind][1]}`).join("; "));
    }
    if (unowned.length) { console.log(`\nNobody's (put them in pieces.json):\n  ${unowned.join("\n  ")}`); return 1; }
    return 0;
  }
  if (command === "cut") {
    // What is settled by hand is only good for this revision and these branches.
    const rev = rest[0] ?? manifest.source, resolved = join(folder, `${tool.sha(rev).slice(0, 7)}-${tool.started({ joined }).at(-1)?.tip.slice(0, 7) ?? "none"}`);
    const { made, clashes, unowned, asks, from, under } = tool.cut(rev, { resolved, joined });
    if (unowned.length) console.log(`Nobody's (put them in pieces.json):\n  ${unowned.join("\n  ")}`);
    for (const { piece, place: of = piece, path, why, content, left } of clashes) {
      const place = join(resolved, of, path);
      console.log(`${of}: ${path}: ${why}${left ? `: read ${place}.left-out` : ""}`);
      if (left) { mkdirSync(dirname(place), { recursive: true }); writeFileSync(`${place}.left-out`, left.join("\n…\n")); }
      if (content && !existsSync(place)) { mkdirSync(dirname(place), { recursive: true }); writeFileSync(place, content); }
    }
    if (asks.length) console.log(asks.join("\n"));
    if (unowned.length || asks.length || clashes.some(({ content }) => content)) {
      console.log(`\nNo branch has moved. Settle each file in ${resolved}/PIECE/PATH, whole and without marks, and give the same order again.`);
      return 1;
    }
    for (const { piece, tip, was, on, patch, same } of made) {
      const open = tool.checkedOut(piece.branch);
      console.log(`${piece.branch} ${tip.slice(0, 7)}${tip === was ? " (as it was)" : ` (was ${was.slice(0, 7)})`}\n  ${on.slice(0, 7)}..${tip.slice(0, 7)}, ${same ? "the same difference: a review of it holds" : "its difference has changed"}: ${patch}${open && tip !== was ? `\n  open in ${open}: git reset --hard there` : ""}`);
    }
    if (only) return 0;
    tool.move(made);
    console.log(`\nFrom ${from.slice(0, 7)}, over ${under.slice(0, 7)}.`);
    if (push && made.length) tool.git(["push", "--force-with-lease", "origin", ...made.map(({ piece }) => piece.branch)]);
    return 0;
  }
  if (command === "start" && rest[0]) {
    const { piece, tip, byHand } = tool.start(rest[0], rest[1] ?? manifest.source, { over });
    console.log(`${piece.branch} ${tip.slice(0, 7)}\n\nA part of these is cut by hand:\n${byHand.map(({ path, with: others }) => `  ${path}  (the rest: ${others.join(", ")})`).join("\n")}`);
    return 0;
  }
  if (command === "check" && rest[0]) {
    const { piece, tip, from, under, patch, touched, marks, asks, unstyled, foreign, left } = tool.check(rest[0]), say = (title, lines) => lines.length && console.log(`\n${title}\n  ${lines.join("\n  ")}`);
    console.log(`${piece.branch} ${tip.slice(0, 7)}, from ${from.slice(0, 7)}: ${touched.length} files, +${touched.reduce((n, one) => n + one.added, 0)} −${touched.reduce((n, one) => n + one.deleted, 0)}\n${under.slice(0, 7)}..${tip.slice(0, 7)}, the number of its difference: ${patch}`);
    say("With marks to settle:", marks);
    say("Asked for, and not there:", asks);
    say("Touched, and not of this piece in pieces.json (say why, or give them to it):", foreign);
    say("Rules of style of the proposal, for classes that its scripts draw, that it does not have (of a later piece, or forgotten):", unstyled);
    say("Not as the proposal has it (what is still to take, of a later piece, or left out):", left.map(({ path, added, deleted }) => `${path} +${added} −${deleted}`));
    return marks.length || asks.length ? 1 : 0;
  }
  console.log(USE);
  return command ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (error) { if (!(error instanceof Stop)) throw error; console.error(error.message); process.exitCode = 1; }
}
