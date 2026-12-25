import crypto from 'node:crypto';
import es from './es.mjs';

// The owner keeps tokens and idempotency state; the simulated broker owns tool confirmations.
export function commentOwner({ clients, can, now = Date.now }) {
  const previews = new Map(), keys = new Map();
  const fail = (status, code) => ({ status, body: { error: { code } } });
  const authorize = (person, client) => {
    if (!client || !person.clients.includes(client.alias) || !can(person, 'anuncios', 'leer', client)) return fail(404, 'not_found');
    if (!can(person, 'anuncios', 'editar', client)) return fail(403, 'forbidden');
  };
  return (person, clientRef, adId, input, key, fault) => {
    if (!input || !['vista_previa', 'aplicar', 'consultar'].includes(input.modo)) return fail(400, 'invalid_request');
    const fields = input.modo === 'vista_previa' ? 'cuerpo,modo' : input.modo === 'aplicar' ? 'confirm_token,cuerpo,modo' : 'confirm_token,modo';
    if (Object.keys(input).sort().join(',') !== fields) return fail(400, 'invalid_request');
    const client = clients.find(c => c.id === clientRef || c.oiksys_id === clientRef);
    if (input.modo === 'vista_previa') {
      const denied = authorize(person, client); if (denied) return denied;
      const content = input.cuerpo;
      if (!content || Object.keys(content).join(',') !== 'body' || typeof content.body !== 'string'
          || !content.body.trim() || content.body.trim().length > 500 || /[\u0000-\u001f\u007f\ud800-\udfff]/u.test(content.body.trim())) return fail(400, 'invalid_body');
      const ad = client.ads.find(item => item.id === adId); if (!ad) return fail(404, 'not_found');
      const token = crypto.randomBytes(32).toString('base64url'), expiry = now() + 300000;
      previews.set(token, { person: person.id, clientRef, ad, adId, body: content.body, name: ad.name, expiry, state: 'preview', key: null });
      return { status: 200, body: { schema_version: 'oiksys.vista-previa.v1', resumen: es.comment.summary(ad.name, client.name),
        detalles: [{ etiqueta: es.comment.label, valor: content.body.trim() }], confirm_token: token, expira: new Date(expiry).toISOString(), deshacer: true } };
    }
    const entry = previews.get(input.confirm_token);
    if (!entry || entry.person !== person.id || entry.clientRef !== clientRef || entry.adId !== adId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(key ?? '')) return fail(404, 'no_aplicada');
    if ((keys.has(key) && keys.get(key) !== input.confirm_token) || (entry.key && entry.key !== key)
        || (input.modo === 'aplicar' && JSON.stringify(input.cuerpo) !== JSON.stringify({ body: entry.body }))) return fail(409, 'idempotencia_en_conflicto');
    if (entry.state === 'applied') {
      if (input.modo === 'aplicar') { const denied = authorize(person, client); if (denied) return denied; }
      return { status: 200, body: entry.receipt };
    }
    if (input.modo === 'consultar') { entry.state = 'cancelled'; entry.key = key; keys.set(key, input.confirm_token); return fail(404, 'no_aplicada'); }
    if (entry.state !== 'preview') return fail(409, 'vista_previa_desactualizada');
    const denied = authorize(person, client); if (denied) return denied;
    if (entry.expiry <= now()) return fail(410, 'vista_previa_caducada');
    if (fault === 'desactualizada' || entry.ad.name !== entry.name) return fail(409, 'vista_previa_desactualizada');
    const id = crypto.randomUUID();
    entry.receipt = { schema_version: 'oiksys.recibo-accion.v1', recibo: id, resumen: es.comment.done(entry.ad.name), deshacer: true,
      deshacer_url: `/api/anuncios/v1/clients/${clientRef}/ads/${adId}/comments/${id}` };
    entry.state = 'applied'; entry.key = key; keys.set(key, input.confirm_token);
    return { status: 200, body: entry.receipt };
  };
}
