-- The BFF checks membership of the active catalogue. Keep old rows, including
-- revoked scopes, and keep the existing special actions of the agent service.
ALTER TABLE permisos_rol DROP CONSTRAINT permisos_rol_action_check;
ALTER TABLE permisos_rol ADD CONSTRAINT permisos_rol_action_check CHECK (
  (app = 'agente' AND action IN ('usar', 'contexto', 'crear', 'administrar')) OR
  (app <> 'agente' AND action ~ '^[a-z][a-z0-9-]{0,31}$')
);
ALTER TABLE permisos_persona DROP CONSTRAINT permisos_persona_action_check;
ALTER TABLE permisos_persona ADD CONSTRAINT permisos_persona_action_check CHECK (
  (app = 'agente' AND action IN ('usar', 'contexto', 'crear', 'administrar')) OR
  (app <> 'agente' AND action ~ '^[a-z][a-z0-9-]{0,31}$')
);
ALTER TABLE agent_grants DROP CONSTRAINT agent_grants_app_check;
ALTER TABLE agent_grants ADD CONSTRAINT agent_grants_app_check CHECK (app ~ '^[a-z][a-z0-9-]{1,30}[a-z0-9]$');
