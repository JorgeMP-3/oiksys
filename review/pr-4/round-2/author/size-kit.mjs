// Counterfactual build of the same boxed example with its original kit menu.
import { readFileSync as read, writeFileSync as write, readdirSync, renameSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
const cwd="/srv/oiksys/ejemplo", entry=cwd+"/src/Tray.jsx", basecoat=read(entry);
const kit=read("/srv/oiksys/review/pr-4/tray/kit.jsx","utf8")
  .replace(/^import .*createRoot.*$/m,"")
  .replace('import "./kit.css";',"")
  .replace("function Tray()","export function Tray()")
  .replace(/^createRoot.*$/m,"");
renameSync(cwd+"/dist","saved-basecoat");
try {
 write(entry,kit);
 execFileSync("pnpm",["build"],{cwd,stdio:"ignore"});
 renameSync(cwd+"/dist","kit-only");
 for(const file of readdirSync("kit-only/assets").filter(f=>/\.(css|js)$/.test(f)))console.log("Tool with original kit tray "+file,"gzip",gzipSync(read("kit-only/assets/"+file),{level:9}).length);
}finally{write(entry,basecoat);renameSync("saved-basecoat",cwd+"/dist")}
