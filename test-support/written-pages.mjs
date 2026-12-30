// The pages of the portal behind a static server, with the frame of one person written in them as the portal's own
// server does (src/server.mjs, pageFor): for the browser tests that invent the answers and need no session.
import { writeFrame } from "../src/frame-person.mjs";
import { personMenu } from "../src/person-menu.mjs";

/**
 * @param {object} context  a page or a context of Playwright
 * @param {{ matrix: object, user: object, readable?: string[] }} o  readable: the applications with clients they read
 */
export async function writePages(context, { matrix, user, readable = ["anuncios", "crm"] }) {
  const access = matrix.roles.find((role) => role.id === user.role)?.access ?? {}, open = (id) => ["full", "partial"].includes(access[id]);
  const written = personMenu({ matrix, user, see: open, readable: new Set(readable), connected: true, workspace: "demo", gallery: false, search: false, tools: [], events: false, approve: false });
  await context.route((url) => url.pathname.startsWith("/next/"), async (route) => {
    const answer = await route.fetch(), body = await answer.text();
    await route.fulfill({ response: answer, body: /<!--ok:(?:menu|pages)-->/.test(body) ? writeFrame(body, written) : body });
  });
}
