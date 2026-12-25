-- Settings of the platform through oiksys.config.v1 (#205): one value per key, in JSON, and who changed it. With no
-- row, the first value of src/settings.mjs counts: the migration decides no value.
CREATE TABLE settings (key text PRIMARY KEY, value text NOT NULL, updated_by text NOT NULL, updated_at bigint NOT NULL);
CREATE TABLE settings_audit (
  id bigserial PRIMARY KEY, actor_id text NOT NULL, key text NOT NULL,
  previous_value text, new_value text NOT NULL, changed_at bigint NOT NULL);
