// Legacy receipt storage can only record that no Plane grant was made.
import { ConsentBindings } from './mcp-consent-binding.mjs';

const unavailable = () => Object.assign(new Error('consent_binding_unavailable'), { status: 503, code: 'consent_binding_unavailable' });

export async function consentHandoffAssertion({ db, personId, sessionId, pending, resolver, now, signer, anchor }) {
  return db.tx(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('oiksys.identity-map'))");
    const [person] = await tx.query('SELECT status, agents_generation FROM oiksys_users WHERE id=$1 FOR UPDATE', [personId]);
    const active = async () => (await tx.query('SELECT 1 FROM sessions WHERE id=$1 AND expires>$2', [sessionId, now()])).length === 1;
    if (!person || person.status !== 'active' || !Number.isSafeInteger(pending.expires)
        || pending.expires <= now() || !await active() || !await anchor(tx)) throw unavailable();
    const store = new ConsentBindings({ db: tx, current: resolver.current, now });
    await store.unlinkedHandoff(pending.request);
    if (pending.expires <= now() || !await active()) throw unavailable();
    return signer({ userId: personId, agentsGeneration: person.agents_generation, request: pending.request, now: now() });
  });
}
