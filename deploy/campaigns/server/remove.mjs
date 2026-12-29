// For root, with the application running: what each piece takes of the disk, and one of them taken away for good («Campañas», docs/install.md).
//   docker exec oiksys-app-campaigns-1 node /server/remove.mjs [IDENTIFIER [--yes]]
import { DatabaseSync } from "node:sqlite";
import { pieces } from "./pieces.mjs";

const [id, yes] = process.argv.slice(2), kept = pieces(new DatabaseSync(process.env.CAMPAIGNS_DB ?? "/data/campaigns.db"), { retention: 730 });
const all = kept.weights(), line = (one) => `${one.id}  ${(one.bytes / 1024 ** 2).toFixed(1).padStart(7)} MB  ${String(one.versions).padStart(3)} versions  last ${new Date(one.at).toISOString().slice(0, 10)}  ${one.client}  ${one.name}`;
if (!id) console.log(all.map(line).join("\n") || "There are no pieces.");
else {
  const one = all.find((piece) => piece.id === id);
  if (!one) { console.error("There is no piece with that identifier."); process.exit(1); }
  if (yes === "--yes") kept.remove(id);
  console.log((yes === "--yes" ? "Taken away, with every version, picture and decision:" : "This would be taken away for good. Add --yes:") + "\n" + line(one));
}
