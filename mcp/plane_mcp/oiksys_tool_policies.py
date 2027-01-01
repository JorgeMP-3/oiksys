"""Closed classification of tools; any entry that is missing is denied."""

POLICIES = {}

CRM_SERVICE_TOOLS = frozenset({'list_crm_service_sources', 'preview_crm_source_mapping',
    'apply_crm_source_mapping', 'preview_crm_capture', 'apply_crm_capture'})
POLICIES.update({name: ('crm', 'editar') for name in CRM_SERVICE_TOOLS})

# Global operations that combine several applications; the guard also requires each application involved.
POLICIES.update({'list_my_changes': ('mcp', 'leer'), 'whoami': ('mcp', 'leer'),
                 'list_client_changes': ('mcp', 'leer'),
                 # The portal decides on the client, on every read. The tool looks at the area `context` of the connection.
                 'get_client_context': ('mcp', 'leer'), 'prepare_change': ('mcp', 'editar'), 'withdraw_change': ('mcp', 'editar'), 'read_app': ('mcp', 'leer'), 'list_app_reads': ('mcp', 'leer'), 'search_oiksys': ('mcp', 'leer'), 'how_to_in_oiksys': ('mcp', 'leer'), 'my_home': ('mcp', 'leer'), 'what_was_done': ('mcp', 'leer'), 'leave_in_home': ('mcp', 'leer'),
                 # The same with the requests: whoever may not ask or draft is told why, and where it is given.
                 'ask_area': ('mcp', 'leer'), 'my_requests': ('mcp', 'leer'), 'prepare_message': ('mcp', 'leer'), 'draft_answer': ('mcp', 'leer'), 'propose_client_facts': ('mcp', 'leer')})
PAGE_TOOLS = frozenset({'list_pages', 'page_guide', 'read_page', 'write_page'})
# No change to a company or client. The private working copy needs its own explicit connection grant.
POLICIES.update({name: ('mcp', 'leer') for name in PAGE_TOOLS})
# The portal decides on each call of these, and the tool tells an outage from a refusal. Every company has them.
PORTAL_DECIDES = (PAGE_TOOLS - {'page_guide'}) | frozenset({'prepare_change', 'withdraw_change', 'list_app_reads', 'read_app', 'search_oiksys', 'how_to_in_oiksys', 'my_home', 'what_was_done', 'leave_in_home', 'get_client_context', 'ask_area', 'my_requests', 'prepare_message', 'draft_answer', 'propose_client_facts'})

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

# The old names only identify a stale tool list. No permissions, discovery or handlers for them.
RETIRED_TOOLS = frozenset("""
accept_intake_item add_comment add_cycle_items add_link add_module_items add_project_member add_relation
apply_work_item_step_template archive_cycle archive_module archive_page archive_work_item assign_work_item_step
attach_work_item_file bulk_archive_work_items check_offer clone_month_campaign complete_attachment_upload
create_cycle create_estimate create_estimate_points create_intake_item create_label create_module create_page
create_project create_state create_view create_work_item create_work_item_step create_work_item_with_subitems
decide_work_item_video_review delete_comment delete_cycle delete_estimate delete_estimate_point
delete_intake_item delete_label delete_link delete_module delete_page delete_project delete_state delete_view
delete_work_item delete_work_item_attachment delete_work_item_step duplicate_work_item
extract_offer_from_attachment filter_work_items get_clickup_task get_cycle get_estimate get_intake_item
get_module get_offer_legal get_offer_sheet get_page get_project get_unread_notification_counts get_view
get_work_item get_work_item_attachment get_work_item_audiovisual get_work_item_by_identifier get_work_item_cover
get_work_item_order_type get_work_item_subscription get_work_item_video_source import_clickup_task
import_offer_from_description list_archived_cycles list_archived_modules list_archived_work_items
list_clickup_hierarchy list_clickup_task_comments list_clickup_tasks list_comments list_cycle_work_items
list_cycles list_estimate_points list_intake_items list_labels list_links list_members list_module_work_items
list_modules list_notifications list_project_favorites list_project_memberships list_projects
list_relations list_states list_views list_work_item_activity list_work_item_attachments list_work_item_steps
list_work_items mi_dia prepare_attachment_upload prepare_briefing_draft prepare_work_item_video_source_upload
prepare_work_item_video_upload preview_clickup_import remove_cycle_items remove_module_items
remove_project_member remove_relation rename_work_item_step reorder_work_item_steps search_work_items
set_work_item_audiovisual set_work_item_cover set_work_item_estimate set_work_item_order_type
set_work_item_step_state submit_work_item_video_for_review subscribe_work_item transfer_cycle_items
unarchive_cycle unarchive_module unarchive_page unarchive_work_item unsubscribe_work_item update_comment
update_cycle update_estimate update_estimate_point update_intake_item update_label update_link update_module
update_month_campaign_offers update_offer_sheet update_page update_project update_project_member_role
update_state update_view update_work_item use_generated_offer_legal whats_happening
""".split())
