import { UUID } from "./roles.mjs";
import { OAuthError } from "./oauth-client.mjs";
const LISTS={studio:["pending","to_review","performance"],"studio-orientation":[],"studio-ai":[],paid:["ready_to_publish","stats","alerts","offer_alerts"]};
export function sectionParams(section, search) {
  // Today, notifications and notices of Inicio: always the person's own, with no filters.
  if(["today","notifications","notices","plan"].includes(section)){if([...search.keys()].length)throw new OAuthError(400,"invalid_filters");return {};}
  if(section==="planner")return plannerParams(search);
  const results=section==="results", inbox=section==="inbox", studio=["studio","studio-orientation","studio-ai"].includes(section), dates=results?["from","to","compare_from","compare_to"]:inbox?[]:["from","to"];
  // To classify (nexo-recepcion.v1): only projects and their cursor, with no team, dates or type.
  const allowed=inbox?["project_id","project_ids","cursor_items"]:results?["project_id",...dates,"granularity"]:["project_id","project_ids","assignee_ids","mine",...dates,...(studio?["kind"]:[]),...LISTS[section].map(list=>"cursor_"+list)];
  if([...search.keys()].some(key=>!allowed.includes(key)||search.getAll(key).length!==1))throw new OAuthError(400,"invalid_filters");
  const value=Object.fromEntries(search);
  if(value.project_id!==undefined&&!UUID.test(value.project_id))throw new OAuthError(400,"invalid_project");
  for(const key of ["project_ids","assignee_ids"])if(value[key]!==undefined){
    const ids=value[key].split(",");if(ids.some(id=>!UUID.test(id))||new Set(ids.map(id=>id.toLowerCase())).size!==ids.length)throw new OAuthError(400,"invalid_ids");
  }
  if(value.project_id!==undefined&&value.project_ids!==undefined)throw new OAuthError(400,"invalid_project");
  const date=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
  for(const key of dates)if(value[key]!==undefined&&!date(value[key]))throw new OAuthError(400,"invalid_date");
  const range=(from,to,max)=>!from&&!to||from&&to&&from<=to&&(Date.parse(to)-Date.parse(from))/86400_000+1<=max;
  if(!range(value.from,value.to,180))throw new OAuthError(400,"invalid_range");
  if(results&&(["project_id",...dates].some(key=>!value[key])||!range(value.compare_from,value.compare_to,180)))throw new OAuthError(400,"missing_comparison");
  if(value.granularity!==undefined&&!["day","week"].includes(value.granularity))throw new OAuthError(400,"invalid_granularity");
  if(value.mine!==undefined&&!["0","1"].includes(value.mine)||value.mine==="1"&&value.assignee_ids!==undefined)throw new OAuthError(400,"invalid_scope");
  if(value.kind!==undefined&&!["all","design","video"].includes(value.kind))throw new OAuthError(400,"invalid_kind");
  // They travel opaque; the signature, the expiry and the link belong to the native reader.
  for(const [key,cursor] of Object.entries(value))if(key.startsWith("cursor_")&&(!cursor||cursor.length>4096||/[\s\u0000-\u001f\u007f]/.test(cursor)))throw new OAuthError(400,"invalid_cursor");
  return value;
}
// Planificador (nexo-planificador.v1): a month, VN/VO, projects and the two cursors. No team or dates.
function plannerParams(search) {
  const allowed=["month","type","project_id","project_ids","cursor_current","cursor_previous"];
  if([...search.keys()].some(key=>!allowed.includes(key)||search.getAll(key).length!==1))throw new OAuthError(400,"invalid_filters");
  const value=Object.fromEntries(search);
  if(value.month!==undefined&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(value.month))throw new OAuthError(400,"invalid_month");
  if(value.type!==undefined&&!["vn","vo"].includes(value.type))throw new OAuthError(400,"invalid_type");
  if(value.project_id!==undefined&&value.project_ids!==undefined)throw new OAuthError(400,"invalid_project");
  if(value.project_id!==undefined&&!UUID.test(value.project_id))throw new OAuthError(400,"invalid_project");
  if(value.project_ids!==undefined){const ids=value.project_ids.split(",");if(ids.some(id=>!UUID.test(id))||new Set(ids.map(id=>id.toLowerCase())).size!==ids.length)throw new OAuthError(400,"invalid_ids");}
  for(const [key,cursor] of Object.entries(value))if(key.startsWith("cursor_")&&(!cursor||cursor.length>4096||/[\s\u0000-\u001f\u007f]/.test(cursor)))throw new OAuthError(400,"invalid_cursor");
  return value;
}
