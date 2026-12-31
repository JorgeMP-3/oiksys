-- An attempt never displaces a working version until it has compiled and consent is checked again.
CREATE TABLE oiksys_private_pages (
  id uuid PRIMARY KEY,
  person_id text NOT NULL REFERENCES oiksys_users(id) ON DELETE CASCADE,
  opened bigint NOT NULL, revision uuid NOT NULL, source text NOT NULL,
  state text NOT NULL CHECK (state IN ('building', 'busy', 'invalid', 'ready')),
  diagnostic text,
  displayed uuid, title text, script text, style text
);
CREATE INDEX private_pages_of ON oiksys_private_pages(person_id);
CREATE INDEX private_pages_idle ON oiksys_private_pages(opened);
CREATE TABLE oiksys_private_builds (
  person_id text NOT NULL REFERENCES oiksys_users(id) ON DELETE CASCADE, at bigint NOT NULL
);
CREATE INDEX private_builds_at ON oiksys_private_builds(at);

-- A disabled or detached account loses its drafts immediately, even across a rollback.
CREATE FUNCTION discard_private_pages() RETURNS trigger AS $$
DECLARE departed text;
BEGIN
  IF TG_TABLE_NAME='oiksys_users' THEN departed := OLD.id;
  ELSE departed := OLD.user_id;
  END IF;
  DELETE FROM oiksys_private_pages WHERE person_id=departed;
  DELETE FROM oiksys_private_builds WHERE person_id=departed;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER private_pages_departure AFTER UPDATE ON oiksys_users
  FOR EACH ROW WHEN (NEW.status='disabled')
  EXECUTE FUNCTION discard_private_pages();
CREATE TRIGGER private_pages_unlink AFTER DELETE ON oiksys_identities
  FOR EACH ROW EXECUTE FUNCTION discard_private_pages();
CREATE TRIGGER private_pages_demote AFTER UPDATE OF member_type ON local_membership
  FOR EACH ROW WHEN (NEW.member_type='client') EXECUTE FUNCTION discard_private_pages();
CREATE TRIGGER private_pages_exit AFTER DELETE ON local_membership
  FOR EACH ROW EXECUTE FUNCTION discard_private_pages();
