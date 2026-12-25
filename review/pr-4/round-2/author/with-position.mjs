import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
for(const file of ["position.js","position.css"]){
  copyFileSync(file,"prepared/"+file);
  copyFileSync(file,"/srv/oiksys/ejemplo/dist/"+file);
}
const index="/srv/oiksys/ejemplo/dist/index.html";
const html=readFileSync(index,"utf8");
if(!html.includes("/position.js"))writeFileSync(index,html.replace("</head>",'<link rel="stylesheet" href="/m/ejemplo/position.css"><script defer src="/m/ejemplo/position.js"></script></head>'));
