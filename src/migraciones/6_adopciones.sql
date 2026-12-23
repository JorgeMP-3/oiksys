-- Adopción de las cuentas de Plane (E2, oiksys#131): qué ejecución del kit creó cada persona y su vínculo. Deshacer
-- solo actúa sobre lo que esa misma ejecución creó; un vínculo previo nunca entra aquí. Una persona se adopta una
-- vez como mucho.
CREATE TABLE oiksys_adoptions (
  user_id text PRIMARY KEY REFERENCES oiksys_users (id),
  ejecucion text NOT NULL, issuer text NOT NULL, subject text NOT NULL,
  at bigint NOT NULL, actor text NOT NULL, undone_at bigint, undone_by text
);

-- Generación de cada vínculo: la pone la base, así que también un BFF anterior (que inserta con las cinco
-- columnas de siempre) le da una nueva al recrearlo. Una adopción solo vale para la generación que creó.
ALTER TABLE oiksys_identities ADD COLUMN generation uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE oiksys_adoptions ADD COLUMN link_generation uuid NOT NULL;
