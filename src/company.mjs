// The company in use: which version it is, the pages written with it and what reads it while it runs. A save writes the
// pages first, so what cannot be written is never saved, and the answer goes out when the portal already serves them.
import { CompanyError, CompanyStore, folderCompany, SERVER } from "./company-store.mjs";
import { writePages } from "./company-pages.mjs";
import { builtNoun, logoAddress, SITE } from "./installation.mjs";
import { CLIENT_MODULES, INSTALLED } from "./modules.mjs";
import { personMenu } from "./person-menu.mjs";
import { publicAssets } from "./serve.mjs";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Folders of pages that are kept for who was reading them, and how long to wait after something failed. */
const GOING = 2, SOON = 3000, LONGEST = 60_000;
const written = ({ company, svg }) => ({ name: company.name, noun: company.noun, svg });
/** What the pages in use say. Those of the build can have another word than the company, when it was changed in the site folder afterwards. */
const says = pages => ({ ...written(pages), noun: pages.noun });

/** Whatever fails again waits twice as long as the last time, up to a minute. Something else to try does not wait. */
function patience(now) {
  let what, until = 0, wait = 0;
  return { may: one => one !== what || now() >= until, failed: one => { wait = one === what ? Math.min(wait * 2, LONGEST) : SOON; what = one; until = now() + wait; } };
}

/**
 * What each role may open today, in the order that OikSys brings: its template and never a person, with their exceptions,
 * clients or session. It is the menu of somebody with that role and nothing else (person-menu.mjs).
 */
export async function roleMenus(tx, { matrix, access, permissions, published, noun, everyModule }) {
  const levels = await access.matrix(tx), templates = await permissions.templates(tx), plain = { ...matrix, roles: matrix.roles.map(({ menu, ...role }) => role) };
  const tools = (await published?.published(tx) ?? []).filter(tool => tool.publicacion.nivel !== "personal");
  const given = new Set((tools.length ? await tx.query("SELECT role, herramienta FROM permisos_herramientas_rol WHERE permitido") : []).map(row => row.role + " " + row.herramienta));
  return matrix.roles.filter(role => role.id !== "client").map(({ id, label }) => {
    const has = (one, action) => (scope => scope === "*" || scope?.length > 0)(templates[id]?.[one]?.[action]);
    const granted = Object.keys(templates[id] ?? {}).filter(one => Object.keys(templates[id][one]).some(action => has(one, action)));
    const { menu } = personMenu({ matrix: plain, user: { id: "", is_guest: false, role: id }, see: section => ["full", "partial"].includes(levels[id]?.[section]),
      applications: new Set(granted), readable: new Set([...everyModule ? CLIENT_MODULES.filter(one => !INSTALLED.has(one)) : [], ...granted.filter(one => has(one, "leer"))]), noun,
      tools: tools.filter(tool => given.has(id + " " + tool.id) && (tool.publicacion.nivel !== "grupo" || tool.publicacion.roles.includes(id))) });
    return { id, label, entries: menu.map(({ id: entry, label: name, icon }) => ({ id: entry, label: name, icon })) };
  });
}

/**
 * @param {object} o
 * @param {string} o.dist  the pages of the installation, written with the site folder
 * @param {{ namesCompany?: boolean, send: (order: string, data: object) => Promise<object> } | null} [o.accounts]  who shows the name when signing in and in the mails
 * @param {(live: { noun: object | null, menus: object }) => void} o.turned  what goes with the version changes with it
 */
export function companyService({ db, matrix, dist, accounts = null, now = Date.now, turned, write = writePages, log = console.error }) {
  const folder = folderCompany(matrix), store = new CompanyStore(db, folder, now), going = [];
  const base = { id: 1, ...folder, dist, assets: publicAssets(dist), noun: builtNoun(dist), remove: async () => {} };
  let live = base, queue = Promise.resolve(), told = null, refused = null, telling = false, looking = null;
  const names = patience(now), looks = patience(now);
  // One save at a time, and whoever turns: two of them never write or turn at once. Nobody waits here for the accounts, nor
  // for the pages of a look for changes.
  const alone = work => { const mine = queue.then(work); queue = mine.catch(() => {}); return mine; };

  async function pagesOf(next) {
    if (same(written(next), says(live))) return live;
    if (same(written(next), says(base))) return base;
    const { dist: own, remove } = await write(next);
    return { dist: own, assets: publicAssets(own), noun: next.company.noun, remove };
  }
  const drop = pages => { const at = going.indexOf(pages); if (at >= 0) { going.splice(at, 1); pages.remove().catch(() => {}); } };
  function turn(next, pages) {
    const before = live;
    live = { ...pages, id: next.id, company: next.company, svg: next.svg };
    turned(live);
    tell();
    if (before.dist === live.dist || before.dist === base.dist) return;
    // A page that was being read goes on until it ends. Only of the last ones: saving without end would fill the disk.
    going.push(before);
    if (going.length > GOING) drop(going[0]);
    setTimeout(drop, 60_000, before).unref();
  }
  /** Whether who signs in and who gets a mail reads the name of now: null where the installation has no accounts of its own. A gateway that is not told has the one of the folder. */
  const signIn = () => { const { name } = live.company; return !accounts ? null : !accounts.namesCompany && name === base.company.name ? "yes" : !accounts.namesCompany || refused === name ? "never" : told === name ? "yes" : "later"; };
  /**
   * Its name, for the sign-in of the accounts and the mails. Nobody waits for the answer. One order at a time, so that the
   * last name is the last to arrive. A gateway that did not say that it takes the name is never told, and keeps the one it
   * has; one that refuses this name is not asked twice.
   */
  function tell() {
    const { name } = live.company;
    if (telling || signIn() !== "later" || !names.may(name)) return;
    telling = true;
    accounts.send("company", { name }).then(() => { told = name; }, error => { if (error.code === "iam_rejected") refused = name; else names.failed(name); })
      .finally(() => { telling = false; if (live.company.name !== name) tell(); });
  }
  async function look() {
    const seen = live, id = await store.version(), other = !same(written(seen), says(seen));
    if ((id !== seen.id || other) && looks.may(id)) {
      const next = await store.current();
      // A save turned meanwhile: the next look sees what there is.
      if (live !== seen || next.id === seen.id && !other) return;
      const pages = await pagesOf(next).catch(error => { looks.failed(id); throw error; });
      await alone(async () => { if (live === seen) turn(next, pages); else if (pages !== seen && pages !== base) await pages.remove(); });
    }
    tell();
  }
  const catchUp = () => looking ??= look().finally(() => { looking = null; });
  return {
    store,
    base,
    live: () => live,
    /** What the page that changes it needs and is in no version: where the pages have its logo, and how the sign-in is. */
    shown: () => ({ sign_in: signIn(), logo_src: live.svg && (live.dist === base.dist ? SITE.installation.logo : logoAddress(live.svg)) }),
    /** Before anybody is answered. It opens always: what cannot be read or written is the one of the installation, and the log says it. */
    async open() {
      const said = what => error => log(what, error.message);
      await store.takeFolder().catch(said("What changed in the site folder could not be taken:"));
      const lost = await store.lost().catch(() => []);
      if (lost.length) log("The company of the site folder is used where these settings are missing or cannot be read:", lost.join(", "));
      await catchUp().catch(said("The company in use could not be shown:"));
    },
    /** The pages that were written go with the portal. */
    close: () => { for (const { remove } of [...going, live]) remove().catch(() => {}); },
    /** What was saved by another process, or could not be shown or told then. */
    catchUp,
    read: (request) => store.perform("get", null, request),
    /** Checks, writes the pages, saves and turns to them. The lock of the settings is not held while they are written. */
    save: (sent, request) => alone(async () => {
      const checked = await store.perform("check", sent, request);
      let answer = checked;
      if (!checked.again) {
        const pages = await pagesOf(checked.next).catch(error => { log(error.message); throw new CompanyError(503, "pages_unavailable"); });
        try { answer = await store.perform("put", sent, request); }
        catch (error) { if (pages !== live && pages !== base) await pages.remove(); throw error; }
        turn({ id: answer.revision, ...checked.next }, pages);
      }
      return answer;
    }),
  };
}

export { CompanyError, SERVER };
