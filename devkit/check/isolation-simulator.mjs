import { start } from '../simulator/server.mjs';

try {
  const sim = await start({ port: 0, silent: true, tools: [process.argv[2]], isolateServers: true });
  process.send({ url: sim.url });
  process.on('message', async (message) => {
    if (message === 'state') {
      try { process.send({ state: await sim.state() }); } catch (error) { process.send({ error: error.message }); }
    }
    if (message === 'close') { await sim.close(); process.disconnect(); }
  });
} catch {
  process.exitCode = 1;
  process.disconnect();
}
