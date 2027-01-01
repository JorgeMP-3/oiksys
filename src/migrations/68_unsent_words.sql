-- What a person has written in Inicio over something that waits for them, and has not sent (oiksys.unsent.v1). Only they read it.
CREATE TABLE oiksys_unsent (
  person text NOT NULL,
  -- What it is written over: `change:`, `send:`, `request:` or `say:`, and its identifier.
  thing text NOT NULL,
  words text NOT NULL CHECK (length(words) BETWEEN 2 AND 16000),
  mark uuid NOT NULL,
  at bigint NOT NULL,
  PRIMARY KEY (person, thing)
);
CREATE INDEX oiksys_unsent_thing ON oiksys_unsent (thing);

-- It goes with what it was written over, in the same step. It is here and not in the program so that the version before, which knows
-- nothing of these words, leaves none of them either.
CREATE FUNCTION oiksys_unsent_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM oiksys_unsent WHERE thing = 'change:' || NEW.id;
  RETURN NULL;
END
$$;
CREATE TRIGGER oiksys_unsent_change AFTER UPDATE OF result ON oiksys_proposals FOR EACH ROW
  WHEN (NEW.result <> 'prepared') EXECUTE FUNCTION oiksys_unsent_change();

CREATE FUNCTION oiksys_unsent_request() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.deleted_at IS NOT NULL OR NEW.answered_by IS NOT NULL THEN
    DELETE FROM oiksys_unsent WHERE thing IN ('send:' || NEW.id, 'request:' || NEW.id, 'say:' || NEW.id);
  ELSIF NEW.kind IS DISTINCT FROM OLD.kind THEN
    DELETE FROM oiksys_unsent WHERE thing = 'send:' || NEW.id;
  ELSIF NEW.drafted_connection IS NULL THEN
    -- They have kept their answer by hand. One of their agent leaves what they had half written.
    DELETE FROM oiksys_unsent WHERE thing = 'request:' || NEW.id AND person = NEW.drafted_by;
  END IF;
  RETURN NULL;
END
$$;
CREATE TRIGGER oiksys_unsent_request AFTER UPDATE OF deleted_at, answered_by, kind, draft_id ON oiksys_requests FOR EACH ROW
  WHEN (NEW.deleted_at IS NOT NULL OR NEW.answered_by IS NOT NULL OR NEW.kind IS DISTINCT FROM OLD.kind OR NEW.draft_id IS DISTINCT FROM OLD.draft_id)
  EXECUTE FUNCTION oiksys_unsent_request();

CREATE FUNCTION oiksys_unsent_message() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM oiksys_unsent WHERE thing = 'say:' || NEW.request_id AND person = NEW.person;
  RETURN NULL;
END
$$;
CREATE TRIGGER oiksys_unsent_message AFTER INSERT OR UPDATE OF sent ON oiksys_request_messages FOR EACH ROW
  WHEN (NEW.sent) EXECUTE FUNCTION oiksys_unsent_message();

-- Of whoever is not in the company any more nothing half written stays.
CREATE FUNCTION oiksys_unsent_person() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM oiksys_unsent WHERE person IN (NEW.id, NEW.plane_user_id);
  RETURN NULL;
END
$$;
CREATE TRIGGER oiksys_unsent_person AFTER UPDATE OF status ON oiksys_users FOR EACH ROW
  WHEN (NEW.status <> 'active') EXECUTE FUNCTION oiksys_unsent_person();
