import { startFrame } from "./shell.js";
import T from "./es.js";

const session = await startFrame({ guestPage: true });
if (session) {
  const active = session.client_access === true;
  document.querySelector("[data-local-greeting]").textContent = active ? T.local.greeting(session.user.display_name) : T.local.closed;
  document.querySelector("[data-local-message]").textContent = active ? T.local.guestText : T.local.closedText;
}
