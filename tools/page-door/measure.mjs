// Keeps timing, counts and visible answers, without dumping tool arguments or model traces.
import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {join} from "node:path";
const [prompt, resume] = process.argv.slice(2);
const start=Date.now();
const child=spawn(join(import.meta.dirname,"ask"),["--json",...(resume?["resume",resume]:[]),prompt],{stdio:["ignore","pipe","inherit"]});
console.log(JSON.stringify({start,prompt}));
for await(const line of createInterface({input:child.stdout})){
  const {type,item,usage,thread_id}=JSON.parse(line);
  if(thread_id||usage||item?.type==="agent_message"||type==="turn.failed"||item?.type==="error"){
    console.log(JSON.stringify({ms:Date.now()-start, thread_id, usage, answer:item?.text, error:item?.message, type}));
  }
}
process.exitCode=child.exitCode ?? await new Promise(resolve=>child.on("exit",resolve));
