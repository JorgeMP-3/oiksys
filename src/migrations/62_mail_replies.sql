-- A reply belongs to a person alone. Revoking either consent invalidates the draft even after a new consent.
ALTER TABLE oiksys_proposals ADD COLUMN mail_read_grant bigint;
ALTER TABLE oiksys_proposal_parts ALTER COLUMN client_id DROP NOT NULL;
