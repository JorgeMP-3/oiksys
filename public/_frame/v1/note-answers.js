// OikSys frame v1 · somebody asked something, and the answer that was prepared comes from a note of this client: it is seen under that
// note, and whoever may approve it answers with the note as it is (docs/contracts/oiksys-requests-v1.md, «The source of a draft»). To
// answer with other words, Inicio. No DOM here (tests/note-answers.test.mjs): note-answers-view.js draws it.
import { addressOf, problemOf, sameWords, SCHEMA, yes } from "./requests.js";

/** The questions of a client that wait for whoever looks, from what Inicio has: the ones that their own agent has prepared to send are not answers. */
export const askedOf = (rows) => rows.filter(({ row, place }) => place === "mine" && row.source === "requests" && row.kind === "decision" && !row.prepared).map(({ row }) => row);

/**
 * What is said under a note about one question, or null when that question is not of this note.
 * @param {object} request  as the server gives it, whole
 * @param {{ id: string, version: number, text: string }} text  the note, as it is drawn
 */
export function underNote(request, text) {
  const { draft, may, review } = request ?? {}, source = draft?.source;
  if (request?.state !== "drafted" || source?.text?.id !== text.id) return null;
  // Whoever says yes has this version in front, and it is the one that would go.
  const now = source.text.version === text.version, own = sameWords(draft.text, source.text.text);
  return { id: request.id, question: request.question, asker: request.asked_by, at: request.asked_at, by: request.drafted_by, program: request.drafted_program, changed: source.changed === true,
    words: own ? null : draft.text, press: now && may?.approve?.still_right && review?.known ? { url: addressOf(request.id, "/approve"), body: { draft_id: draft.id, known: review.known, choice: "still_right", text_id: text.id } } : null };
}

/**
 * @param {{ read: (url: string) => Promise<any>, tell: () => void }} o
 */
export function createNoteAnswers({ read, tell }) {
  const all = new Map(), keyOf = (row) => `${row.id} ${row.at ?? ""}`;
  async function look(row) {
    const key = keyOf(row);
    all.set(row.id, { key, request: all.get(row.id)?.request ?? null, read: false });
    const body = await read(addressOf(row.id)).catch(() => null), now = all.get(row.id);
    if (now?.key !== key) return;
    // What could not be read is in Inicio all the same: here it is only not beside its note.
    now.read = true;
    now.request = body?.schema_version === SCHEMA && body.request?.id === row.id ? body.request : null;
    tell();
  }
  return {
    /** To be called when what waits may be another thing: only what is new is read. */
    seen(rows) { for (const row of askedOf(rows)) if (all.get(row.id)?.key !== keyOf(row)) look(row); },
    /** Whether some of what waits now has not been read yet, so nobody knows under which note it goes. */
    reading: (rows) => askedOf(rows).some(({ id }) => !all.get(id)?.read),
    /** The questions whose answer comes from this note, of the ones that wait now. */
    of: (rows, text) => askedOf(rows).map(({ id }) => underNote(all.get(id)?.request, text)).filter(Boolean),
    /** Something of it is not as it was: it is read again. */
    again: (id) => { const one = all.get(id); if (one) look({ id, at: one.key.slice(id.length + 1) }); },
  };
}

/** Sends the answer: what `createDecisions` runs when the six seconds are over. */
export const sendAnswer = (send) => async ({ press }) => {
  const answer = await send(press.url, press.body, "POST", { keepalive: true }).catch(() => null);
  return yes(answer) ? { ok: true } : { ok: false, problem: { kind: problemOf(answer) } };
};
