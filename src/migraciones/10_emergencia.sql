-- Only hashes of emergency codes; the exchange and its audit share a transaction.
CREATE TABLE emergency_codes (id text PRIMARY KEY, user_id text NOT NULL REFERENCES oiksys_users (id), expires bigint NOT NULL);
