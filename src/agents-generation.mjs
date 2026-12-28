// The generation of a person (oiksys.agent-connections.v1): changing it ends every agent they have connected, also
// with the connector down. Disabling a person or withdrawing their sign-in changes it in the database (migration 37).

// `tx`: the transaction of the act that ends the access.
export const endAgents = (tx, userId) => tx.run("UPDATE oiksys_users SET agents_generation=gen_random_uuid() WHERE id=$1", [userId]);

// After restoring a backup, before anything opens: none of the connections it carries is valid. Repeating it is harmless.
export const endAllAgents = db => db.run("UPDATE oiksys_users SET agents_generation=gen_random_uuid()");
