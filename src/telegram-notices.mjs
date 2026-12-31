// A notice by the bot of the company (docs/contracts/oiksys-telegram-v1.md, section 4). The portal says for whom, and nothing else:
// the way out has the words, the link and the Telegram of each person. Null in a company without that application.
import { answerOf, exact } from "./app-read-schema.mjs";
import { programState } from "./agent-programs.mjs";
import { INSTALLED } from "./modules.mjs";

export function telegramNotices({ permissions, signer, fetchImpl }) {
  const app = [...INSTALLED.values()].find(one => one.bot);
  if (!app || !signer?.allowsMember?.(app.id, "team")) return null;
  return {
    /** Whether this person may have them there, and whether whoever administers has it turned on. In the caller's snapshot. */
    async state(tx, person) {
      const found = await permissions.person(person, tx);
      if (found?.member_type !== "team" || found.permisos[app.id]?.leer !== "*") return null;
      return (await programState(tx, app.id)).enabled ? "on" : "off";
    },
    /** `sent`, `retry` or `mail`: what surely happened. Null: nobody knows. */
    async send(person) {
      try {
        const said = await answerOf(await fetchImpl(`http://gateway-${app.id}:8080/internal/notice`, { method: "POST", redirect: "error",
          headers: { "X-Oiksys-Identity": signer.notice(app.id, person) }, signal: AbortSignal.timeout(20_000) }));
        return ["sent", "retry", "mail"].find(one => exact(said, [one]) && said[one] === true) ?? null;
      } catch { return null; }
    },
  };
}
