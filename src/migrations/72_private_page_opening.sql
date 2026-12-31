-- Only the portal records when it first serves a displayed revision to its author.
-- Earlier successful builds may hold a frame's report or its time. Discard both.
ALTER TABLE oiksys_private_pages ADD COLUMN first_opened bigint;
UPDATE oiksys_private_pages SET diagnostic=NULL WHERE state='ready' AND diagnostic IS NOT NULL;
