import { UUID } from "./roles.mjs";
import { OAuthError } from "./oauth-client.mjs";
export function sectionParams(section, search) {
  // Daily tasks, notifications and notices of Inicio: always the person's own, with no filters.
  if(["notifications","notices","plan"].includes(section)){if([...search.keys()].length)throw new OAuthError(400,"invalid_filters");return {};}
  const dates = section === "paid" ? ["from", "to"] : [];
  const allowed = ["project_id", "project_ids", ...(section === "inbox" ? ["cursor_items"] :
    ["assignee_ids", "mine", ...dates, "cursor_ready_to_publish", "cursor_stats", "cursor_alerts", "cursor_offer_alerts"])];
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
  if(value.mine!==undefined&&!["0","1"].includes(value.mine)||value.mine==="1"&&value.assignee_ids!==undefined)throw new OAuthError(400,"invalid_scope");
  // They travel opaque; the signature, the expiry and the link belong to the native reader.
  for(const [key,cursor] of Object.entries(value))if(key.startsWith("cursor_")&&(!cursor||cursor.length>4096||/[\s\u0000-\u001f\u007f]/.test(cursor)))throw new OAuthError(400,"invalid_cursor");
  return value;
}
