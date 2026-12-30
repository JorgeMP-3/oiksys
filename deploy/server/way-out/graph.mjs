// The only company reader. The application cannot submit a path, a field, a cursor or a picture address.
// Only a fresh GET built from the reviewed manifest may carry the key. Nothing from a failed response leaves here.
import { pixelPng } from "../../../src/pixel-png.mjs";

const MAX = 1024 * 1024, SIZE = { width: 1200, height: 1200, bytes: MAX };

export class KeyRefused extends Error {}
export class RateLimited extends Error {}

function reject(error) {
  if (error?.code === 190) throw new KeyRefused();
  if ([4, 17, 80000, 80004].includes(error?.code)) throw new RateLimited();
  throw Error();
}

async function bytes(url, type, signal, authorization) {
  const headers = { accept: type };
  if (authorization) headers.authorization = authorization;
  const response = await fetch(url, { headers, signal, redirect: "error" });
  if (authorization && response.status === 401) {
    await response.body?.cancel();
    throw new KeyRefused();
  }
  if (authorization && response.status === 429) {
    await response.body?.cancel();
    throw new RateLimited();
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
  if (graphError) reject(JSON.parse(raw)?.error);
  return raw;
}

export function graph({ origin, salida, account, key, repeated, signal }) {
  const [identity, first, legacy, ads, insights] = salida.rutas;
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
    if (body.error) reject(body.error);
    if (paging !== undefined && (!paging || typeof paging !== "object" || Array.isArray(paging))) throw Error();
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

  async function* pages(route, window) {
    const seen = new Set(), limit = Number(new URLSearchParams(route.query).get("limit"));
    let cursor = null;
    do {
      if (seen.has(cursor) || seen.size >= 12) throw Error();
      seen.add(cursor);
      const { body, next } = await get(route, window, cursor);
      if (!Array.isArray(body.data) || body.data.length > limit || body.data.some(row => row.account_id !== account)) throw Error();
      yield* body.data;
      cursor = next;
    } while (cursor);
  }

  async function read({ since, until, sinceFor }) {
    // The old application can only keep 401. Never let a different first advert replace it while upgrading.
    const all = new Map();
    let size = 0;
    for await (const row of pages(ads ?? first)) {
      const { id, account_id, adset_id, adset, effective_status, campaign, creative } = row;
      if (all.has(id) || (!ads && id !== "401")) throw Error();
      const format = creative.video_id ? "video" : creative.object_story_spec?.link_data?.child_attachments?.length > 1 ? "carousel" : "image";
      const advert = { id, account_id, adset_id, effective_status, campaign: { id: campaign.id, name: campaign.name },
        creative: { id: creative.id, title: creative.title, body: creative.body, format } };
      if (ads) {
        advert.starts = adset.start_time.slice(0, 10);
        advert.ends = adset.end_time?.slice(0, 10) ?? null;
      }
      const image = await picture(creative.image_url);
      if ((size += image.length) > 8 * MAX) throw Error();
      const start = sinceFor ? sinceFor(id) : since;
      if (start < since) since = start;
      all.set(id, { advert, days: [], image, ...(ads ? { since: start } : {}) });
    }
    if (!ads && !all.size) throw Error();
    // Request small, disjoint ranges. Keep the whole attempt private until every page has arrived.
    while (since <= until) {
      const end = new Date(Date.parse(since) + 34 * 864e5).toISOString().slice(0, 10);
      const window = { since, until: end < until ? end : until };
      for await (const row of pages(insights ?? legacy, window)) {
        const item = all.get(row.ad_id);
        if (!ads && !item) continue;
        if (!item || typeof row.date_start !== "string" || row.date_start !== row.date_stop
          || row.date_start < since || row.date_start > window.until) throw Error();
        // A longer catch-up for one advert must not replace older days of the others.
        if (!ads || row.date_start >= item.since) item.days.push(row);
      }
      since = new Date(Date.parse(end) + 864e5).toISOString().slice(0, 10);
    }
    const result = ads ? [...all.values()] : all.get("401");
    check(JSON.stringify(result));
    return result;
  }

  return { verify, read };
}
