-- The password literals never pass through argv, Compose or a shell.
DO $$
BEGIN
  EXECUTE format('CREATE ROLE bff LOGIN PASSWORD %L', pg_read_file('/run/secrets/bff'));
  EXECUTE format('CREATE ROLE authentik LOGIN PASSWORD %L', pg_read_file('/run/secrets/iam'));
END
$$;
CREATE DATABASE bff OWNER bff;
CREATE DATABASE authentik OWNER authentik;
REVOKE CONNECT ON DATABASE bff FROM PUBLIC;
REVOKE CONNECT ON DATABASE authentik FROM PUBLIC;
REVOKE CONNECT ON DATABASE postgres FROM PUBLIC;
