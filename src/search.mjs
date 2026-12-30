// Search adapters query their owners on every request; they never build an index.
import { mayUse } from './tools.mjs';
import { SERVICES } from './installation.mjs';
import { myClients } from './my-clients.mjs';
import { clientPageOf } from '../public/_frame/v1/client-id.js';
import PAGES from '../public/_frame/v1/pages.js';

export const SEARCH_LIMIT = 10;
export const SEARCH_TIMEOUT_MS = 1000;
export const SEARCH_SOURCES = ['clientes', 'herramientas', 'respuestas'];

const fold = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const wordsOf = query => fold(query).split(/\s+/).filter(Boolean);
const matches = (words, text) => words.length > 0 && words.every(word => text.includes(word));
const sentences = new Intl.Segmenter('es', {granularity:'sentence'});
const letters = new Intl.Segmenter('es', {granularity:'grapheme'});

// PostgreSQL can rule out misses in Spanish text, including punctuation, currency signs and emoji.
// Other characters (including separate accent marks) still need the full Unicode comparison below.
// Encode every literal as a code point so even a query like «(.*)» is data, never pattern syntax.
const variants = { a:'áÁ', e:'éÉ', i:'íÍ', o:'óÓ', u:'úÚüÜ', n:'ñÑ' };
const other = String.raw`[^\u0001-\u007f\u00a0-\u00bf\u2002-\u206f\u20a0-\u20cf\U0001f000-\U0001faff${Object.values(variants).join('')}]`;
const literal = c => variants[c] ? `[${c}${variants[c]}]` : '\\U' + c.codePointAt(0).toString(16).padStart(8, '0');
function candidates(words) {
  return words.toSorted((a, b) => b.length - a.length).slice(0, 2).map(word => other + '|' + Array.from(word, literal).join(''));
}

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

function answer(row, words, previous) {
  const {id, client_id: client, name} = row;
  const [version, title, text] = previous ? [row.k_version, row.k_title, row.k_body] : [row.version, row.title, row.body];
  const body = fold(text), heading = fold(title);
  if (!matches(words, heading + ' ' + body)) return null;
  const word = words.find(one => !heading.includes(one)) ?? words.find(one => body.includes(one));
  const {excerpt, start, end} = passage(text, word ? body.indexOf(word) : 0, word?.length ?? 0);
  const url = clientPageOf(client, PAGES.clients, {id, version});
  if (!url) return null;
  return {tipo:'respuesta', id, titulo:`${name} · ${title}`, contexto:excerpt, ...(previous ? {anterior:true} : {}),
    url:word ? `${url}&desde=${start}&hasta=${end}` : url};
}

async function answers(context, identity, words, deadline) {
  if (identity.is_guest !== false || !words.length) return [];
  const results = [];
  await context.searchable(identity.id, candidates(words), deadline, row => {
    // All the words in one version. Prefer today's words when both match, and count the text only once.
    const found = answer(row, words, false) ?? (row.k_body && answer(row, words, true));
    if (found) results.push(found);
    return results.length > SEARCH_LIMIT;
  });
  return results;
}

// The older bff.clientes capability is specific to Ads. Search can also open a directory entry on its own.
async function clientRows(permissions, personId, includeDirectory) {
  return permissions.snapshot(async tx => {
    await permissions.checkCatalogue(personId, tx);
    const read = async app => {
      const { clientes: clients } = await permissions.clients(personId, app, 'leer', tx);
      if (!Array.isArray(clients)) throw new Error('permisos_invalidos');
      return new Set(clients);
    };
    const ads = await read('anuncios'), directory = includeDirectory ? await read('clientes') : null;
    const rows = await tx.query("SELECT id, name FROM oiksys_clients WHERE state = 'active' ORDER BY id");
    return rows.filter(row => ads.has(row.id) || directory?.has(row.id))
      .map(({id, name}) => ({id, name, ads: ads.has(id)}));
  });
}

export async function visibleClients(permissions, personId) {
  return (await clientRows(permissions, personId, false)).map(({id, name}) => ({id, name}));
}

export function searchAdapters({permissions, context, tools, toolPermission: toolPermissionOverride}) {
  const directory = identity => SERVICES.plane ? clientRows(permissions, identity.id, true)
    : myClients(permissions, identity, false).then(result => result.clients);
  return [
    { fuente: 'clientes', capability: SERVICES.plane ? 'bff.clientes@1' : 'bff.my-clients@1', search: async ({identity, query}) => {
      const words = wordsOf(query);
      return (await directory(identity)).filter(c => matches(words, fold(c.name))).map(c =>
        ({tipo:'cliente', id:c.id, titulo:c.name, url:`${c.ads ? '/anuncios/' : '/next/clientes/'}?cliente=${encodeURIComponent(c.id)}`}));
    }},
    { fuente: 'herramientas', capability: null, search: async ({identity, session, query}) => {
      if (!tools) return [];
      const results = [], words = wordsOf(query);
      for (const tool of await tools.published()) {
        if (session.tokens.provider === 'sonda' && tool.id !== session.tokens.toolId) continue;
        if (await mayUse(identity, tool, toolPermissionOverride) && matches(words, fold(tool.titulo)))
          results.push({tipo:'herramienta', id:tool.id, titulo:tool.titulo, url:tool.ruta});
      }
      return results;
    }},
    { fuente: 'respuestas', capability: null, search: ({identity, query}, deadline = performance.now() + SEARCH_TIMEOUT_MS) =>
      answers(context, identity, wordsOf(query), deadline) }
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
