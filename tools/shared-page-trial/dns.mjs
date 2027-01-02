import { createSocket } from "node:dgram";
import { once } from "node:events";

// Loopback DNS for one isolated network namespace. Record only our reserved
// names. Answer NXDOMAIN without forwarding, including for browser background traffic.
export async function listen() {
  const socket = createSocket("udp4"), queries = [];
  socket.on("message", (packet, peer) => {
    if (packet.length < 17 || packet.readUInt16BE(4) !== 1) return;
    let offset = 12;
    const labels = [];
    while (packet[offset]) {
      const length = packet[offset++];
      if (length > 63 || offset + length > packet.length) return;
      labels.push(packet.toString("ascii", offset, offset + length));
      offset += length;
    }
    if (offset + 5 > packet.length) return;
    const host = labels.join(".").toLowerCase();
    if (host.endsWith(".trial.test")) queries.push(host);
    const reply = packet.subarray(0, offset + 5);
    reply.writeUInt16BE(0x8183, 2);
    reply.fill(0, 6, 12);
    socket.send(reply, peer.port, peer.address);
  });
  socket.bind(53, "127.0.0.1");
  await once(socket, "listening");
  return { queries, close: () => socket.close() };
}
