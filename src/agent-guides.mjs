// The agent of a person reads the guides that this person can open in Ayuda (docs/contracts/oiksys-agent-guides-v1.md): how something is done in OikSys, and where.
// Which ones they are, and their words, come from the modules of that page. Nothing here is of a person nor of a client, so there is no line to allow for it.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { hidden } from "./agent-look.mjs";
import { version } from "./app-reads.mjs";
import { fail } from "./context.mjs";
import { searchRateLimit } from "./search-rate-limit.mjs";
import { having } from "../public/_frame/v1/help-model.js";
import PAGES from "../public/_frame/v1/pages.js";
import { aboutIn, answersFor, answersOf } from "../public/_frame/v1/search-help.js";
import { wordsOf } from "../public/_frame/v1/search-words.js";

export const AGENT_GUIDES_SCHEMA = "oiksys.agent-guides.v1";
// How many more each person has each second, for all their agents, after ten. And how many come with their steps.
const PER_SECOND = 0.5, FEW = 3;
const SIGNS = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
/** One attribute of the page that the build wrote (src/render-help.mjs), as the browser reads it. */
const attribute = (html, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(html)?.[1].replace(/&(?:amp|lt|gt|quot|#39);/g, (sign) => SIGNS[sign]);
/** What Ayuda says of this company, from its built page. */
export const aboutOf = (html) => aboutIn(html, (text) => ({ querySelector: () => { const okHelp = attribute(text, "data-ok-help"); return okHelp === undefined ? null : { dataset: { okHelp, okKit: attribute(text, "data-ok-kit") } }; } }));

/** The guide that is called like that; if none is, the ones that the search of any page finds; and if it finds none, the ones that have those words in a step, as in Ayuda. */
export function guidesFor(guides, words) {
  const asked = wordsOf(words).join(" "), named = guides.filter(({ title }) => wordsOf(title).join(" ") === asked);
  if (named.length) return named.slice(0, FEW);
  const found = answersFor(guides, words);
  return found.length ? found : having(guides, words, ({ title, about, steps, also = "" }) => [title, about, ...steps, also].join(" ")).slice(0, FEW);
}
const row = ({ id, title, about, steps, open, href }) => ({ title, about, steps, ...(open ? { opens: { name: open[0], url: PAGES[open[1]] ?? open[1] } } : {}), ...(href ? { whole: href } : {}), url: `${PAGES.guias}?abrir=${encodeURIComponent(id)}` });

export class AgentGuides {
  /**
   * @param {object} reads  the AppReads, that knows the connection
   * @param {{ page: (identity: object) => Promise<object | null>, session: (identity: object) => object, dist: () => string, now?: () => number }} o
   *   `page`: what the server says in the page of that person (person-menu.mjs). `session`: what only the session says of them. `dist`: where the built pages are
   */
  constructor(reads, { page, session, dist, now }) { Object.assign(this, { reads, page, session, dist, may: searchRateLimit(now, PER_SECOND) }); }

  /** Who asks, as their own page knows them, with the connection asked again to whoever keeps it. */
  async #who(given) {
    const { db, permissions } = this.reads.context;
    await this.reads.active({ given });
    return db.tx(async tx => {
      await permissions.share(tx);
      const { permisos, role } = await this.reads.holder(tx, given) ?? hidden(), identity = { id: given.person_id, is_guest: false, ...await permissions.roles.effective({ id: given.person_id, is_guest: false }, tx) };
      return { identity, mark: version([permisos, role, identity]) };
    });
  }

  async find(given) {
    const words = typeof given.words === "string" ? given.words.trim() : "";
    if (words.length < 2 || words.length > 100 || /[\p{Cc}\p{Cf}]/u.test(words)) fail(400, "invalid_request");
    if (!this.may(given.person_id)) fail(429, "try_later");
    const { identity, mark } = await this.#who(given);
    const [page, html] = await Promise.all([this.page(identity), readFile(join(this.dist(), PAGES.guias, "index.html"), "utf8")]);
    const guides = answersOf(aboutOf(html) ?? fail(503, "unavailable"), (page ?? hidden()).data, this.session(identity));
    // With a permission that changed meanwhile, a button that they had may not be there any more.
    if ((await this.#who(given)).mark !== mark) fail(503, "unavailable");
    const noun = this.reads.noun();
    return { schema_version: AGENT_GUIDES_SCHEMA, found: guidesFor(guides, words).map(row), guides: guides.map(({ title }) => title), ...(noun ? { client_noun: noun } : {}) };
  }
}
