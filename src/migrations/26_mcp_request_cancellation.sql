-- Permanent identity-free request classification survives personal-data scrub.
ALTER TABLE mcp_consent_bindings ADD COLUMN final_kind text
  CHECK (final_kind IS NULL OR final_kind IN ('no_binding', 'revoked'));
