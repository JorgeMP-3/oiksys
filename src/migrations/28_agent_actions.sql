-- App-specific actions are validated by the BFF; keep the database boundary equally strict.
ALTER TABLE permisos_rol DROP CONSTRAINT permisos_rol_action_check;
ALTER TABLE permisos_rol ADD CONSTRAINT permisos_rol_action_check CHECK (
  (app = 'agente' AND action IN ('usar', 'contexto', 'crear', 'administrar')) OR
  (app <> 'agente' AND action IN ('leer', 'editar', 'borrar'))
);
ALTER TABLE permisos_persona DROP CONSTRAINT permisos_persona_action_check;
ALTER TABLE permisos_persona ADD CONSTRAINT permisos_persona_action_check CHECK (
  (app = 'agente' AND action IN ('usar', 'contexto', 'crear', 'administrar')) OR
  (app <> 'agente' AND action IN ('leer', 'editar', 'borrar'))
);

ALTER TABLE permisos_audit DROP CONSTRAINT permisos_audit_scope_check;
ALTER TABLE permisos_audit ADD CONSTRAINT permisos_audit_scope_check CHECK (scope IN ('rol', 'persona', 'agente'));
CREATE TABLE agent_subjects (
  agent_id text PRIMARY KEY CHECK (agent_id ~ '^ag_[a-z2-7]{20}$'),
  name text NOT NULL, state text NOT NULL CHECK (state IN ('active', 'paused', 'deleted'))
);
CREATE TABLE agent_grants (
  agent_id text NOT NULL REFERENCES agent_subjects(agent_id), app text NOT NULL CHECK (app IN ('plane', 'anuncios', 'crm', 'tableros')),
  action text NOT NULL CHECK (action = 'leer'), clients text NOT NULL CHECK (clients = '"*"' OR jsonb_typeof(clients::jsonb) = 'array'),
  updated_by text NOT NULL, updated_at bigint NOT NULL, PRIMARY KEY (agent_id, app, action)
);
