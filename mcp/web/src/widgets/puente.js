// MCP Apps bridge (spec 2026-01-26) with the host, through postMessage and without an SDK: it only listens to what the
// host sends. It calls no tools and asks the network for nothing; the host's default CSP would not allow it either.
const VERSION = '2026-01-26';

export function conectar({ app, alContexto, alResultado, alCancelar }) {
  const host = window.parent;
  let siguiente = 1;
  const pendientes = new Map();
  const enviar = mensaje => host.postMessage({ jsonrpc: '2.0', ...mensaje }, '*');
  const pedir = (method, params) => new Promise((resolve, reject) => {
    const id = siguiente++;
    pendientes.set(id, { resolve, reject });
    enviar({ id, method, params });
  });

  window.addEventListener('message', ({ source, data }) => {
    if (source !== host || !data || data.jsonrpc !== '2.0') return;
    if ('id' in data && !('method' in data)) {
      const espera = pendientes.get(data.id);
      if (!espera) return;
      pendientes.delete(data.id);
      return 'error' in data ? espera.reject(data.error) : espera.resolve(data.result);
    }
    const { id, method, params } = data;
    if (method === 'ui/notifications/tool-result') alResultado(params ?? {});
    else if (method === 'ui/notifications/tool-cancelled') alCancelar();
    else if (method === 'ui/notifications/host-context-changed') alContexto(params ?? {});
    else if (id !== undefined && (method === 'ping' || method === 'ui/resource-teardown')) enviar({ id, result: {} });
    else if (id !== undefined) enviar({ id, error: { code: -32601, message: 'Method not found' } });
  });

  // After the greeting, it tells the host the height of the content; the inline card does not scroll inside.
  const observar = () => {
    let ultimo = '';
    new ResizeObserver(() => {
      const { scrollWidth: width, scrollHeight: height } = document.documentElement;
      const tam = `${width}x${height}`;
      if (tam === ultimo) return;
      ultimo = tam;
      enviar({ method: 'ui/notifications/size-changed', params: { width, height } });
    }).observe(document.documentElement);
  };

  pedir('ui/initialize', {
    appInfo: { name: app, version: '1.0.0' },
    appCapabilities: { availableDisplayModes: ['inline'] },
    protocolVersion: VERSION,
  }).then(resultado => {
    alContexto(resultado?.hostContext ?? {});
    enviar({ method: 'ui/notifications/initialized', params: {} });
    observar();
  }, () => {
    enviar({ method: 'ui/notifications/initialized', params: {} });
    observar();
  });
}
