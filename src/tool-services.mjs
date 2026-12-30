// The portal sends no session or path to either service. The only credential that goes by is the code of a new connection.
import { request } from "node:http";

function ask(service, path, operation) {
  return new Promise((resolve, reject) => {
    const req = request({ socketPath: "/run/" + service + "/portal.sock", path, method: "POST", timeout: 80_000 }, async res => {
      try {
        let text = "";
        for await (const part of res.setEncoding("utf8")) {
          text += part;
          if (text.length > 1024) throw new Error("invalid_reply");
        }
        const value = JSON.parse(text);
        if (res.statusCode !== 200) throw new Error(value.error);
        resolve(value);
      } catch (error) { reject(error); }
    });
    req.on("timeout", () => req.destroy(new Error("timeout"))).on("error", reject).end(JSON.stringify(operation));
  });
}

export const toolServices = {
  requireRebuild: true,
  look: () => ask("collector", "/look").catch(() => ({ state: "failed" })),
  publish: operation => ask("publisher", "/publish", operation),
  // What an owner decides of the connection with GitHub (src/tool-connection.mjs). The key and the code stay on the other side.
  pages: "https://github.com",
  connection: () => ask("collector", "/connection"),
  connect: value => ask("collector", "/connect", value),
  finish: () => ask("collector", "/finish"),
  disconnect: value => ask("collector", "/disconnect", value),
};
