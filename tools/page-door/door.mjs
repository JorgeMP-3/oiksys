// Stateless Streamable HTTP, JSON replies, tools only. Isolated trial, no real accounts.
import { createServer } from "node:http";
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import { change, list, names, read, stage } from "./source.mjs";

const guide = readFileSync(new URL("./guide.md",import.meta.url),"utf8");
const object = (properties,required=[]) => ({type:"object",properties,required,additionalProperties:false});
const string = {type:"string"};
const name = {...string, description:"Page slug, 3 to 32 chars, lowercase and hyphens."};
const tools = [
  {name:"list_pages",description:"Start here. Match the request to existing pages by purpose. Reuse if sufficient. Only client and team names, computation, printing and shared text records are possible. No outside systems.",inputSchema:object({})},
  {name:"page_guide",description:"Before writing read the page API, storage, example, design and limits.",inputSchema:object({})},
  {name:"read_page",description:"Read source, current version and links to edit or copy an existing page.",inputSchema:object({name},["name"])},
  {name:"write_page",description:"Build and preview a page or precise edits, returning links for each person. Use page_guide first. An existing tab updates in place. On failure the last good version stays.",
    inputSchema:object({
      name,base:{type:"integer",description:"0 for new, otherwise version read from the original, including when forking."},
      from:{...string,description:"Fork this slug to a fresh name. Do this for a colleague's page."},
      title:{...string,description:"Spanish title for new page."},purpose:{...string,description:"What it solves, in users' words (Spanish, up to 240 chars)."},
      shared:{type:"boolean",description:"True for shared team records. Default false. Fixed after creation."},
      files:object(Object.fromEntries(names.map(k=>[k,string]))),
      edits:{type:"array",items:object({file:{enum:names,type:"string"},find:string,replace:string},["file","find","replace"])}
    },["name","base"])}
];

// The timeout includes the real render. A blocked renderer cannot hold up the next request.
function show(root,name) {
  return new Promise((resolve,reject)=>{
    const task = spawn(process.execPath,["show.mjs",name],{detached:true,env:{...process.env,PLACE_SOURCE_ONLY:root,PLACE_BROWSER:root+"/browser"},stdio:["ignore","ignore","pipe"]});
    let message = "", timedOut = false;
    task.stderr.on("data",chunk => { if(message.length < 4000) message += chunk; });
    const timer = setTimeout(()=>{
      timedOut = true;
      try { process.kill(-task.pid,"SIGKILL"); } catch {}
    },40000);
    task.on("error",reject);
    task.on("exit",code=>{
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(timedOut ? "Build or render exceeded 40s. Check for loops and read the page before retrying." : message.trim().slice(0,4000) || "Build stopped. Reduce page complexity."));
    });
  });
}
let busy = false;
async function write(input) {
  if(busy) throw new Error("Another build is running. Retry shortly.");
  const page = change(input);
  const root = mkdtempSync("/run/page-door/build-");
  busy = true;
  let browser;
  try {
    stage(root,page);
    browser = await chromium.launchServer({args:["--disable-gpu"],timeout:10000});
    writeFileSync(root+"/browser",browser.wsEndpoint());
    await show(root,page.name);
    return read(page.name,false);
  } finally {
    await browser?.kill().catch(()=>{});
    rmSync(root,{recursive:true,force:true});
    busy = false;
  }
}
async function call({name,arguments:args={}}) {
  switch(name){
    case "list_pages":return list();
    case "read_page":return read(args.name);
    case "page_guide":return guide;
    case "write_page":return await write(args);
    default:throw new Error("Unknown tool");
  }
}

const socket = "/run/page-door/mcp";
rmSync(socket,{force:true});
createServer(async (req,res)=>{
  const reply=(status,data)=>res.writeHead(status,{"content-type":"application/json"}).end(JSON.stringify(data));
  try {
    const parts=[];
    let size=0;
    for await(const part of req){
      if((size+=part.length)>192*1024) return reply(413,{error:"Limit 192 KiB per request. Send smaller edits."});
      parts.push(part);
    }
    const {jsonrpc,id,method,params}=JSON.parse(Buffer.concat(parts).toString());
    if(jsonrpc!=="2.0"||typeof method!=="string") return reply(400,{error:"JSON-RPC 2.0 expected"});
    if(id===undefined) return reply(202);
    const ok=result=>reply(200,{jsonrpc,id,result});
    if(method==="initialize") return ok({protocolVersion:["2025-03-26","2025-06-18","2025-11-25"].includes(params.protocolVersion)?params.protocolVersion:"2025-11-25",
      serverInfo:{name:"oiksys",version:"0.1.0"},capabilities:{tools:{}},instructions:"Agencia Tejado trial. First call list_pages. Reuse what matches. Otherwise read page_guide and make it. Answer briefly in Spanish with the link for the requester (default Nora). No external data or invented results."});
    if(method==="ping") return ok({});
    if(method==="tools/list") return ok({tools});
    if(method!=="tools/call") return reply(200,{jsonrpc,id,error:{code:-32601,message:"Method not found"}});
    const start=Date.now();
    const audit=(ok,reason)=> console.log(JSON.stringify({start,ms:Date.now()-start,tool:params?.name, bytes:size,ok,
      edits:params?.arguments?.edits?.length,files:Object.keys(params?.arguments?.files??{}).length,reason}));
    try {
      const result=await call(params);
      audit(true);
      ok({content:[{type:"text",text:typeof result==="string"?result:JSON.stringify(result)}]});
    } catch (error) {
      audit(false,error.message.split("\n")[0].slice(0,100));
      ok({isError:true,content:[{type:"text",text:error.message.slice(0,4000)}]});
    }
  } catch { reply(400,{error:"Invalid message"}); }
}).listen(socket);
