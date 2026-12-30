-- The name that the agent gave itself, as the other records of agents keep it. The ones of before stay without it.
-- The index is for the last thirty days, which is what a page shows.
ALTER TABLE oiksys_app_reads ADD COLUMN program text;
CREATE INDEX oiksys_app_reads_at ON oiksys_app_reads (at);
