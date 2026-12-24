import { arrancar } from '../simulador/servidor.mjs';

try {
  const sim = await arrancar({ puerto: 0, silencioso: true, herramientas: [process.argv[2]], aislarServidores: true });
  process.send({ url: sim.url });
  process.on('message', async (message) => {
    if (message === 'estado') {
      try { process.send({ state: await sim.estado() }); } catch (error) { process.send({ error: error.message }); }
    }
    if (message === 'cerrar') { await sim.cerrar(); process.disconnect(); }
  });
} catch {
  process.exitCode = 1;
  process.disconnect();
}
