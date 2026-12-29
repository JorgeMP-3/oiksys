"""Closed classification of tools; any entry that is missing is denied."""

POLICIES = {}

CRM_SERVICE_TOOLS = frozenset({'list_crm_service_sources', 'preview_crm_source_mapping',
    'apply_crm_source_mapping', 'preview_crm_capture', 'apply_crm_capture'})
POLICIES.update({name: ('crm', 'editar') for name in CRM_SERVICE_TOOLS})

# Global operations that combine several applications; the guard also requires each application involved.
POLICIES.update({'list_my_changes': ('mcp', 'leer'), 'whoami': ('mcp', 'leer'),
                 'list_client_changes': ('mcp', 'leer'),
                 # The portal decides on the client, on every read. The tool looks at the area `context` of the connection.
                 'get_client_context': ('mcp', 'leer'), 'prepare_task_finish': ('mcp', 'editar'), 'read_app': ('mcp', 'leer'), 'list_app_reads': ('mcp', 'leer'),
                 # The same with the requests: whoever may not ask or draft is told why, and where it is given.
                 'ask_area': ('mcp', 'leer'), 'my_requests': ('mcp', 'leer'), 'draft_answer': ('mcp', 'leer')})
# The portal decides on each call of these, and the tool tells an outage from a refusal. Every company has them.
PORTAL_DECIDES = frozenset({'prepare_task_finish', 'list_app_reads', 'read_app', 'get_client_context', 'ask_area', 'my_requests', 'draft_answer'})

MODULE_POLICIES = {}

for name in (
    'get_winning_ads',
    'get_analysis_ingestion_health',
    'get_analysis_creative_patterns',
    'list_analysis_proposals',
    'get_analysis_heatmap',
    'get_analysis_accuracy',
    'get_analysis_ad_image',
    'list_analysis_clients',
    'list_analysis_ads',
    'get_analysis_ad',
    'get_analysis_totals',
    'get_analysis_series',
    'get_analysis_wall',
    'get_analysis_wall_readings',
    'get_analysis_wall_series',
    'get_analysis_workspace_wall',
    'list_analysis_history',
    'get_analysis_dealer_results',
    'get_analysis_crm_gap_alert',
    'get_analysis_ad_link',
    'get_analysis_verdict_settings',
    'list_analysis_comments',
): MODULE_POLICIES[name] = ('anuncios', 'leer')

for name in (
    'dismiss_analysis_proposal',
    'link_analysis_ad',
    'update_analysis_verdict_settings',
    'create_analysis_comment',
    'update_analysis_comment',
    'apply_analysis_proposal',
    # Reading a preview or a shadow plan by its id needs the same as calculating it.
    'get_analysis_meta_write_preview',
): MODULE_POLICIES[name] = ('anuncios', 'editar')

for name in (
    'unlink_analysis_ad',
    'delete_analysis_comment',
): MODULE_POLICIES[name] = ('anuncios', 'borrar')

POLICIES.update(MODULE_POLICIES)

# Aggregates of every client need the global scope; the selected wall is checked for each project.
ANALYSIS_PROJECT_SCOPED = frozenset(MODULE_POLICIES) - {'list_analysis_clients', 'get_analysis_accuracy', 'get_analysis_workspace_wall'}
PROJECT_SCOPED = ANALYSIS_PROJECT_SCOPED | {'get_analysis_accuracy'}

DYNAMIC_TOOLS = frozenset({'undo_change', 'get_project_status'})

CAPABILITIES = {name: () for name in set(POLICIES) | DYNAMIC_TOOLS}
CAPABILITIES.update({
    'list_analysis_clients': ('clientes.listar@1',),
    'get_analysis_ad': ('anuncios.anuncio@1',),
    'get_analysis_totals': ('anuncios.totales@1', 'anuncios.anuncio@1', 'anuncios.muro@1'),
    'get_analysis_series': ('anuncios.series@1', 'anuncios.anuncio-serie@1', 'anuncios.muro@1'),
    'get_analysis_wall': ('anuncios.muro@1',),
    'list_analysis_ads': ('anuncios.muro@1',),
    'get_analysis_wall_readings': ('anuncios.muro@1',),
    'get_analysis_heatmap': ('anuncios.mapa-horas@1',),
    'get_analysis_accuracy': ('clientes.listar@1', 'anuncios.acierto@1'),
    'get_analysis_ad_image': ('anuncios.imagen-anuncio@1',),
    'get_analysis_wall_series': ('anuncios.muro-serie@1', 'anuncios.muro@1'),
    'get_analysis_workspace_wall': ('anuncios.muro-conjunto@1', 'anuncios.serie-conjunta@1'),
    'get_analysis_ingestion_health': ('anuncios.salud-ingesta@1',),
    'list_analysis_proposals': ('anuncios.propuestas@1',),
    'get_analysis_creative_patterns': ('anuncios.patrones@1', 'anuncios.patrones-ejemplos@1'),
    'get_analysis_verdict_settings': ('anuncios.ajustes-veredicto@1',),
    'list_analysis_comments': ('anuncios.cliente-comentarios@1', 'anuncios.anuncio-comentarios@1'),
    'create_analysis_comment': ('comentarios.crear-cliente@1', 'comentarios.crear-anuncio@1'),
    'update_analysis_comment': ('comentarios.editar-cliente@1', 'comentarios.editar-anuncio@1'),
    'delete_analysis_comment': ('comentarios.borrar-cliente@1', 'comentarios.borrar-anuncio@1'),
    'dismiss_analysis_proposal': ('anuncios.propuesta-decidir@1',),
    'apply_analysis_proposal': ('anuncios.plan-calcular@1',),
    'get_analysis_meta_write_preview': ('anuncios.plan-consultar@1',),
    'list_crm_service_sources': ('crm.get-servicio-v1-sources@1',),
    'preview_crm_source_mapping': ('crm.post-servicio-v1-sources-mapping-preview@1',),
    'apply_crm_source_mapping': ('crm.post-servicio-v1-sources-mapping-apply@1',),
    'preview_crm_capture': ('crm.post-servicio-v1-imports-preview@1',),
    'apply_crm_capture': ('crm.get-servicio-v1-sources@1', 'crm.post-servicio-v1-imports-apply@1'),
})
