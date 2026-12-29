// The only company reader. The application cannot submit a path, a field, a cursor or a picture address.
// Only a fresh GET built from the reviewed manifest may carry the key. Nothing from a failed response leaves here.
import { pixelPng } from "../../../src/pixel-png.mjs";

const MAX = 1024 * 1024, SIZE = { width: 1200, height: 1200, bytes: MAX };

export class KeyRefused extends Error {}

async function bytes(url, type, signal, authorization) {
  const headers = { accept: type };
  if (authorization) headers.authorization = authorization;
  const response = await fetch(url, { headers, signal, redirect: "error" });
  if (authorization && response.status === 401) {
    await response.body?.cancel();
    throw new KeyRefused();
  }
  const graphError = authorization && [400, 403].includes(response.status);
  if ((!graphError && response.status !== 200) || response.headers.get("content-type")?.split(";")[0] !== type) {
    await response.body?.cancel();
    throw Error();
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    if ((size += chunk.length) > MAX) throw Error();
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks);
  if (graphError) {
    if (JSON.parse(raw)?.error?.code === 190) throw new KeyRefused();
    throw Error();
  }
  return raw;
}

export function graph({ origin, salida, account, key, repeated, signal }) {
  const [identity, ads, insights] = salida.rutas;
  const check = value => { if (repeated(key)(value)) throw Error(); };

  async function get(route, window, cursor) {
    const query = new URLSearchParams(route.query);
    if (window) query.set("time_range", JSON.stringify(window));
    if (cursor) query.set("after", cursor);
    const url = origin + route.ruta.replace("{cuenta}", account) + "?" + query;
    check(url);
    const page = JSON.parse(await bytes(url, "application/json", signal, "Bearer " + key));
    // Some Graph continuations contain the key. Never follow, log or forward one. Take only the cursor.
    const { paging, ...body } = page;
    if (body.error?.code === 190) throw new KeyRefused();
    if (body.error || (paging !== undefined && (!paging || typeof paging !== "object" || Array.isArray(paging)))) throw Error();
    const more = paging?.next !== undefined, next = more ? paging.cursors?.after : null;
    if (more && (typeof paging.next !== "string" || !paging.next || typeof next !== "string" || !/^[a-zA-Z0-9_=-]{1,512}$/.test(next))) throw Error();
    check(JSON.stringify([body, next]));
    return { body, next };
  }

  async function picture(address) {
    const url = new URL(address);
    if (url.origin !== origin || url.username || url.password || url.search || url.hash
      || !url.pathname.startsWith(salida.clave.imagenes) || !/^[a-z0-9]{32}\.png$/.test(url.pathname.slice(salida.clave.imagenes.length))) throw Error();
    check(address);
    const raw = await bytes(url, "image/png", signal);
    check(raw);
    const clean = pixelPng(raw.toString("base64"), SIZE);
    if (!clean || clean.bytes.length > MAX) throw Error();
    check(clean.bytes);
    return clean.bytes.toString("base64");
  }

  async function verify() {
    const { body } = await get(identity);
    if (body.id !== "act_" + account || body.account_id !== account) throw Error();
    return body.currency;
  }

  async function read(window) {
    const { body } = await get(ads);
    const advert = body.data?.[0];
    if (!Array.isArray(body.data) || body.data.length !== 1 || advert.account_id !== account) throw Error();
    const { id, account_id, adset_id, effective_status, campaign, creative } = advert;
    const days = [], seen = new Set();
    let cursor = null;
    do {
      if (seen.has(cursor) || seen.size >= 12) throw Error();
      seen.add(cursor);
      const page = await get(insights, window, cursor);
      const rows = page.body.data;
      if (!Array.isArray(rows) || rows.length > 20 || rows.some(row => row.account_id !== account)) throw Error();
      days.push(...rows.filter(row => row.ad_id === advert.id));
      cursor = page.next;
    } while (cursor);
    const result = { advert: { id, account_id, adset_id, effective_status, campaign: { id: campaign.id, name: campaign.name },
      creative: { id: creative.id, title: creative.title, body: creative.body } }, days, image: await picture(creative.image_url) };
    check(JSON.stringify(result));
    return result;
  }

  return { verify, read };
}
