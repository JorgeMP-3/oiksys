// @oiksys/cliente · generado por el devkit desde el catálogo de capacidades (catalogo/capacidades.openapi.json).
// Catálogo 1. No se edita a mano: ./devkit preparar lo vuelve a escribir.

export type anuncios_anuncios_v1_json_Totales = {
  schema: "oiksys-ads.totals.v1";
  client_id: string;
  periods: anuncios_anuncios_v1_json_Periodo[];
  groups: anuncios_anuncios_v1_json_GrupoMetrico[];
};

export type anuncios_anuncios_v1_json_Periodo = {
  account_id: string;
  key: string;
  from: string | null;
  to: string;
  comparison_from?: string | null;
  comparison_to?: string | null;
  timezone: string;
};

export type anuncios_anuncios_v1_json_GrupoMetrico = {
  currency: string;
  definition_id: string;
  data_origin: "real" | "synthetic";
  period?: {
    from?: string | null;
    to?: string;
  };
  account_ids?: string[];
  current: anuncios_anuncios_v1_json_Metricas;
  previous: anuncios_anuncios_v1_json_Metricas;
  change: {
    spend_percent?: anuncios_anuncios_v1_json_Decimal;
    leads_percent?: anuncios_anuncios_v1_json_Decimal;
    cpl_percent?: anuncios_anuncios_v1_json_Decimal;
  };
  coverage: {
    requested_days?: number;
    days_with_rows?: number;
    failed_days?: number;
  };
};

export type anuncios_anuncios_v1_json_Metricas = {
  spend?: anuncios_anuncios_v1_json_Decimal;
  leads?: number | null;
  cpl?: anuncios_anuncios_v1_json_Decimal;
  impressions?: number | null;
  clicks?: number | null;
  ctr?: anuncios_anuncios_v1_json_Decimal;
  cpm?: anuncios_anuncios_v1_json_Decimal;
} | null;

/** Cadena decimal (dinero, porcentajes). null si no se sabe. */
export type anuncios_anuncios_v1_json_Decimal = string | null;

export type anuncios_anuncios_v1_json_ErrorApi = {
  error: {
    code: string;
  };
};

export type anuncios_anuncios_v1_json_ResultadosCrm = {
  schema: "oiksys-ads.crm.v1";
  client_id: string;
  status: "ok" | "unlinked" | "no_window" | "not_in_crm";
  from?: string;
  to?: string;
  spend?: {
    currency?: string | null;
    amount?: anuncios_anuncios_v1_json_Decimal;
    reason?: string | null;
  };
  sources: anuncios_anuncios_v1_json_FuenteCrm[];
};

export type anuncios_anuncios_v1_json_FuenteCrm = {
  source_id: string;
  provider: string;
  timezone_name?: string;
  observed_at?: string;
  mapping_version?: string | null;
  capture_origin?: string;
  /** Si la fuente cubre entero el periodo. Sin él, los totales son null. */
  complete: boolean;
  counts: {
    leads_observed?: number;
    appointments_observed?: number;
    sales_observed?: number;
    leads_total?: number | null;
    appointments_total?: number | null;
    sales_total?: number | null;
  };
  null_reasons: Record<string, string[]>;
  cost: {
    lead?: anuncios_anuncios_v1_json_Coste;
    appointment?: anuncios_anuncios_v1_json_Coste;
    sale?: anuncios_anuncios_v1_json_Coste;
  };
};

export type anuncios_anuncios_v1_json_Coste = {
  value?: anuncios_anuncios_v1_json_Decimal;
  reason?: string | null;
};

export type anuncios_anuncios_v1_json_Encargos = {
  schema_version: "oiksys-ads.encargos.v1";
  client_id: string;
  results: {
    id: string;
    name: string;
    sequence_id: number;
  }[];
};

/** El router responde error.code; algunas rutas administrativas responden error como cadena. Puede incluir campos adicionales como version o client_id. */
export type bff_bff_v1_json_Error = Record<string, unknown>;

/** Cada capacidad: su ruta en OikSys, sus parámetros de consulta y lo que pide a quien mira. */
export const CAPACIDADES = {
  "anuncios.totales": { version: "1", ruta: "/api/anuncios/v1/clients/{client_id}/totals", query: ["period","from","to"], permisos: ["anuncios:leer"], contrato: "oiksys-ads.totals.v1", tipo: "lectura", publicada: true },
  "crm.resultados": { version: "1", ruta: "/api/anuncios/v1/clients/{client_id}/crm", query: ["period","from","to"], permisos: ["anuncios:leer"], contrato: "oiksys-ads.crm.v1", tipo: "lectura", publicada: true },
  "plane.encargos": { version: "1", ruta: "/api/anuncios/v1/clients/{client_id}/encargos", query: [], permisos: ["anuncios:leer","plane:leer"], contrato: "oiksys-ads.encargos.v1", tipo: "lectura", publicada: true },
  "anuncios.comentar": { version: "1", ruta: "/api/anuncios/v1/clients/{client_id}/ads/{ad_id}/comments/accion", query: [], permisos: ["anuncios:leer","anuncios:editar"], contrato: "oiksys.recibo-accion.v1", tipo: "accion", publicada: true },
  "plane.encargo": { version: "1", ruta: "/api/anuncios/v1/clients/{client_id}/encargos/{work_item_id}", query: [], permisos: ["anuncios:leer","plane:leer"], contrato: "oiksys-ads.encargo.v1", tipo: "lectura", publicada: true },
  "bff.clientes": { version: "1", ruta: "/api/bff/v1/clientes", query: [], permisos: ["anuncios:leer"], contrato: "oiksys.bff-clientes.v1", tipo: "lectura", publicada: true },
  "bff.my-tools": { version: "1", ruta: "/api/bff/v1/my-tools", query: [], permisos: [], contrato: "oiksys.bff-my-tools.v1", tipo: "lectura", publicada: true },
  "bff.my-permissions": { version: "1", ruta: "/api/bff/v1/my-permissions", query: [], permisos: [], contrato: "oiksys.bff-my-permissions.v1", tipo: "lectura", publicada: true },
  "bff.my-clients": { version: "1", ruta: "/api/bff/v1/my-clients", query: [], permisos: [], contrato: "oiksys.bff-my-clients.v1", tipo: "lectura", publicada: true },
  "bff.my-pieces": { version: "1", ruta: "/api/bff/v1/my-pieces", query: ["cursor_pending","cursor_to_review"], permisos: [], contrato: "oiksys.bff-my-pieces.v1", tipo: "lectura", publicada: true },
} as const;

export type IdCapacidad = keyof typeof CAPACIDADES;

/** Los parámetros de cada capacidad: los de la ruta, obligatorios; los de consulta, opcionales. */
export interface Parametros {
  "anuncios.totales": { client_id: string; period?: "today" | "yesterday" | "last_7_days" | "last_30_days" | "month" | "lifetime" | "custom"; from?: string; to?: string };
  "crm.resultados": { client_id: string; period?: "today" | "yesterday" | "last_7_days" | "last_30_days" | "month" | "lifetime" | "custom"; from?: string; to?: string };
  "plane.encargos": { client_id: string };
  "anuncios.comentar": { client_id: string; ad_id: string };
  "plane.encargo": { client_id: string; work_item_id: string };
  "bff.clientes": Record<string, never>;
  "bff.my-tools": Record<string, never>;
  "bff.my-permissions": Record<string, never>;
  "bff.my-clients": Record<string, never>;
  "bff.my-pieces": { cursor_pending?: string; cursor_to_review?: string };
}

/** Lo que responde cada capacidad (el cuerpo de su 200). */
export interface Respuestas {
  "anuncios.totales": anuncios_anuncios_v1_json_Totales;
  "crm.resultados": anuncios_anuncios_v1_json_ResultadosCrm;
  "plane.encargos": anuncios_anuncios_v1_json_Encargos;
  "anuncios.comentar": {
  schema_version?: string;
  resumen?: string;
  recibo?: string;
  deshacer?: boolean;
  confirm_token?: string;
  expira?: string;
  detalles?: {
    etiqueta?: string;
    valor?: string;
  }[];
};
  "plane.encargo": Record<string, unknown>;
  "bff.clientes": {
  schema_version: "oiksys.bff-clientes.v1";
  clients: {
    id: string;
    name: string;
  }[];
};
  "bff.my-tools": {
  schema_version: "oiksys.bff-my-tools.v1";
  tools: {
    name: string;
    title: string;
    description: string;
    path: string;
  }[];
};
  "bff.my-permissions": {
  schema_version: "oiksys.bff-my-permissions.v1";
  apps: ({
    id: "plane" | "anuncios" | "crm" | "tableros" | "mcp" | "reception";
    per_client: boolean;
    actions: {
      leer: {
        all: boolean;
        clients: string[];
      };
      editar: {
        all: boolean;
        clients: string[];
      };
      borrar: {
        all: boolean;
        clients: string[];
      };
    };
  })[];
};
  "bff.my-clients": {
  schema_version: "oiksys.bff-my-clients.v1";
  /** true when the request's identity came from Plane, so membership could be applied; false without Plane credentials or when Plane did not respond and the OikSys identity was served */
  plane_membership_known: boolean;
  clients: ({
    id: string;
    name: string;
    /** Only when the caller is a member of the current linked project; otherwise null */
    plane_project_id: string | null;
  })[];
};
  "bff.my-pieces": {
  schema_version: "oiksys.bff-my-pieces.v1";
  alcance: "estudio-piezas";
  vinculado: boolean;
  pending: ({
    id: string;
    identifier: string;
    name: string;
    plane_url: string;
    phase: string;
    client_id: string | null;
    due_date: string | null;
  })[];
  to_review: {
    id: string;
    identifier: string;
    name: string;
    plane_url: string;
    what: string;
    since: string;
  }[];
  next_cursor: {
    pending: string | null;
    to_review: string | null;
  };
};
}
