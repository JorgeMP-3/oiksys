// Add precompiled local scripts after the example production build, outside the CSS compiler.
import { readFileSync, writeFileSync, readdirSync, copyFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
const tool="/srv/oiksys/ejemplo/dist";
for(const file of readdirSync(tool+"/assets").filter(f=>/\.(css|js)$/.test(f)))console.log("Tool with tray "+file,"gzip",gzipSync(readFileSync(tool+"/assets/"+file),{level:9}).length);
const files = ["basecoat.cdn.min.css","map.css","kit-split.css","basecoat.min.js","dropdown-menu.min.js"];
for(const file of files)copyFileSync("prepared/"+file,tool+"/"+file);
const html=readFileSync(tool+"/index.html","utf8");
if(html.includes("basecoat.min.js"))throw Error("Build the example tool again before injecting assets.");
function element(file){
  const href="/m/ejemplo/"+file;
  return file.endsWith(".js") ? '<script defer src="'+href+'"></script>' : '<link rel="stylesheet" href="'+href+'">';
}
writeFileSync(tool+"/index.html",html.replace("</head>",files.map(element).join("\n")+"\n</head>"));
