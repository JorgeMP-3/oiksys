-- Delivery to a person's agent. No task text or application response is kept.
CREATE TABLE oiksys_app_reads (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  person_id text NOT NULL, connection_id uuid NOT NULL, operation text NOT NULL,
  clients text NOT NULL CHECK (jsonb_typeof(clients::jsonb) = 'array'),
  at bigint NOT NULL
);
CREATE TRIGGER oiksys_app_reads_append_only BEFORE UPDATE OR DELETE ON oiksys_app_reads FOR EACH ROW EXECUTE FUNCTION bff_append_only();
