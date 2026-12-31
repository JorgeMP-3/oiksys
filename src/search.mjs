// Search adapters query their owners on every request; they never build an index.
import { mayUse } from './tools.mjs';
import { SERVICES } from './installation.mjs';
import { LOOK, lookOf, seenClients } from './my-clients.mjs';
import { teamNow, toAsk } from './administrators.mjs';
import { photosOf } from './photos.mjs';
import { UNSEEN } from './characters.mjs';
import { clientPageOf } from '../public/_frame/v1/client-id.js';
import PAGES from '../public/_frame/v1/pages.js';
import { fold, formsOf, has, orderOf, shareOf, wordsOf, writtenOf } from '../public/_frame/v1/search-words.js';

export const SEARCH_LIMIT = 10;
export const SEARCH_TIMEOUT_MS = 1000;
export const SEARCH_SOURCES = ['clientes', 'contactos', 'herramientas', 'respuestas', 'personas'];

const read = query => query.replace(UNSEEN, '');
const digitsOf = text => text.replace(/[^0-9]/g, '').replace(/^00(?=[1-9])/, '');
/** The digits of what is written only with digits and the signs of a telephone, or null. All together: `600 000 000` is one number, not three. */
const numberIn = query => /^[\d\s+().\/\p{Pd}\p{Cf}]+$/u.test(query) && digitsOf(query).length > 1 ? digitsOf(query) : null;
/** The same telephone, or a part of it, with the prefix of the country (three digits at most) in one of the two, in both or in none. */
const sameNumber = (asked, kept) => kept.includes(asked) || (kept.length > 6 && asked.length - kept.length <= 3 && asked.endsWith(kept));
const matches = (words, text) => words.length > 0 && words.every(word => has(text, word));
// What is called so goes before what only says it, and with the whole `question`, what has more of it: of many, those are the ones that are left. `said`: all that is looked at of each one.
const inOrder = ({query, question}, all, said) => { const order = question ? shareOf(read(question)) : orderOf(read(query)); return all.map(one => ({one, by:order(fold(one.name), fold(said(one)))})).sort((a, b) => b.by - a.by).map(({one}) => one); };
const sentences = new Intl.Segmenter('es', {granularity:'sentence'});
const letters = new Intl.Segmenter('es', {granularity:'grapheme'});

// PostgreSQL can rule out misses in Spanish text, including punctuation, currency signs and emoji.
// Other characters (including separate accent marks) still need the full Unicode comparison below.
// Encode every literal as a code point so even a query like «(.*)» is data, never pattern syntax.
const variants = { a:'áÁ', e:'éÉ', i:'íÍ', o:'óÓ', u:'úÚüÜ', n:'ñÑ' };
const other = String.raw`[^\u0001-\u007f\u00a0-\u00bf\u2002-\u206f\u20a0-\u20cf\U0001f000-\U0001faff${Object.values(variants).join('')}]`;
const literal = c => variants[c] ? `[${c}${variants[c]}]` : '\\U' + c.codePointAt(0).toString(16).padStart(8, '0');
const patternOf = word => formsOf(word).map(form => Array.from(form, literal).join('')).join('|');
const longest = words => words.toSorted((a, b) => b.length - a.length).slice(0, 2);
const candidates = words => words.map(word => `${other}|${patternOf(word)}`);

// Positions in the original text, including accents written as a separate character.
function passage(text, offset, length) {
  const parts = letters.segment(text);
  let start = 0, end = 0, at = 0;
  for (const {index, segment} of parts) {
    if (at <= offset) start = index;
    at += fold(segment).length;
    if (at >= offset + length) { end = index + segment.length; break; }
  }
  const {index, segment} = sentences.segment(text).containing(start);
  const limit = 160, stop = index + segment.trimEnd().length;
  const left = parts.containing(Math.max(index, Math.min(start - 60, stop - limit))).index;
  const right = parts.containing(Math.min(stop, Math.max(left + limit, end)))?.index ?? text.length;
  const line = text.slice(left, right).trim().replace(/\s+/g, ' ');
  return {excerpt:(left > index ? '…' : '') + line + (right < stop ? '…' : ''), start, end};
}

/** Where a word is in a text, and how long: with the ending of its plural, that is not looked for. */
function placeOf(text, word) {
  const [at, form] = formsOf(word).map(one => [text.indexOf(one), one]).filter(([one]) => one >= 0).sort(([a], [b]) => a - b)[0];
  return [at, form.length + (/^e?s(?![\p{L}\p{N}])/u.exec(text.slice(at + form.length, at + form.length + 3))?.[0].length ?? 0)];
}

/**
 * All of `words` in one version of a text, or some of them in the name of its client and in the text one of `asked` that the name does not have: whoever only
 * names a client does not get all that is known of it.
 */
function answer(row, words, asked, previous) {
  const {id, client_id: client, name} = row;
  const [version, title, text] = previous ? [row.k_version, row.k_title, row.k_body] : [row.version, row.title, row.body];
  const body = fold(text), heading = fold(title), own = heading + ' ' + body, called = fold(name), says = asked.filter(one => !has(called, one) && has(own, one));
  if (!matches(words, own) && !(says.length && matches(words, called + ' ' + own))) return null;
  // What is marked says something of the client, and not its name, if there is anything else.
  const word = [...says, ...asked].find(one => !has(heading, one) && has(body, one)) ?? asked.find(one => has(body, one));
  const {excerpt, start, end} = passage(text, ...(word ? placeOf(body, word) : [0, 0]));
  const url = clientPageOf(client, PAGES.clients, {id, version});
  if (!url) return null;
  return {tipo:'respuesta', id, titulo:`${name} · ${title}`, asunto:title, contexto:excerpt, cliente:ofClient(client, name, row), ...(previous ? {anterior:true} : {}),
    url:word ? `${url}&desde=${start}&hasta=${end}` : url};
}

async function answers(context, {identity, query, question, texts}, deadline) {
  const words = wordsOf(read(query)), asked = question ? [...new Set([...words, ...wordsOf(read(question))])] : words;
  if (identity.is_guest !== false || !words.length) return [];
  const results = [];
  await context.searchable(identity.id, {all:candidates(longest(words)), some:candidates(asked), first:(question ? asked : longest(writtenOf(read(query)))).map(patternOf)}, deadline, row => {
    // All the words in one version. Prefer today's words when both match, and count the text only once.
    const found = answer(row, words, asked, false) ?? (row.k_body && answer(row, words, asked, true));
    if (found) results.push(found);
    return results.length > SEARCH_LIMIT;
  }, texts);
  return results;
}

// Which client something is of, and what it looks like (oiksys.client-card.v1). It is as private as the client: only beside one that this person sees.
function ofClient(id, name, card) {
  const {logo, colour} = lookOf(id, card);
  return {id, nombre:name, ...(logo ? {logo} : {}), ...(colour ? {colour} : {})};
}
async function cardsOf(tx, clients) {
  const rows = await tx.query(`SELECT client_id, line, ${LOOK} FROM oiksys_client_cards WHERE client_id = ANY($1)`, [clients.map(({id}) => id)]);
  return new Map(rows.map(row => [row.client_id, row]));
}

async function withAds(permissions, personId, tx) {
  const { clientes: clients } = await permissions.clients(personId, 'anuncios', 'leer', tx);
  if (!Array.isArray(clients)) throw new Error('permisos_invalidos');
  return new Set(clients);
}
/** The older capability `bff.clientes` is only of Ads. */
export async function visibleClients(permissions, personId) {
  return permissions.snapshot(async tx => {
    await permissions.checkCatalogue(personId, tx, ['anuncios']);
    const ads = await withAds(permissions, personId, tx);
    return (await tx.query("SELECT id, name FROM oiksys_clients WHERE state = 'active' ORDER BY id")).filter(({id}) => ads.has(id)).map(({id, name}) => ({id, name}));
  });
}

/**
 * What each source asks for: `{ identity, session, query }`, and `question`, what was written whole when `query` is only a word of it. For the agent of a person, also what that person had when the search began, so that nothing given
 * and taken away meanwhile is found: `only`, the clients that it may find among theirs, `texts`, the ones whose texts it may read, and `usable`, the tools.
 * A contact comes then with its `version`, for the record of what was given.
 * And `named`: with it, of a client only its name is looked at and said.
 */
export function searchAdapters({permissions, context, tools, toolPermission: toolPermissionOverride}) {
  const theirs = async ({identity, session, only}, tx) => (await seenClients(permissions, identity, session?.planeIdentity === true, tx)).filter(({id}) => !only || only.has(id));
  // A tool's trial session has nobody behind it: no contact of a client, and nobody of the team.
  const ofSomebody = ({identity, session}) => identity.is_guest === false && session?.tokens?.provider !== 'sonda';
  return [
    { fuente: 'clientes', capability: 'bff.my-clients@1', search: asking => permissions.snapshot(async tx => {
      const {identity, query, named} = asking, words = wordsOf(read(query)), clients = await theirs(asking, tx), cards = await cardsOf(tx, clients);
      const ads = SERVICES.plane ? await withAds(permissions, identity.id, tx) : new Set();
      const said = client => (named ? '' : cards.get(client.id)?.line ?? ''), whole = client => client.name + ' ' + said(client);
      return inOrder(asking, clients.filter(c => matches(words, fold(whole(c)))), whole).map(c =>
        ({tipo:'cliente', id:c.id, titulo:c.name, ...(said(c) ? {contexto:said(c)} : {}), cliente:ofClient(c.id, c.name, cards.get(c.id)),
          url:`${ads.has(c.id) ? '/anuncios/' : '/next/clientes/'}?cliente=${encodeURIComponent(c.id)}`}));
    })},
    // Who to call at a client. Whoever sees the client sees its card, by the same rule (docs/contracts/oiksys-client-card-v1.md).
    { fuente: 'contactos', capability: null, search: async asking => ofSomebody(asking) ? permissions.snapshot(async tx => {
      const {query, only} = asking, words = wordsOf(read(query)), number = numberIn(query);
      const clients = new Map((await theirs(asking, tx)).map(client => [client.id, client]));
      const rows = await tx.query('SELECT id, version, client_id, name, role, phone, email FROM oiksys_client_contacts WHERE client_id = ANY($1) ORDER BY lower(name), id', [[...clients.keys()]]);
      const said = ({client_id, name, role, phone, email}) => [name, role, clients.get(client_id).name, ...(number ? [] : [phone, phone?.replace(/[^0-9]/g, '')]), email].filter(Boolean).join(' ');
      const found = inOrder(asking, rows.filter(row => (number && row.phone && sameNumber(number, digitsOf(row.phone))) || matches(words, fold(said(row)))), said).slice(0, SEARCH_LIMIT + 1);
      const cards = await cardsOf(tx, found.map(({client_id}) => ({id:client_id})));
      return found.map(({id, version, client_id, name, role, phone}) => ({tipo:'contacto', id, ...(only ? {version} : {}), titulo:name, ...(role ? {contexto:role} : {}), ...(phone ? {telefono:phone} : {}),
        cliente:ofClient(client_id, clients.get(client_id).name, cards.get(client_id)), url:`${PAGES.clients}?cliente=${encodeURIComponent(client_id)}&contacto=${id}`}));
    }) : [] },
    { fuente: 'herramientas', capability: null, search: async ({identity, session, query, usable}) => {
      if (!tools) return [];
      const results = [], words = wordsOf(read(query));
      for (const tool of await tools.published()) {
        if (session.tokens.provider === 'sonda' && tool.id !== session.tokens.toolId || usable && !usable.has(tool.id)) continue;
        if (await mayUse(identity, tool, toolPermissionOverride) && matches(words, fold(tool.titulo)))
          results.push({tipo:'herramienta', id:tool.id, titulo:tool.titulo, url:tool.ruta});
      }
      return results;
    }},
    { fuente: 'respuestas', capability: null, search: (asking, deadline = performance.now() + SEARCH_TIMEOUT_MS) => answers(context, asking, deadline) },
    // Whoever administers has the whole team in Administración, also who has no access any more. The rest already read who administers, wherever they lack a permission, and nobody else.
    { fuente: 'personas', capability: null, search: async asking => ofSomebody(asking) ? permissions.snapshot(async tx => {
      const {roles} = permissions, words = wordsOf(read(asking.query)), all = asking.identity.can_manage_roles === true;
      const team = await teamNow(tx, roles.membership, roles, {out:all});
      // The same names that they read there, and neither an identifier nor a photo, whose address has it.
      if (!all) return toAsk(team, roles, asking.identity).filter(({name}) => matches(words, fold(name))).map(({name}) => ({tipo:'persona', titulo:name, administra:true, url:`${PAGES.guias}?abrir=falta`}));
      const label = id => roles.matrix.roles.find(role => role.id === id)?.label ?? '';
      const found = team.filter(person => matches(words, fold(person.name + ' ' + label(person.role)))).slice(0, SEARCH_LIMIT + 1);
      const photos = await photosOf(tx, found.map(({id}) => id));
      return found.map(({id, name, role, out}) => ({tipo:'persona', id, titulo:name, ...(out ? {fuera:true} : {contexto:label(role)}), ...(photos.has(id) ? {foto:photos.get(id).src} : {}), url:`/equipo/?abre=${id}`}));
    }) : [] }
  ];
}

/** `mark`: what this person may do now, as one text (`permissions.mark`). Without it, or if it comes late, the answer does not have it. */
export async function search(adapters, context, timeoutMs = SEARCH_TIMEOUT_MS, mark = null) {
  const marked = mark && Promise.race([Promise.resolve().then(mark).catch(() => null), new Promise(resolve => { setTimeout(resolve, timeoutMs, null).unref(); })]);
  const sections = await Promise.all(adapters.map(async adapter => {
    let timer;
    try {
      const deadline = performance.now() + timeoutMs;
      const results = await Promise.race([
        Promise.resolve().then(() => adapter.search(context, deadline)),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), timeoutMs); })
      ]);
      return {fuente:adapter.fuente, estado:results.length > SEARCH_LIMIT ? 'parcial' : 'ok', resultados:results.slice(0, SEARCH_LIMIT)};
    } catch {
      return {fuente:adapter.fuente, estado:'error', resultados:[]};
    } finally { clearTimeout(timer); }
  }));
  const marks = await marked;
  return {schema_version:'oiksys-busqueda.v1', fuentes:sections, ...(marks ? {permisos:marks} : {})};
}
