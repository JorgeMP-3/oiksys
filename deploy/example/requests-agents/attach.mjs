// Joins its input and output to the socket of a server that is already open: node attach.mjs PATH. It is what live.mjs
// runs inside the container where that server is.
import { connect } from "node:net";

const socket = connect(process.argv[2]);
socket.on("error", error => { console.error(error.message); process.exit(1); });
socket.on("close", () => process.exit(0));
process.stdin.pipe(socket);
socket.pipe(process.stdout);
