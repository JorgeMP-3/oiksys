-- Keep the same delivery request across a lost response. No email, code or session data.
CREATE TABLE pending_recoveries (
  user_id text PRIMARY KEY REFERENCES oiksys_users(id),
  issuer text NOT NULL,
  subject text NOT NULL,
  request_id uuid NOT NULL UNIQUE,
  requested_at bigint NOT NULL
);

-- A local disable must commit even when the accounts gateway is down.
ALTER TABLE invitations ADD COLUMN suspension_pending boolean NOT NULL DEFAULT false;
