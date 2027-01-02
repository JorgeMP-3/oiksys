// One worker and one interpreter per opening. The worker runs only our
// bundle. Guest source goes to QuickJS, never to the browser's JS engine.
import variant from "@jitl/quickjs-singlefile-cjs-release-sync";
import { newQuickJSWASMModuleFromVariant } from "quickjs-emscripten-core";

const engine = newQuickJSWASMModuleFromVariant(variant);
let vm, deadline;
function input(data) {
  const handle = vm.newString(JSON.stringify(data));
  vm.setProp(vm.global, "input", handle);
  handle.dispose();
}
function run(code) {
  const result = vm.evalCode(code, "draft.js", { type: "global" });
  if (result.error) {
    result.error.dispose();
    throw Error("Guest failure");
  }
  return result.value;
}

self.onmessage = async ({ data }) => {
  try {
    if (!vm) {
      const module = await engine;
      vm = module.newContext();
      vm.runtime.setMemoryLimit(16 * 1024 * 1024);
      vm.runtime.setMaxStackSize(512 * 1024);
      vm.runtime.setInterruptHandler(() => performance.now() > deadline);
      deadline = performance.now() + 250;
      // QuickJS has no Intl. Supply collation as data, never a host callback.
      const clients = data.clients;
      const order = clients.map(c => c.name).sort(new Intl.Collator("es").compare);
      input({ clients, order });
      run(data.program).dispose();
      input(null);
    } else {
      deadline = performance.now() + 250;
      input(data);
    }
    const result = run("draw()");
    if (vm.typeof(result) !== "string") throw Error("Expected text");
    const text = vm.getString(result);
    result.dispose();
    if (text.length > 512000) throw Error("Too large");
    self.postMessage(text);
  } catch {
    // No guest error strings, source, stack traces or telemetry leave the worker.
    self.postMessage(null);
    self.close();
  }
};
