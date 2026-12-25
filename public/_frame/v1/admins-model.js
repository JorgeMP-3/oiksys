// OikSys frame v1 · who to ask for access (docs/contracts/oiksys-frame-v1.md, «Who administers»): the names of
// the people who administer, from GET /api/bff/v1/administrators (oiksys.bff-administrators.v1), and the sentence
// that names them. One model for the two places that say «ask who administers»: the «sin acceso» page (denied.js)
// and Mi perfil → Tu rol (profile.js). Both paint the general sentence first; it changes only when names arrive.
import { ask as askSite } from "./session.js";

export const ADMINISTRATORS = "/api/bff/v1/administrators";
const SCHEMA = "oiksys.bff-administrators.v1";

/** The names of an answer that follows the contract, in its order. Anything else is no names. */
export function administratorNames(body) {
  const list = body?.schema_version === SCHEMA ? body.administrators : null;
  if (!Array.isArray(list) || !list.every((entry) => typeof entry?.name === "string")) return [];
  return list.map((entry) => entry.name.trim()).filter(Boolean);
}

/**
 * «Ana», «Ana o Luis», «Ana, Luis o Marta»; with more than three, the first three «u otra persona que administra».
 * @param {string[]} names
 * @param {{ and: string, or: string, orBeforeO: string, more: string }} t  `admins` of es.js
 */
export function whoAdministers(names, t) {
  if (names.length > 3) return names.slice(0, 3).join(t.and) + t.more;
  if (names.length < 2) return names[0] ?? "";
  const last = names.at(-1);
  // «o» is «u» before a name that starts with that sound (Olga, Horacio).
  return names.slice(0, -1).join(t.and) + (/^h?[oó]/i.test(last) ? t.orBeforeO : t.or) + last;
}

/** `template` with its {who} named, or null when there is nobody to name: the general sentence stays. */
export function namedSentence(template, names, t) {
  const who = whoAdministers(names, t);
  return who ? template.replace("{who}", () => who) : null;
}

/** The names, or none: a 404 of an older BFF, 401, 403, a failure and an answer that is not the contract all read the same. */
export async function readAdministrators(ask = askSite) {
  try {
    const response = await ask(ADMINISTRATORS, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15_000) });
    return response.ok ? administratorNames(await response.json()) : [];
  } catch { return []; }
}

/** Reads the names and, if there are any, puts the sentence that names them in `node`, as text. Never fails. */
export async function nameAdministrators(node, template, t, ask) {
  const sentence = namedSentence(template, await readAdministrators(ask), t);
  if (sentence) node.textContent = sentence;
}
