// The door that Google has made for agents, in Gmail (docs/contracts/oiksys-mail-v1.md, «Google»): an MCP without sessions, where each call says everything again. Google may answer a call
// with a question for the person whose mail it is. That question is given to whoever called, and it is never answered here.
import { messageOf, textOf } from "../mcp-out/client.mjs";
import { Failure, NOT_TAKEN } from "./failure.mjs";
import { lineOf } from "./letter.mjs";

export const VERSION = "2026-07-28";
const MOST = 2 * 1024 * 1024, ABOUT = "io.modelcontextprotocol/", FIELD = "approval_choice";
/** What a person can answer to Google. Any other choice that comes is not shown. */
export const DENY = "DENY_ONCE", CHOICES = ["ALLOW_ONCE", "ALLOW_RESOURCE_ALWAYS", "ALLOW_OWNER_ALWAYS", "ALLOW_AUDIENCE_ALWAYS", "ALLOW_TOOL_ALWAYS", DENY];

const no = (code, more) => { throw new Failure(code, more); };
/** The two sentences with which Google refuses when what it says for programs does not come, as its guide writes them. */
const SAYS = new Map([["Action could not be completed. Your administrator has blocked third-party agents from performing this action.", "not_allowed"], ["Action canceled. The user declined the confirmation request.", "needs_confirmation"]]);
/**
 * Why the door refused a call that it understood. `undone`: Google says that it did nothing with it. What it says for programs goes first. Only without any of that are its sentences
 * looked at, and whole: another one may have inside the words of the letter.
 */
function refused({ content, _meta }) {
  const said = _meta?.["google.com/error"], why = (Array.isArray(said?.details) ? said.details : []).map((one) => one?.reason), text = (Array.isArray(content) ? content : []).map((one) => one?.text ?? "").join("\n");
  if (why.includes("AdminPolicyBlock")) no("not_allowed", { undone: true });
  if (why.includes("UserDeniedAction")) no("needs_confirmation", { undone: true });
  if (!said && SAYS.has(text.trim())) no(SAYS.get(text.trim()), { undone: true });
  if (said?.status === "NOT_FOUND") no("gone", { undone: true });
  if (said?.status === "RESOURCE_EXHAUSTED") no("try_later", { undone: true });
  if (["PERMISSION_DENIED", "UNAUTHENTICATED"].includes(said?.status)) no("not_allowed", { undone: true });
  if (["INVALID_ARGUMENT", "FAILED_PRECONDITION"].includes(said?.status)) no("unreachable", { undone: true });
  if (/\bnot found\b/i.test(text)) no("gone");
  no("unreachable", { refused: true });
}
/**
 * What Google asks: its words, whole, the answers that it takes, which of them `lasts` for the next times, and what has to go back with one. A choice that came without its name is `unnamed`.
 * It asks before it does anything: whatever comes in a question that is not understood, nothing was done.
 */
function questionOf({ inputRequests, requestState }) {
  const { message, requestedSchema } = inputRequests?.[FIELD]?.params ?? {}, { title, enum: ids, enumNames: names } = requestedSchema?.properties?.[FIELD] ?? {};
  const choices = (Array.isArray(ids) ? ids : []).map((id, n) => ({ id, label: lineOf(names?.[n], Infinity) ?? id, lasts: String(id).endsWith("_ALWAYS"), ...(lineOf(names?.[n], Infinity) ? {} : { unnamed: true }) })).filter(({ id }) => CHOICES.includes(id));
  if (typeof requestState !== "string" || !choices.length) no("unreachable", { undone: true });
  return { text: typeof message === "string" ? message : "", title: lineOf(title, Infinity) ?? "", choices, state: requestState };
}

/**
 * Gives how to call one action of the door.
 * @param {{ address: string, fetchImpl?: Function }} o
 */
export function doorOf({ address, fetchImpl = fetch }) {
  let last = 0;
  /**
   * `answer`, what the person chose of a question of before: `{ state, choice }`. The call has to be the same. `language`, in which Google asks, and says what is wrong.
   * `may`, whether the key may still leave: it goes in each call.
   * @returns `{ said }`, what the action gives, or `{ asks }`, the question
   */
  return async function call(name, values, { access, signal, may = () => true, answer = null, language = "en" }) {
    // There is no wait between this and the key that leaves.
    if (!may()) no("unreachable", { undone: true });
    const id = ++last, body = { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: values, ...(answer ? { requestState: answer.state, inputResponses: { [FIELD]: { action: "accept", content: { [FIELD]: answer.choice } } } } : {}),
      _meta: { [ABOUT + "protocolVersion"]: VERSION, [ABOUT + "clientInfo"]: { name: "OikSys", version: "1" }, [ABOUT + "clientCapabilities"]: { elicitation: { form: {} } } } } };
    let response;
    try {
      response = await fetchImpl(address, { method: "POST", redirect: "manual", signal, body: JSON.stringify(body), headers: { authorization: "Bearer " + access, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": VERSION, "accept-language": language } });
      const { status } = response;
      if (status === 429) no("try_later", { undone: true });
      // The key was renewed a moment ago, so it is not to blame: the company does not allow it, or its registration is not of an agent. Gmail also says 403 to too many questions.
      if (status === 401 || status === 403) no(/rate limit|quota/i.test(await textOf(response, 65536).catch(() => "")) ? "try_later" : "not_allowed", { undone: true });
      // A redirection is another address, and nobody accepted it.
      if (!response.ok) no("unreachable", { undone: NOT_TAKEN.includes(status) });
      const { id: whose, error, result } = await messageOf(response, id, MOST);
      if (whose !== id) no("unreachable");
      // It asks for something that this program said that it can do. Nothing was done.
      if (error?.code === -32021) no("needs_confirmation", { undone: true });
      if (error || !result || typeof result !== "object") no("unreachable");
      if (result.resultType === "input_required") return { asks: questionOf(result) };
      if (result.isError) refused(result);
      if (result.structuredContent && typeof result.structuredContent === "object") return { said: result.structuredContent };
      const texts = (Array.isArray(result.content) ? result.content : []).filter((one) => one?.type === "text"), said = texts.length === 1 ? JSON.parse(texts[0].text) : null;
      return said && typeof said === "object" ? { said } : no("unreachable");
    } catch (error) {
      throw error instanceof Failure ? error : new Failure("unreachable", { large: error?.large === true });
    } finally { await response?.body?.cancel().catch(() => {}); }
  };
}
