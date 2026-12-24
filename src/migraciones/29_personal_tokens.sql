CREATE TABLE personal_tokens (
  id text PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  prefix text NOT NULL,
  person_id text NOT NULL REFERENCES oiksys_users(id),
  created_at bigint NOT NULL,
  expires_at bigint NOT NULL,
  revoked_at bigint,
  scope text
);
CREATE INDEX personal_tokens_person ON personal_tokens(person_id);
CREATE INDEX personal_tokens_page ON personal_tokens(created_at DESC, id DESC);
CREATE INDEX personal_tokens_person_page ON personal_tokens(person_id, created_at DESC, id DESC);
ALTER TABLE identity_snapshots ALTER COLUMN session_id DROP NOT NULL;
ALTER TABLE identity_snapshots ADD COLUMN personal_token_id text REFERENCES personal_tokens(id);
ALTER TABLE identity_snapshots ADD CONSTRAINT identity_snapshots_source CHECK (num_nonnulls(session_id, personal_token_id) = 1);
CREATE TABLE personal_token_audit (
  id bigserial PRIMARY KEY,
  token_id text NOT NULL REFERENCES personal_tokens(id),
  prefix text NOT NULL,
  person_id text NOT NULL,
  actor_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('create', 'revoke', 'use')),
  capability text,
  status integer NOT NULL,
  at bigint NOT NULL
);
CREATE INDEX personal_token_audit_rate ON personal_token_audit(token_id, at) WHERE action = 'use';
CREATE INDEX personal_token_audit_page ON personal_token_audit(at DESC, id DESC);
CREATE INDEX personal_token_audit_person_page ON personal_token_audit(person_id, at DESC, id DESC);
CREATE TABLE personal_token_rates (
  id bigserial PRIMARY KEY,
  token_id text NOT NULL REFERENCES personal_tokens(id),
  used_at bigint NOT NULL
);
CREATE INDEX personal_token_rates_recent ON personal_token_rates(token_id, used_at);
CREATE TRIGGER personal_token_audit_append_only BEFORE UPDATE OR DELETE ON personal_token_audit FOR EACH ROW EXECUTE FUNCTION bff_append_only();
