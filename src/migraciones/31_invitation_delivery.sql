ALTER TABLE invitations
  ADD COLUMN expires_at bigint,
  ADD COLUMN failure_reason text CHECK (failure_reason IN ('rejected', 'unavailable')),
  ADD COLUMN plane_requested boolean NOT NULL DEFAULT false;
