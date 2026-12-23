-- Solo hashes de códigos de emergencia; el canje y su auditoría comparten transacción.
CREATE TABLE emergency_codes (id text PRIMARY KEY, user_id text NOT NULL REFERENCES oiksys_users (id), expires bigint NOT NULL);
