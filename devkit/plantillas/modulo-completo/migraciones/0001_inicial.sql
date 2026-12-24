CREATE TABLE notes (id text PRIMARY KEY, owner text NOT NULL, text text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
