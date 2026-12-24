import { el } from './dom.js';

export async function mountPersonalTokens(host, session) {
  const api = '/api/bff/v1/personal-tokens';
  const button = (text, action) => { const node = el('button', { class: 'ok-btn is-sm', type: 'button', text }); node.addEventListener('click', action); return node; };
  const title = () => el('h2', { class: 'ok-h2', text: 'Datos reales para herramientas' });
  let shown = null;
  async function load(message = '') {
    host.replaceChildren(title(), el('p', { role: 'status', text: 'Cargando…' }));
    let response;
    try { response = await fetch(api, { credentials: 'same-origin', cache: 'no-store' }); } catch { response = null; }
    // An answer nobody reads keeps its connection open: it is let go.
    if (response && !response.ok) response.body?.cancel().catch(() => {});
    if (response?.status === 404) { host.hidden = true; return; }
    host.hidden = false;
    if (!response?.ok) return host.replaceChildren(title(), el('p', { role: 'alert', text: response?.status === 403 ? 'Tu cuenta no tiene acceso.' : 'No se pueden cargar tus accesos ahora.' }));
    const data = await response.json();
    const card = el('div', { class: 'ok-card ok-block' },
      el('p', { text: 'Un token permite probar una herramienta con tus datos reales. Esos datos llegarán a tu ordenador portátil. Trátalos con cuidado.' }));
    const status = el('p', { role: 'status', text: message });
    const reauth = el('a', { class: 'ok-btn is-sm', href: '/auth/oidc/login?reauth=1&next=' + encodeURIComponent(location.pathname), text: 'Volver a identificarme' });
    const create = button('Crear token de 8 horas', async () => {
      create.disabled = true;
      try {
        const r = await fetch(api, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-csrf-token': session.csrf_token }, body: '{}' });
        if (r.ok) { shown = (await r.json()).token; return load('Token creado. Cópialo ahora: no volverá a mostrarse.'); }
        status.textContent = r.status === 403 ? 'Vuelve a identificarte para crear un token.' : r.status === 409 ? 'Ya tienes tres tokens activos.' : 'No se pudo crear el token.';
      } catch { status.textContent = 'No se pudo crear el token.'; }
      create.disabled = false;
    });
    card.append(reauth, document.createTextNode(' '), create, status);
    if (shown) card.append(el('p', { text: 'Copia este token ahora. No lo compartas ni lo guardes en la carpeta de la herramienta.' }), el('code', { text: shown }));
    const list = el('ul', { class: 'ok-list is-plain' });
    if (!data.tokens.length) list.append(el('li', { text: 'Aún no tienes tokens.' }));
    function addToken(token) {
      const row = el('li', { class: 'ok-item' }, el('span', { text: `${token.prefix}… · ${token.revoked_at ? 'Revocado' : token.expires_at <= Date.now() ? 'Caducado' : 'Caduca ' + new Date(token.expires_at).toLocaleString('es-ES')}` }));
      if (!token.revoked_at && token.expires_at > Date.now()) row.append(button('Revocar', async () => {
        try { const r = await fetch(`${api}/${token.id}`, { method: 'DELETE', credentials: 'same-origin', headers: { 'x-csrf-token': session.csrf_token } }); if (r.ok) { shown = null; return load('Token revocado.'); } } catch {}
        status.textContent = 'No se pudo revocar el token.';
      }));
      list.append(row);
    }
    for (const token of data.tokens) addToken(token);
    card.append(list);
    const history = el('details', {}, el('summary', { text: 'Actividad de mis tokens' }));
    const events = el('ul', { class: 'ok-list is-plain' });
    if (!data.audit.length) events.append(el('li', { text: 'Todavía no hay actividad.' }));
    const addEvent = event => events.append(el('li', { text: `${new Date(event.at).toLocaleString('es-ES')} · ${event.prefix}… · ${event.action === 'create' ? 'Creado' : event.action === 'revoke' ? 'Revocado' : 'Lectura'}${event.capability ? ` · ${event.capability}` : ''} · ${event.status}` }));
    for (const event of data.audit) addEvent(event);
    function more(part, next, append, container) {
      if (!next) return null;
      const control = button('Cargar más', async () => {
        control.disabled = true;
        try {
          const r = await fetch(`${api}?${new URLSearchParams({ part, cursor: next })}`, { credentials: 'same-origin', cache: 'no-store' });
          if (!r.ok) throw new Error();
          const page = await r.json();
          container.replaceChildren();
          for (const item of page[part]) append(item);
          status.textContent = part === 'tokens' ? 'Mostrando los siguientes tokens.' : 'Mostrando los siguientes eventos.';
          next = page[`${part}_next`];
          if (!next) control.remove(); else control.disabled = false;
        } catch { control.disabled = false; status.textContent = 'No se pudo cargar más. Vuelve a intentarlo.'; }
      });
      return control;
    }
    const moreTokens = more('tokens', data.tokens_next, addToken, list);
    if (moreTokens) card.append(moreTokens);
    history.append(events);
    const moreAudit = more('audit', data.audit_next, addEvent, events);
    if (moreAudit) history.append(moreAudit);
    card.append(history); host.replaceChildren(title(), card);
  }
  await load();
}
