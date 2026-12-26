-- A cold copy keeps the PostgreSQL system identifier. A logical restore
-- copies this row to a different transaction counter and must fail at COPY.
ALTER TABLE eventos_salida_poda ADD COLUMN cluster_id bigint NOT NULL
  DEFAULT (pg_control_system()).system_identifier
  CONSTRAINT outbox_requires_physical_backup CHECK (cluster_id = (pg_control_system()).system_identifier);

-- Keep the marker even before the first prune. (0, 0) is the initial cursor.
INSERT INTO eventos_salida_poda (txid, seq) VALUES ('0', 0) ON CONFLICT (unica) DO NOTHING;
