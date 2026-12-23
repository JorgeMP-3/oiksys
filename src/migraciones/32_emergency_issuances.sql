-- One row per emergency issuance (#1544): a non-secret reference, kept with its code, its session and its audit rows, so
-- one issuance can be read, closed or revoked without touching any other session. Additive: an image that does not know
-- the table still emits (positional INSERT into emergency_codes) and redeems; the reference is then simply absent.
CREATE TABLE emergency_issuances (
  id text PRIMARY KEY CHECK (id ~ '^emg_[0-9a-f]{16}$'),
  user_id text NOT NULL REFERENCES oiksys_users (id),
  code_id text NOT NULL UNIQUE,
  issued_at bigint NOT NULL,
  code_expires bigint NOT NULL,
  redeemed_at bigint,
  session_id text UNIQUE,
  revoked_at bigint,
  closed_at bigint,
  -- Set when emit purges this issuance's expired code row: only then is a missing, unredeemed code known to be expired.
  code_purged_at bigint,
  -- Set when a redeem consumed the code but refused the person (no longer active or administering): terminal, no session.
  rejected_at bigint,
  CHECK ((redeemed_at IS NULL) = (session_id IS NULL)),
  CHECK (revoked_at IS NULL OR redeemed_at IS NULL),
  CHECK (closed_at IS NULL OR redeemed_at IS NOT NULL),
  CHECK (rejected_at IS NULL OR (redeemed_at IS NULL AND revoked_at IS NULL))
);
ALTER TABLE emergency_codes ADD COLUMN issuance text REFERENCES emergency_issuances (id);
ALTER TABLE oiksys_identity_audit ADD COLUMN issuance text;
