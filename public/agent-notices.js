// The module decides who can see each notice on every read; the shell only displays its response.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function parseAgentNotices(value) {
  if (value?.schema_version !== 'oiksys.agents.v2' || !Number.isInteger(value.unread) || value.unread < 0 || !Array.isArray(value.notices) || value.notices.length > 50) throw new Error('invalid_notices');
  return value.notices.map(item => {
    if (!UUID.test(item?.id ?? '') || !/^ag_[a-z2-7]{20}$/.test(item.agent_id ?? '') || typeof item.agent_name !== 'string'
      || typeof item.title !== 'string' || typeof item.body !== 'string' || typeof item.read !== 'boolean'
      || typeof item.created_at !== 'string' || !Number.isFinite(Date.parse(item.created_at))
      || !(item.link === null || typeof item.link === 'string' && /^\/(?!\/)[^\\\x00-\x1f]*$/.test(item.link))) throw new Error('invalid_notices');
    return item;
  });
}
// One read of the person's notices, for Inicio and Bandeja. A failure carries its HTTP status when there is one.
export async function readAgentNotices() {
  const response = await fetch('/api/agentes/v2/notices?limit=20', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(3000) });
  if (!response.ok) throw Object.assign(new Error('unavailable'), { status: response.status });
  return parseAgentNotices(await response.json());
}
export function mountAgentNotices({ section, list, csrf, text }) {
  let generation = 0;
  const node = (tag, text, look = '') => { const element = document.createElement(tag); element.className = look; element.textContent = text; return element; };
  async function load() {
    const current = ++generation;
    try {
      const notices = await readAgentNotices();
      if (current !== generation) return;
      const rows = notices.map(notice => {
        const row = node('li', '', 'ok-item'), actions = node('div', '', 'ok-app-actions');
        row.append(node('strong', notice.title, 'ok-item-title'), node('p', notice.body), node('small', notice.agent_name, 'ok-meta'));
        if (notice.link) { const link = node('a', text.open, 'ok-btn is-sm'); link.href = notice.link; actions.append(link); }
        if (!notice.read) {
          const button = node('button', text.markRead, 'ok-btn is-sm'); button.type = 'button';
          button.addEventListener('click', async () => {
            button.disabled = true;
            try {
              const response = await fetch(`/api/agentes/v2/notices/${notice.id}/read`, { method: 'POST', credentials: 'same-origin', cache: 'no-store',
                headers: { 'content-type': 'application/json', 'x-csrf-token': csrf() }, body: '{}', signal: AbortSignal.timeout(10000) });
              if (!response.ok) { if ([401, 403, 404, 503].includes(response.status)) { section.hidden = true; return; } throw new Error('unavailable'); }
              const value = await response.json();
              if (value.id !== notice.id || value.read !== true) throw new Error('invalid_response');
              await load();
            } catch { button.disabled = false; button.textContent = text.retryRead; }
          });
          actions.append(button);
        }
        if (notice.link || !notice.read) row.append(actions);
        return row;
      });
      list.replaceChildren(...(rows.length ? rows : [node('li', text.empty)]));
      section.hidden = false;
    } catch { if (current === generation) { list.replaceChildren(); section.hidden = true; } }
  }
  function clear() { generation++; list.replaceChildren(); section.hidden = true; }
  return { load, clear };
}
