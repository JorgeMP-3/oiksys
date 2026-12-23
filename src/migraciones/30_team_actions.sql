CREATE TABLE team_action_confirmations (
  id uuid PRIMARY KEY,
  person_id uuid NOT NULL,
  session_id text NOT NULL,
  tool_id uuid NOT NULL,
  tool_name text NOT NULL,
  tool_version text NOT NULL,
  capability text NOT NULL,
  capability_version text NOT NULL,
  owner text NOT NULL,
  target text NOT NULL,
  payload text NOT NULL,
  expires bigint NOT NULL,
  created_at bigint NOT NULL,
  used boolean NOT NULL DEFAULT false
);
CREATE INDEX team_action_confirmation_person ON team_action_confirmations (person_id, tool_id, created_at);
CREATE TABLE team_action_rate (person_id uuid NOT NULL, tool_id uuid NOT NULL, created_at bigint NOT NULL);
CREATE INDEX team_action_rate_window ON team_action_rate (person_id, tool_id, created_at);
CREATE TABLE team_action_attempts (
  confirmation_id uuid PRIMARY KEY REFERENCES team_action_confirmations(id),
  person_id uuid NOT NULL,
  tool_id uuid NOT NULL,
  capability text NOT NULL,
  idempotency_key uuid NOT NULL UNIQUE,
  status text NOT NULL CHECK (status IN ('en_curso', 'incierto', 'recibido', 'no_aplicada', 'error')),
  receipt text,
  error_code text,
  http_status integer,
  confirmed_at bigint NOT NULL,
  consult_only boolean NOT NULL DEFAULT false,
  retry_count integer NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  next_retry_at bigint NOT NULL DEFAULT 0,
  blocked_reason text CHECK (blocked_reason IS NULL OR blocked_reason = 'persona_inactiva'),
  lease_owner uuid,
  lease_until bigint NOT NULL DEFAULT 0,
  CHECK (blocked_reason IS NULL OR status = 'incierto')
);
CREATE INDEX team_action_retry_queue ON team_action_attempts (next_retry_at, confirmation_id)
  WHERE status IN ('en_curso', 'incierto') AND blocked_reason IS NULL;
ALTER TABLE identity_snapshots ADD COLUMN team_action_attempt uuid REFERENCES team_action_attempts(confirmation_id);
ALTER TABLE identity_snapshots DROP CONSTRAINT identity_snapshots_source;
ALTER TABLE identity_snapshots ADD CONSTRAINT identity_snapshots_source CHECK (num_nonnulls(session_id, personal_token_id, team_action_attempt) = 1);
