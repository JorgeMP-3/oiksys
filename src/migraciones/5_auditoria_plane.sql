-- Audit of the identity map (#217): the event that links a person with Plane also keeps the chosen Plane UUID, to
-- reconstruct which account was linked even if it changes later.
ALTER TABLE oiksys_identity_audit ADD COLUMN plane_user_id text;
