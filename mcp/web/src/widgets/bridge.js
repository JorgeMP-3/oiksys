// MCP Apps bridge (spec 2026-01-26) with the host, through postMessage and without an SDK: it only listens to what the
// host sends. It calls no tools and asks the network for nothing; the host's default CSP would not allow it either.
const VERSION = '2026-01-26';

export function connect({ app, onContext, onResult, onCancel }) {
  const host = window.parent;
  let nextId = 1;
  const pending = new Map();
  const send = message => host.postMessage({ jsonrpc: '2.0', ...message }, '*');
  const request = (method, params) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    send({ id, method, params });
  });

  window.addEventListener('message', ({ source, data }) => {
    if (source !== host || !data || data.jsonrpc !== '2.0') return;
    if ('id' in data && !('method' in data)) {
      const handler = pending.get(data.id);
      if (!handler) return;
      pending.delete(data.id);
      return 'error' in data ? handler.reject(data.error) : handler.resolve(data.result);
    }
    const { id, method, params } = data;
    if (method === 'ui/notifications/tool-result') onResult(params ?? {});
    else if (method === 'ui/notifications/tool-cancelled') onCancel();
    else if (method === 'ui/notifications/host-context-changed') onContext(params ?? {});
    else if (id !== undefined && (method === 'ping' || method === 'ui/resource-teardown')) send({ id, result: {} });
    else if (id !== undefined) send({ id, error: { code: -32601, message: 'Method not found' } });
  });

  // After the greeting, it tells the host the height of the content; the inline card does not scroll inside.
  const observeSize = () => {
    let lastSize = '';
    new ResizeObserver(() => {
      const { scrollWidth: width, scrollHeight: height } = document.documentElement;
      const size = `${width}x${height}`;
      if (size === lastSize) return;
      lastSize = size;
      send({ method: 'ui/notifications/size-changed', params: { width, height } });
    }).observe(document.documentElement);
  };

  request('ui/initialize', {
    appInfo: { name: app, version: '1.0.0' },
    appCapabilities: { availableDisplayModes: ['inline'] },
    protocolVersion: VERSION,
  }).then(result => {
    onContext(result?.hostContext ?? {});
    send({ method: 'ui/notifications/initialized', params: {} });
    observeSize();
  }, () => {
    send({ method: 'ui/notifications/initialized', params: {} });
    observeSize();
  });
}
