import { createHmac, randomUUID } from 'node:crypto';

// The caller authenticates the actor; authorization must be rechecked inside each transaction.
export class WhatsAppBindings {
  constructor(db, key, now = Date.now) {
    if (!Buffer.isBuffer(key) || key.length < 32) throw new Error('invalid_binding_key');
    this.db = db; this.key = key; this.now = now;
  }
  senderDigest(sender) {
    if (typeof sender !== 'string' || !/^\+[1-9][0-9]{7,14}$/.test(sender)) throw new Error('invalid_sender');
    return createHmac('sha256', this.key).update('whatsapp-sender-v1\0').update(sender).digest('hex');
  }
  async team(tx, personId) {
    const [row] = await tx.query(`SELECT CASE WHEN m.mode='1' THEN l.member_type='team' ELSE i.is_guest=false END AS is_team
      FROM local_membership_mode m LEFT JOIN local_membership l ON l.user_id=$1 LEFT JOIN identities i ON i.user_id=$1 WHERE m.id=1`, [personId]);
    return row?.is_team === true;
  }
  /** The lock of every change of role, before any row: who administers whom does not move until this ends. */
  settle(tx) { return tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))"); }
  async status(personId) {
    const [row] = await this.db.query("SELECT binding_id,state,version,last_four FROM whatsapp_bindings WHERE person_id=$1 AND state <> 'revoked'", [personId]);
    return row ?? { state: 'none' };
  }
  async enroll(personId, actorId, sender, authorized) {
    const digest = this.senderDigest(sender);
    return this.db.tx(async tx => {
      await this.settle(tx);
      const [person] = await tx.query('SELECT status FROM oiksys_users WHERE id=$1 FOR UPDATE', [personId]);
      if (person?.status !== 'active' || !await this.team(tx, personId) || !await authorized(tx)) return null;
      const [old] = await tx.query("SELECT binding_id FROM whatsapp_bindings WHERE person_id=$1 AND state <> 'revoked' FOR UPDATE", [personId]);
      if (old) {
        await tx.run("UPDATE whatsapp_bindings SET state='revoked',version=version+1,updated_at=$2 WHERE binding_id=$1", [old.binding_id, this.now()]);
        await this.audit(tx, personId, old.binding_id, actorId, 'revoked');
      }
      const id = randomUUID();
      await tx.run("INSERT INTO whatsapp_bindings(binding_id,person_id,sender_digest,last_four,state,version,updated_at) VALUES ($1,$2,$3,$4,'unverified',1,$5)", [id, personId, digest, sender.slice(-4), this.now()]);
      await this.audit(tx, personId, id, actorId, 'enrolled');
      return { binding_id: id, state: 'unverified', version: 1 };
    });
  }
  async confirm(personId, actorId, bindingId, version, authorized) {
    return this.db.tx(async tx => {
      await this.settle(tx);
      const [person] = await tx.query('SELECT status FROM oiksys_users WHERE id=$1 FOR UPDATE', [personId]);
      if (person?.status !== 'active' || !await this.team(tx, personId) || !await authorized(tx)) return false;
      const count = await tx.run("UPDATE whatsapp_bindings SET state='verified',version=version+1,updated_at=$4 WHERE person_id=$1 AND binding_id=$2 AND version=$3 AND state='unverified'", [personId,bindingId,version,this.now()]);
      if (!count) return false;
      await this.audit(tx, personId, bindingId, actorId, 'confirmed');
      return true;
    });
  }
  async optIn(personId, bindingId, version, authorized) {
    return this.db.tx(async tx => {
      const [person] = await tx.query('SELECT status FROM oiksys_users WHERE id=$1 FOR UPDATE', [personId]);
      if (person?.status !== 'active' || !await this.team(tx, personId) || !await authorized(tx)) return false;
      const count = await tx.run("UPDATE whatsapp_bindings SET state='opted_in',version=version+1,updated_at=$4 WHERE person_id=$1 AND binding_id=$2 AND version=$3 AND state='verified'", [personId,bindingId,version,this.now()]);
      if (!count) return false;
      await this.audit(tx, personId, bindingId, personId, 'opted_in');
      return true;
    });
  }
  async revoke(personId, actorId, authorized, recovery = false) {
    return this.db.tx(async tx => {
      await this.settle(tx);
      const [person] = await tx.query('SELECT status FROM oiksys_users WHERE id=$1 FOR UPDATE', [personId]);
      if (!person || !await authorized(tx)) return false;
      const [row] = await tx.query("SELECT binding_id FROM whatsapp_bindings WHERE person_id=$1 AND state <> 'revoked' FOR UPDATE", [personId]);
      if (!row) return false;
      await tx.run("UPDATE whatsapp_bindings SET state='revoked',version=version+1,updated_at=$2 WHERE binding_id=$1", [row.binding_id, this.now()]);
      await this.audit(tx, personId, row.binding_id, actorId, recovery ? 'recovered' : 'revoked');
      return true;
    });
  }
  async resolve(sender) {
    const rows = await this.db.query("SELECT b.person_id,b.binding_id,b.version AS binding_version FROM whatsapp_bindings b JOIN oiksys_users p ON p.id=b.person_id WHERE b.sender_digest=$1 AND b.state='opted_in' AND p.status='active' AND CASE WHEN (SELECT mode FROM local_membership_mode WHERE id=1)='1' THEN EXISTS (SELECT 1 FROM local_membership l WHERE l.user_id=p.id AND l.member_type='team') WHEN (SELECT mode FROM local_membership_mode WHERE id=1) IN ('0','sombra') THEN EXISTS (SELECT 1 FROM identities i WHERE i.user_id=p.id AND i.is_guest=false) ELSE false END", [this.senderDigest(sender)]);
    return rows.length === 1 ? rows[0] : null;
  }
  async check(personId, bindingId, version) {
    const rows = await this.db.query("SELECT 1 FROM whatsapp_bindings b JOIN oiksys_users p ON p.id=b.person_id WHERE b.person_id=$1 AND b.binding_id=$2 AND b.version=$3 AND b.state='opted_in' AND p.status='active' AND CASE WHEN (SELECT mode FROM local_membership_mode WHERE id=1)='1' THEN EXISTS (SELECT 1 FROM local_membership l WHERE l.user_id=p.id AND l.member_type='team') WHEN (SELECT mode FROM local_membership_mode WHERE id=1) IN ('0','sombra') THEN EXISTS (SELECT 1 FROM identities i WHERE i.user_id=p.id AND i.is_guest=false) ELSE false END", [personId,bindingId,version]);
    return rows.length === 1;
  }
  async audit(tx, personId, bindingId, actorId, action) {
    await tx.run('INSERT INTO whatsapp_binding_audit(person_id,binding_id,actor_id,action,at) VALUES ($1,$2,$3,$4,$5)', [personId,bindingId,actorId,action,this.now()]);
  }
}
