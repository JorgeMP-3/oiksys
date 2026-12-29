// The portal sends no session, path or credentials to either service.
import { request } from "node:http";

function ask(service, path, operation) {
  return new Promise((resolve, reject) => {
    const req = request({ socketPath: "/run/" + service + "/portal.sock", path, method: "POST", timeout: 80_000 }, async res => {
      try {
        let text = "";
        for await (const part of res.setEncoding("utf8")) {
          text += part;
          if (text.length > 256) throw new Error("invalid_reply");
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
};
