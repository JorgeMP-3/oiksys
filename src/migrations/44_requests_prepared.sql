-- A question that an agent has written and its person has not sent yet (oiksys.requests.v1): `prepared` in the log, and the same word
-- as `kind` in its row, which the version of the program before does not know: there it is as if it did not exist, and nobody gets it.
ALTER TABLE oiksys_request_log DROP CONSTRAINT oiksys_request_log_action_check;
ALTER TABLE oiksys_request_log ADD CONSTRAINT oiksys_request_log_action_check CHECK (action IN ('asked', 'drafted', 'discarded', 'approved', 'deleted', 'read', 'listed', 'prepared'));
