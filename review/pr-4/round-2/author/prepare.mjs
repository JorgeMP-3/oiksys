// Run only in the isolated comparison container, after the example build.
import { readFileSync as read, writeFileSync as write, mkdirSync, copyFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { build } from "/srv/oiksys/ejemplo/node_modules/vite/dist/node/index.js";
import { format } from "prettier";
import { strict as assert } from "node:assert";
import { resolve } from "node:path";
const review = "/srv/oiksys/review/pr-4";
const kit = "/srv/oiksys/ejemplo";
const source = name => read(name, "utf8");
const out = resolve("prepared");
mkdirSync(out, { recursive:true });
const gzip = x => gzipSync(x, {level:9}).length;
function size(name, file) {
  const b = read(file);
  console.log(name, "raw", b.length, "gzip", gzip(b));
  return gzip(b);
}
const assets = {
  "basecoat.min.js":"js/basecoat.min.js",
  "dropdown-menu.min.js":"js/dropdown-menu.min.js",
  "basecoat.cdn.min.css":"basecoat.cdn.min.css"
};
const library = "node_modules/basecoat-css/dist/";
for (const [file,orig] of Object.entries(assets)) {
  copyFileSync(library+orig, out+"/"+file);
  size(file, out+"/"+file);
}
for (const file of ["js/all.min.js", "js/command.min.js", "js/popover.min.js", "basecoat-base.cdn.min.css"]) size("reference "+file, library+file);
for (const file of ["map.css","local.css"]) {
  copyFileSync(file, out+"/"+file);
  size(file, file);
}
const reviewSource = source(review+"/tray-check.mjs");
const split = JSON.parse(reviewSource.match(/const extra = (".*");/)[1]).split(".ok .probe-menu")[0];
write(out+"/split.css",split);
const entries = ["native.js","api.js"];
for(const file of entries) copyFileSync(review+"/tray/"+file,out+"/"+file);
copyFileSync("menu.js",out+"/menu.js");
let total = 0;
for(const file of [...entries,"menu.js"]) {
  const raw=source(out+"/"+file);
  const external=raw.replace("/srv/oiksys/public/_frame/v1/dom.js","/_frame/v1/dom.js");
  write(out+"/raw-"+file,external.replace('"./api.js"', '"./raw-api.js"').replace('"./menu.js"', '"./raw-menu.js"'));
  total += size("raw module "+file,out+"/raw-"+file);
}
console.log("JS without bundling, excluding vendor and common frame",total);
for(const [name,file] of Object.entries({page:"native.js",adapter:"menu.js",kit:"tray-menu.jsx",baseline:review+"/tray/menu.js"})){
  const content = source(name==="page"?out+"/"+file:file);
  const pretty = await format(content,{parser:"babel",printWidth:120});
  console.log(name,pretty.split("\n").filter(l=>l.trim()&&!/^\s*\/\//.test(l)).length,"lines");
}
// Same Vite settings as in the review. Only for a comparable size, not used by the browser.
for(const [name,fn] of [["basecoat","menu.js"],["native",review+"/tray/menu.js"]]) {
  copyFileSync(fn,out+"/menu.js");
  await build({root:out,configFile:false,logLevel:"warn",base:"/probe/",build:{target:"es2022",assetsInlineLimit:0,modulePreload:{polyfill:false},outDir:out+"/dist-"+name,rollupOptions:{input:out+"/native.js",output:{entryFileNames:"app.js"}}}});
  size("Vite "+name,out+"/dist-"+name+"/app.js");
}
copyFileSync("menu.js",out+"/menu.js");
let react = source(review+"/tray/kit.jsx")
  .replace(/^import .*createRoot.*$/m,"")
  .replace(/^import .*DropdownMenu.*$/m,"")
  .replace('import "./kit.css";',"")
  .replace("function Tray()","export function Tray()")
  .replace(/<DropdownMenu>[\s\S]*?<\/DropdownMenu>/,'<TrayMenu row={row} onLater={() => later(row)} onOpen={() => setOpen(row.id)} />')
  .replace(/^createRoot.*$/m,"");
assert(!react.includes("DropdownMenu") && react.includes("<TrayMenu row="));
react += "\n"+source("tray-menu.jsx");
write(kit+"/src/Tray.jsx",react);
copyFileSync(review+"/tray/api.js",kit+"/src/api.js");
const main=source(kit+"/src/main.tsx");
if(!main.includes("import { Tray }")) write(kit+"/src/main.tsx",'import { Tray } from "./Tray";\n'+main.replace("<App />",'<section aria-label="Prueba de bandeja"><Tray /></section><App />'));
write(out+"/kit-split.css",split.replaceAll(".ok .probe-split",".probe-split"));
for(const file of readdirSync(kit+"/dist/assets").filter(f=>/\.(css|js)$/.test(f)))size("Original tool "+file, kit+"/dist/assets/"+file);
