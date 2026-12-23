# The tools

Each tool describes itself, with its arguments, in `tools/list`: that text is the reference. This page says which ones
there are and what is not obvious from it.

## Rules for all of them

- **Permission.** Each call checks what the person allowed this agent to do, their OikSys permission and the
  permission of the application that holds the data. It asks each time and denies if it cannot ask.
- **Writes.** A change is written down before it is sent. If the answer is lost it stays `pending`: read what happened
  before trying again. `list_my_changes` lists them.
- **Undo.** `undo_change` works for 30 days if nobody has edited it since, and for creating, editing and changing
  state. Memberships, relations and subscriptions say `undoable=false`. Plane has no atomic compare, so another edit
  at that exact moment can slip in.
- **Confirmation.** What cannot be undone returns a preview and a `confirm_token`. Show the preview to the person and
  repeat the call with the same arguments and the token. It works once, and only if nothing has changed.
- **Names.** States, labels and people can be a UUID or an exact name; people also an email or `me`. A name that is
  missing or repeated fails before writing.
- **Unknown is `null`**, never zero. Times are UTC; calendar dates stay as dates.
- **Files** never go through the agent: it gets an address that lasts minutes to upload or download directly.

## Work

| Tools | Worth knowing |
|---|---|
| `mi_dia`, `whoami`, `list_members`, `whats_happening` | `mi_dia` is the first page of four lists and cannot go further: `today` is incomplete if `total` is larger than its items; `paid_alerts` and `offer_alerts` if `has_more`; `reception` if `next_cursor.items`. An `unavailable` block is not an empty one |
| `list_projects`, `get_project`, `create_project`, `update_project`, `list_project_favorites`, `delete_project` | |
| `list_work_items`, `filter_work_items`, `search_work_items`, `get_work_item`, `get_work_item_by_identifier`, `create_work_item`, `create_work_item_with_subitems`, `update_work_item`, `duplicate_work_item`, `delete_work_item`, `list_work_item_activity` | |
| `list_comments`, `add_comment`, `update_comment`, `delete_comment`, `list_links`, `add_link`, `update_link`, `delete_link` | |
| `list_relations`, `add_relation`, `remove_relation` | Grouped from the side of the piece that asks. Removing one leaves both pieces |
| `list_work_item_steps`, `create_work_item_step`, `rename_work_item_step`, `set_work_item_step_state`, `assign_work_item_step`, `reorder_work_item_steps`, `apply_work_item_step_template`, `delete_work_item_step` | |
| `get_work_item_order_type`, `set_work_item_order_type`, `get_work_item_audiovisual`, `set_work_item_audiovisual`, `get_work_item_cover`, `set_work_item_cover` | |
| `get_work_item_subscription`, `subscribe_work_item`, `unsubscribe_work_item`, `list_notifications`, `get_unread_notification_counts` | Only the person's own |
| `list_archived_work_items`, `archive_work_item`, `unarchive_work_item`, `bulk_archive_work_items` | |
| `list_intake_items`, `get_intake_item`, `create_intake_item`, `update_intake_item`, `accept_intake_item`, `delete_intake_item` | |
| `list_work_item_attachments`, `get_work_item_attachment`, `prepare_attachment_upload`, `complete_attachment_upload`, `attach_work_item_file`, `delete_work_item_attachment` | |
| `list_my_changes`, `undo_change` | |

## Structure

| Tools | Worth knowing |
|---|---|
| `list_states`, `create_state`, `update_state`, `delete_state`, `list_labels`, `create_label`, `update_label`, `delete_label` | |
| `list_cycles`, `get_cycle`, `create_cycle`, `update_cycle`, `delete_cycle`, `list_archived_cycles`, `archive_cycle`, `unarchive_cycle`, `list_cycle_work_items`, `add_cycle_items`, `remove_cycle_items`, `transfer_cycle_items` | |
| `list_modules`, `get_module`, `create_module`, `update_module`, `delete_module`, `list_archived_modules`, `archive_module`, `unarchive_module`, `list_module_work_items`, `add_module_items`, `remove_module_items` | |
| `list_pages`, `get_page`, `create_page`, `update_page`, `archive_page`, `unarchive_page`, `delete_page`, `list_views`, `get_view`, `create_view`, `update_view`, `delete_view` | |
| `get_estimate`, `create_estimate`, `update_estimate`, `delete_estimate`, `list_estimate_points`, `create_estimate_points`, `update_estimate_point`, `delete_estimate_point`, `set_work_item_estimate` | |
| `list_project_memberships`, `add_project_member`, `update_project_member_role`, `remove_project_member` | |

## Offers and the month's campaign

| Tools | Worth knowing |
|---|---|
| `get_offer_sheet`, `get_offer_legal`, `check_offer`, `update_offer_sheet`, `use_generated_offer_legal`, `import_offer_from_description`, `extract_offer_from_attachment`, `prepare_briefing_draft` | The legal text and the sums come from Plane, literally: the agent does not write or correct them. Each value sent needs its source, and what is doubtful stays in `doubt_fields`. **A legal text with `descuadre` is not published without a review.** An offer without an end date has `expired=null`: not known, not valid |
| `clone_month_campaign`, `update_month_campaign_offers` | The first one copies a month to the next and skips what is already there, so repeating it does not duplicate. Keep its `campaign_scope` whole: the second one asks for it. Undoing deletes only the copies nobody has touched |

## Design with Grapheus

A person always approves. The agent suggests, prepares and sends.

| Tools | Worth knowing |
|---|---|
| `get_piece_guide`, `inspect_creative`, `suggest_resources` | Start here: [README](../README.md#pieces-of-design-work) |
| `get_grapheus_campaign_pack`, `list_grapheus_resource_kits`, `get_grapheus_resource_kit`, `download_grapheus_resource_kit`, `list_grapheus_resources`, `get_grapheus_resource`, `get_grapheus_resource_inspection`, `download_grapheus_resource`, `list_grapheus_resource_defaults`, `get_grapheus_resource_default` | The pack brings the briefing, the approved kit, the offer and the formats. A section that does not fit comes as `null` with where to read it: nothing is cut. Downloads last 120 s and have a daily limit for each person. A font without `install_local` stays on the server |
| `prepare_grapheus_external_master_upload`, `check_grapheus_candidate`, `submit_grapheus_external_master` | To send an SVG made outside: up to 1 MB. Check it as many times as needed, without saving, and then send it |
| `get_grapheus_briefing`, `save_grapheus_briefing`, `command_grapheus_briefing`, `get_grapheus_conversation`, `list_grapheus_messages`, `send_grapheus_message`, `command_grapheus_conversation`, `get_grapheus_context_updates`, `list_grapheus_events` | |
| `prepare_grapheus_proposal`, `start_grapheus_http_tracer`, `decide_grapheus_master`, `correct_grapheus_master`, `get_grapheus_corrections`, `submit_grapheus_correction`, `get_grapheus_formats`, `submit_grapheus_formats`, `retry_grapheus_format`, `get_grapheus_latest_execution`, `get_grapheus_execution`, `get_grapheus_http_execution`, `list_grapheus_executions`, `get_grapheus_workspace_execution`, `list_grapheus_prompt_snapshots` | |
| `list_grapheus_deliveries`, `get_grapheus_delivery`, `cancel_grapheus_delivery`, `get_grapheus_artifact_reference` | |
| `register_grapheus_resource`, `command_grapheus_resource`, `decide_grapheus_resource_tagging`, `create_grapheus_resource_kit`, `command_grapheus_resource_kit` | A kit has 80 resources at most |
| `list_grapheus_runners`, `get_grapheus_project_settings`, `set_grapheus_project_runner`, `update_grapheus_project_settings`, `list_grapheus_project_settings_history` | |
| `prepare_work_item_video_upload`, `get_work_item_video_source`, `prepare_work_item_video_source_upload`, `submit_work_item_video_for_review`, `decide_work_item_video_review` | An MP4 of up to 95 MB. With `policy="work-item-video-source.v1"` the project and its data go with it, and the three are approved together. The reviewer is never the author. A new version starts a new review |

## Ads and results

| Tools | Worth knowing |
|---|---|
| `list_analysis_clients`, `list_analysis_ads`, `get_analysis_ad`, `get_analysis_ad_image`, `get_analysis_totals`, `get_analysis_series`, `get_analysis_wall`, `get_analysis_wall_readings`, `get_analysis_wall_series`, `get_analysis_workspace_wall`, `get_analysis_heatmap`, `list_analysis_history`, `get_analysis_dealer_results`, `get_analysis_crm_gap_alert`, `get_analysis_accuracy`, `get_analysis_ingestion_health`, `get_analysis_creative_patterns`, `get_winning_ads` | Short by default. `fields` chooses the columns and `detail=true` brings everything; not both. Different accounts, currencies or definitions are never added together. A gap is `null` or `unavailable`, not zero |
| `get_analysis_ad_link`, `link_analysis_ad`, `unlink_analysis_ad`, `get_analysis_verdict_settings`, `update_analysis_verdict_settings` | |
| `list_analysis_comments`, `create_analysis_comment`, `update_analysis_comment`, `delete_analysis_comment` | |
| `list_analysis_proposals`, `dismiss_analysis_proposal`, `preview_analysis_meta_write`, `get_analysis_meta_write_preview`, `confirm_analysis_meta_write`, `get_analysis_meta_write`, `apply_analysis_proposal` | The ones that change something in Meta. Always with a preview |
| `get_crm_mapping`, `preview_crm_mapping`, `update_crm_mapping`, `preview_crm_import`, `apply_crm_import` | They change how results are counted, never the dealer's CRM. `{}` means «not measured» |
| `list_crm_service_sources`, `preview_crm_source_mapping`, `apply_crm_source_mapping`, `preview_crm_capture`, `apply_crm_capture` | They need the CRM's own credential. Keep the same idempotency key when repeating. If moving a source stops its capture, the preview warns and the person has to accept it |

With `ANUNCIOS_TOOLS`, some of these reads come from the Anuncios module instead of Analysis, one by one. An unknown
name in that list stops the start.

## Others

| Tools | Worth knowing |
|---|---|
| `list_clickup_hierarchy`, `list_clickup_tasks`, `get_clickup_task`, `list_clickup_task_comments`, `preview_clickup_import`, `import_clickup_task` | ClickUp is only read. `list_clickup_tasks` goes on with `next_page` **and** `next_offset`, and an empty part can have more after it. Importing twice does not duplicate |
| `list_client_changes` | What changed for the person's clients, up to 7 days back. It exists only with `PLANE_MCP_EVENTOS_ENABLED` |
| `get_project_status` | The status of the project itself, from the file that `tools/project-status/generate.py` writes |
