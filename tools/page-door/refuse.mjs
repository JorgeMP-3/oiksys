// Run against a page made in the Tejado trial, after the conversations.
import assert from "node:assert/strict";
const [endpoint,name] = process.argv.slice(2);
assert.equal(new URL(endpoint).port,"8477");
async function call(tool,args) {
  const response=await fetch(endpoint,{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:tool,arguments:args}})});
  assert.equal(response.status,200);
  return (await response.json()).result;
}
const read=async()=>JSON.parse((await call("read_page",{name})).content[0].text);
const before=await read();
assert.ok(!before.forkOnly && before.version>0);
const screen=text=>({files:{"App.tsx":text}});
for (const args of [
  {name:"../x"},{files:{"../x":"a"}},{files:{"package.json":"{}"}},{files:{"steps.mjs":"1"}},
  {base:before.version-1},screen(" ".repeat(32769)),screen('import fs from "node:fs"'),
  screen("export function App(){while(true){}return <p>…</p>}"),
  {edits:[{file:"App.tsx",find:"__not_present__",replace:"abc"}]},
  screen('export function App(){const count:number=""; return <p>{count}</p>}'),
  screen('export function App(){throw new Error("broken render"); return <p/>}'),
]){
  const result=await call("write_page",{name,base:before.version,...args});
  assert.equal(result.isError,true);
  console.log(result.content[0].text.slice(0,200));
  assert.deepEqual(await read(),before);
}
console.log("Previous version preserved throughout:",before.version);
