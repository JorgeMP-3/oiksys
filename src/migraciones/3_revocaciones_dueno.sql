-- Who has claimed each revocation (#173): only its owner confirms it or returns it, even if its lease has expired and
-- another instance is sending it.
ALTER TABLE revocations ADD COLUMN lease_owner text;
