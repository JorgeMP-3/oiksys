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
| `get_offer_sheet`, `get_offer_legal`, `check_offer`, `update_offer_sheet`, `use_generated_offer_legal`, `import_offer_from_description`, `extract_offer_from_attachment`, `prepare_briefing_draft` | The legal text and the sums come from Plane, literally: the agent does not write or correct them. Plane determines which attachment formats it can extract. Each value sent needs its source, and what is doubtful stays in `doubt_fields`. **A legal text with `descuadre` is not published without a review.** An offer without an end date has `expired=null`: not known, not valid |
| `clone_month_campaign`, `update_month_campaign_offers` | The first one copies a month to the next and skips what is already there, so repeating it does not duplicate. Keep its `campaign_scope` whole: the second one asks for it. Undoing deletes only the copies nobody has touched |

## Video review

| Tools | Worth knowing |
|---|---|
| `prepare_work_item_video_upload`, `get_work_item_video_source`, `prepare_work_item_video_source_upload`, `submit_work_item_video_for_review`, `decide_work_item_video_review` | An MP4 of up to 95 MB. With `policy="work-item-video-source.v1"` the project and its data go with it, and the three are approved together. The reviewer is never the author. A new version starts a new review |

## Ads and results

| Tools | Worth knowing |
|---|---|
| `list_analysis_clients`, `list_analysis_ads`, `get_analysis_ad`, `get_analysis_ad_image`, `get_analysis_totals`, `get_analysis_series`, `get_analysis_wall`, `get_analysis_wall_readings`, `get_analysis_wall_series`, `get_analysis_workspace_wall`, `get_analysis_heatmap`, `list_analysis_history`, `get_analysis_dealer_results`, `get_analysis_crm_gap_alert`, `get_analysis_accuracy`, `get_analysis_ingestion_health`, `get_analysis_creative_patterns`, `get_winning_ads` | Short by default. `fields` chooses the columns and `detail=true` brings everything; not both. Different accounts, currencies or definitions are never added together. A gap is `null` or `unavailable`, not zero |
| `get_analysis_ad_link`, `link_analysis_ad`, `unlink_analysis_ad`, `get_analysis_verdict_settings`, `update_analysis_verdict_settings` | |
| `list_analysis_comments`, `create_analysis_comment`, `update_analysis_comment`, `delete_analysis_comment` | |
| `list_analysis_proposals`, `dismiss_analysis_proposal`, `apply_analysis_proposal`, `get_analysis_meta_write_preview` | Applying a proposal only computes a shadow plan. Both computing and retrieving the plan require edit permission. No tool changes Meta |
| `list_crm_service_sources`, `preview_crm_source_mapping`, `apply_crm_source_mapping`, `preview_crm_capture`, `apply_crm_capture` | Offered only when the installation [names its CRM providers](../README.md#crm-providers), which are the values `provider` accepts. They need the CRM's own credential. Keep the same idempotency key when repeating. If moving a source stops its capture, the preview warns and the person has to accept it |

Anuncios serves the ad tools enabled in `ANUNCIOS_TOOLS`. An unknown name prevents startup. Enable
`apply_analysis_proposal` and `get_analysis_meta_write_preview` together. The CRM service has its own channel.

## Others

| Tools | Worth knowing |
|---|---|
| `list_clickup_hierarchy`, `list_clickup_tasks`, `get_clickup_task`, `list_clickup_task_comments`, `preview_clickup_import`, `import_clickup_task` | ClickUp is only read. The first three go on with `next_cursor` and the same arguments, until it is `null`; the comments, with `next_start` **and** `next_start_id`. Importing twice does not duplicate. [Who reads and imports what](#whose-a-clickup-campaign-is) |
| `list_client_changes` | What changed for the person's clients, up to 7 days back. It exists only with `PLANE_MCP_EVENTOS_ENABLED` |
| `get_project_status` | The status of the project itself, from the file that `tools/project-status/generate.py` writes |

## Whose a ClickUp campaign is

ClickUp is read with one credential for the whole company, so the connector decides what each person may take out of
it. A campaign belongs to the client of its space or, inside «Producción Audiovisual», of its folder. **The portal's
[registry of clients](../../docs/contracts/oiksys-client-registry-v1.md) says which one it is:** the client with the
same name, without counting capitals, accents, signs or «Grupo» in front. The name of a Plane project decides nothing,
because whoever manages one can change it. Each subtask is checked on its own.

| The space or folder | To read it | To import it |
|---|---|---|
| Is of one client | `plane · leer` on it, and its Plane project within the person's reach | `plane · leer` on it |
| Has the name of several | `plane · leer` on all of them, and the project of at least one | `plane · leer` on all of them |
| Is of no known client | Nobody | `plane · leer` and `plane · editar`, both on all clients: `"*"`, not a list with every one |

An import also needs to edit the destination project, or to read it for the preview. `project_id` chooses the
destination and does not change whose the campaign is. The connector's credential needs
[`client_registry: "read"`](../../docs/contracts/oiksys-permisos-v1.md) in the portal: without the registry everything
is refused. No refusal tells whether a client exists. The service that keeps Plane in step with ClickUp acts for no
person and does not go through here.

A refusal is the same whatever the reason, and says to ask whoever administers the installation.

### Before turning the ClickUp archive on

Compare the spaces of ClickUp, and the folders inside «Producción Audiovisual», with the registry of clients. This also
goes for an installation that already had it on: until now a Plane project called like the space was enough.

| What stops being seen | What to do |
|---|---|
| A space or folder with another name than its client in the registry, even if a Plane project is called like it | Link it, as below |
| The one of a client that is not in the registry | Add the client to the registry. If the names differ, link it too |
| The one of a client without a Plane project, or whose project the person cannot reach | Create the project, or let the person in. Until then it can only be imported, into another project |

An import without `project_id` looks for a project called like the space or folder. Without one it answers
`project_mapping_required`: repeat it with the `project_id` of the destination.

**To link by ID,** which counts more than the name and also tells apart two clients called the same:

1. Write the file on the server, outside any clone. The ID is in the address of the space (`/v/s/<ID>`) or the folder
   (`/v/f/<ID>`), and `cl_…` is the client in the registry:

   ```json
   { "clients": { "<ID of the ClickUp space or folder>": "cl_…" } }
   ```
2. Give it to the container's user, and to nobody else:

   ```sh
   chown 10001 /etc/oiksys/plane-mcp/clickup.json && chmod 0400 /etc/oiksys/plane-mcp/clickup.json
   ```
3. Tell the connector where **it** sees the file, in the `.env` beside `compose.yaml`, and start it again with `up.sh`:

   ```sh
   PLANE_MCP_CLICKUP_AUDIOVISUAL_MAPPING_FILE=/run/secrets/plane-mcp/clickup.json
   ```

The file is read on every call, so a later change needs no restart. If the setting names a file that is missing, wrong
or readable by others, every ClickUp tool refuses. To check it, `list_clickup_hierarchy` shows what each person reaches.
