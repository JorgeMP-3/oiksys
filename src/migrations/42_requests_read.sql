-- What an agent read of the requests (oiksys.requests.v1): `read`, one of them, and `listed`, the lists, which are of no request.
-- The version of the program before writes the same words as always and never reads this table.
ALTER TABLE oiksys_request_log DROP CONSTRAINT oiksys_request_log_action_check;
ALTER TABLE oiksys_request_log ALTER COLUMN request_id DROP NOT NULL;
ALTER TABLE oiksys_request_log ADD CONSTRAINT oiksys_request_log_action_check CHECK (action IN ('asked', 'drafted', 'discarded', 'approved', 'deleted', 'read', 'listed'));
ALTER TABLE oiksys_request_log ADD CONSTRAINT oiksys_request_log_request CHECK ((request_id IS NULL) = (action = 'listed'));
