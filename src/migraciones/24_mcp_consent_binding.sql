-- Durable MCP consent and terminal revocation on person disable.
CREATE TABLE mcp_consent_bindings (
  request_hash text PRIMARY KEY CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  user_id text, identity_issuer text, identity_subject text,
  identity_generation uuid, plane_user_id uuid, plane_link_generation uuid,
  link_issuer text, link_subject text, plane_link_id uuid,
  workspace_slug text, handoff_at bigint, handoff_expires_at bigint,
  connection_id uuid UNIQUE, receipt_id uuid UNIQUE, accepted_at bigint,
  consent_version text, consent_hash text,
  completed_receipt_id uuid UNIQUE, completed_at bigint,
  state text NOT NULL CHECK (state IN ('pending', 'accepted', 'completed', 'terminal')),
  terminal_at bigint, plane_revoke_pending boolean NOT NULL DEFAULT false,
  revocation_id uuid UNIQUE, plane_ack_at bigint, plane_ack_summary text, plane_ack_received_at bigint,
  CHECK (state = 'terminal' OR (user_id IS NOT NULL AND identity_issuer IS NOT NULL AND identity_subject IS NOT NULL
    AND identity_generation IS NOT NULL AND plane_user_id IS NOT NULL AND plane_link_generation IS NOT NULL
    AND link_issuer IS NOT NULL AND link_subject IS NOT NULL AND plane_link_id IS NOT NULL
    AND workspace_slug IS NOT NULL AND handoff_at IS NOT NULL AND handoff_expires_at IS NOT NULL))
);
CREATE TABLE mcp_consent_receipts (
  receipt_id uuid PRIMARY KEY,
  request_hash text NOT NULL REFERENCES mcp_consent_bindings (request_hash),
  kind text NOT NULL CHECK (kind IN ('accepted', 'completed'))
);

-- A disable is terminal even if MCP is offline throughout the disabled period.
-- The status change and the pending Plane revocations commit or roll back together.
CREATE FUNCTION mcp_consent_on_user_disable() RETURNS trigger AS $$
BEGIN
  IF OLD.status <> 'disabled' AND NEW.status = 'disabled' THEN
    UPDATE mcp_consent_bindings SET state = 'terminal',
      terminal_at = floor(extract(epoch FROM clock_timestamp()) * 1000)::bigint,
      plane_revoke_pending = (connection_id IS NOT NULL)
      WHERE user_id = NEW.id AND state <> 'terminal';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER mcp_consent_user_disabled AFTER UPDATE OF status ON oiksys_users
  FOR EACH ROW EXECUTE FUNCTION mcp_consent_on_user_disable();
