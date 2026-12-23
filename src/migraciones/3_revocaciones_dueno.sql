-- Quién tiene reclamada cada revocación (#173, revisión de cx4): solo su dueño confirma o la devuelve,
-- aunque su lease haya vencido y otra instancia la esté enviando.
ALTER TABLE revocations ADD COLUMN lease_owner text;
