// The company in use: which version it is, the pages written with it and what reads it while it runs. A save writes the
// pages first, so what cannot be written is never saved, and the answer goes out when the portal already serves them.
import { CompanyError, CompanyStore, folderCompany, SERVER } from "./company-store.mjs";
import { writePages } from "./company-pages.mjs";
import { builtNoun, logoAddress, SITE } from "./installation.mjs";
import { CLIENT_MODULES, INSTALLED } from "./modules.mjs";
import { personMenu } from "./person-menu.mjs";
import { publicAssets } from "./serve.mjs";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const written = ({ company, svg }) => ({ name: company.name, noun: company.noun, svg });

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
export function companyService({ db, matrix, dist, accounts = null, now = Date.now, turned, write = writePages, patience = 6000, log = console.error }) {
  const folder = folderCompany(matrix), store = new CompanyStore(db, folder, now);
  const base = { id: 1, ...folder, dist, assets: publicAssets(dist), noun: builtNoun(dist), remove: async () => {} };
  let live = base, queue = Promise.resolve(), told = null;
  // One at a time: two saves, or a save and the look for changes, never write or turn at once.
  const alone = work => { const mine = queue.then(work); queue = mine.catch(() => {}); return mine; };

  async function pagesOf(next) {
    if (same(written(next), written(live))) return live;
    if (same(written(next), written(base))) return base;
    const { dist: own, remove } = await write(next);
    return { dist: own, assets: publicAssets(own), noun: next.company.noun, remove };
  }
  function turn(next, pages) {
    const before = live;
    live = { ...pages, id: next.id, company: next.company, svg: next.svg };
    turned(live);
    // A page that was being read goes on until it ends.
    if (before.dist !== live.dist) setTimeout(() => before.remove().catch(() => {}), 60_000).unref();
  }
  /**
   * Its name, for the sign-in of the accounts and the mails. One that is starting is told again later. A gateway that did
   * not say that it takes the name is never told, and keeps the one it has.
   * @returns {Promise<"yes" | "later" | "never">}
   */
  async function tell() {
    const { name } = live.company;
    if (!accounts?.namesCompany) return "never";
    if (told === name) return "yes";
    // Whoever saves does not wait for one that hangs. What it answers later counts all the same.
    const said = accounts.send("company", { name }).then(() => { told = name; return "yes"; }, () => "later");
    return Promise.race([said, new Promise(resolve => setTimeout(resolve, patience, "later").unref())]);
  }
  const catchUp = () => alone(async () => {
    const [row] = await db.query("SELECT value::json->>'id' AS id FROM settings WHERE key='company.current'");
    if (Number(row?.id ?? 1) !== live.id) { const next = await store.current(); turn(next, await pagesOf(next)); }
    await tell();
  });
  return {
    store,
    base,
    live: () => live,
    /** Where the pages have its logo now, for the page that changes it. */
    shown: () => ({ logo_src: live.svg && (live.dist === base.dist ? SITE.installation.logo : logoAddress(live.svg)) }),
    /** Before anybody is answered. If its pages cannot be written, the portal opens with the ones of the installation. */
    async open() {
      await alone(() => store.takeFolder());
      await catchUp().catch(error => log("The company in use could not be shown:", error.message));
    },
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
      return { ...answer, sign_in: await tell() };
    }),
  };
}

export { CompanyError, SERVER };
