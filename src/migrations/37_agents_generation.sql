-- A connected agent is valid only while its person keeps the generation it was accepted with
-- (oiksys.agent-connections.v1). Whatever ends the access of a person changes it in the same transaction, so nobody
-- has to reach the connector. The trigger also covers the portal of the version before, after going back to it.
ALTER TABLE oiksys_users ADD COLUMN agents_generation uuid NOT NULL DEFAULT gen_random_uuid();
CREATE FUNCTION oiksys_agents_generation() RETURNS trigger AS $$
BEGIN
  IF OLD.status <> 'disabled' AND NEW.status = 'disabled' THEN
    NEW.agents_generation := gen_random_uuid();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER oiksys_agents_generation_trigger BEFORE UPDATE OF status ON oiksys_users
  FOR EACH ROW EXECUTE FUNCTION oiksys_agents_generation();

-- Without a sign-in the person cannot enter, and neither can their agents.
CREATE FUNCTION oiksys_agents_generation_unlink() RETURNS trigger AS $$
BEGIN
  UPDATE oiksys_users SET agents_generation = gen_random_uuid() WHERE id = OLD.user_id;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER oiksys_agents_generation_unlinked AFTER DELETE ON oiksys_identities
  FOR EACH ROW EXECUTE FUNCTION oiksys_agents_generation_unlink();
