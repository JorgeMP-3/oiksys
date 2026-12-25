import { readFileSync as read, writeFileSync as write, mkdirSync, copyFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { build } from "/srv/oiksys/ejemplo/node_modules/vite/dist/node/index.js";
import tailwind from "/srv/oiksys/ejemplo/node_modules/@tailwindcss/vite/dist/index.mjs";
import { oiksysUi } from "/srv/oiksys/ejemplo/oiksys/ui/vite.mjs";
import { format } from "prettier";
const review="/srv/oiksys/review/pr-4";
const kit="/srv/oiksys/ejemplo";
const root=kit+"/tray-focus";
mkdirSync(root,{recursive:true});
copyFileSync(review+"/tray/api.js",root+"/api.js");
const original=read(review+"/tray/kit.jsx","utf8");
const focus=original
  .replace("const titles =","const moved = useRef(null); const titles =")
  .replace("onSelect={() => later(row)}","onSelect={() => { moved.current=row.id; later(row); }}")
  .replace("<DropdownMenuContent>", `<DropdownMenuContent onCloseAutoFocus={event => {
    if(moved.current!==row.id)return;
    moved.current=null;
    event.preventDefault();
    titles.current.get(row.id)?.focus();
  }}>`);
const css=read(review+"/tray/kit.css","utf8").replaceAll("/srv/work/render/ui",kit+"/oiksys/ui");
write(root+"/kit.css",css);
const map=JSON.parse(read(review+"/tray-check.mjs","utf8").match(/const map = (".*");/)[1]);
for(const [name,code] of [["review",original],["focus",focus]]){
 write(root+"/kit.jsx",code);
 const pretty=await format(code,{parser:"babel",printWidth:120});
 const out="/srv/probe/prepared/kit-"+name;
 await build({root,configFile:false,logLevel:"warn",plugins:[tailwind(),oiksysUi({base:"/probe/"})],esbuild:{jsx:"automatic"},build:{outDir:out,emptyOutDir:true,target:"es2022",modulePreload:{polyfill:false},assetsInlineLimit:0,rollupOptions:{input:root+"/kit.jsx",output:{entryFileNames:"app.js",assetFileNames:"app[extname]"}}}});
 const gzip=file=>gzipSync(read(out+"/"+file),{level:9}).length;
 console.log(name,pretty.split("\n").filter(l=>l.trim()&&!/^\s*\/\//.test(l)).length,"lines",gzip("app.js"),"JS",gzip("app.css"),"CSS");
 write(out+"/extras.css",read("prepared/split.css","utf8")+map);
}
