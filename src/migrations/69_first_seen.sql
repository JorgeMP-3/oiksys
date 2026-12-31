-- When each sign-in was used for the first time: whoever comes in for the first time sees who gave them what they have
-- (oiksys.bff-my-arrival.v1). Of whoever was already here nobody knows it, and it stays empty. The version before does not write it.
ALTER TABLE oiksys_identities ADD COLUMN first_seen bigint;
