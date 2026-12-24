// Visible name in the modules (oiksys-shell.v1): templates in data-oiksys-marca and oiksysMarcar, of
// /_shell/v1/marca.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import vm from "node:vm";
import { marcar } from "../src/marca.mjs";

const repo = new URL("..", import.meta.url).pathname;
const ATRIBUTO = "data-oiksys-marca";

// Just the part of the DOM that marca.js uses. The observer also delivers the mutations that marca.js causes, like a
// browser: if a write caused another without end, flush() would say so.
function dom() {
  const queue = [];
  class Text { nodeType = 3; constructor(value) { this.textContent = value; } }
  class El {
    nodeType = 1;
    constructor(attrs = {}, children = []) { this.attrs = { ...attrs }; this.childNodes = children; this.writes = 0; }
    getAttribute(name) { return this.attrs[name] ?? null; }
    hasAttribute(name) { return name in this.attrs; }
    setAttribute(name, value) { this.attrs[name] = value; queue.push({ type: "attributes", target: this, attributeName: name }); }
    get textContent() { return this.childNodes.map(n => n.textContent).join(""); }
    set textContent(value) { this.writes++; const text = new Text(value); this.childNodes = [text]; queue.push({ type: "childList", addedNodes: [text] }); }
    append(child) { this.childNodes.push(child); queue.push({ type: "childList", addedNodes: [child] }); }
    querySelectorAll(selector) {
      assert.equal(selector, `[${ATRIBUTO}]`);
      const found = [];
      const walk = n => n.childNodes?.forEach(c => { if (c.nodeType === 1) { if (c.hasAttribute(ATRIBUTO)) found.push(c); walk(c); } });
      walk(this);
      return found;
    }
  }
  return { Text, El, queue };
}

async function page(root, { queue }, nombre = "OikSys") {
  let observed;
  const context = { document: { documentElement: root }, MutationObserver: class { constructor(fn) { observed = fn; } observe() {} } };
  context.window = context;
  // As each output of the build publishes it.
  vm.runInNewContext(marcar(await readFile(join(repo, "public/_shell/v1/marca.js"), "utf8"), nombre), context);
  const flush = () => { for (let i = 0; queue.length; i++) { assert.ok(i < 20, "las mutaciones no terminan"); observed(queue.splice(0)); } };
  flush();
  return { flush, marcar: context.window.oiksysMarcar };
}

test("marca.js pone el nombre solo en las plantillas, nunca en los datos del módulo", async () => {
  const d = dom(), { El, Text } = d;
  const title = new El({ [ATRIBUTO]: "Anuncios · Empresa Ejemplo {MARCA}" }, [new Text("Anuncios · Empresa Ejemplo")]);
  const span = new El({ [ATRIBUTO]: "{marca}" });
  const persona = new El({}, [new Text("Ana {marca}")]); // A piece of data that arrives from the API with braces.
  const root = new El({}, [title, new El({}, [span, new Text(" y Plane"), persona])]);
  const p = await page(root, d);
  assert.equal(title.textContent, "Anuncios · Empresa Ejemplo OIKSYS");
  assert.equal(span.textContent, "OikSys");
  assert.equal(persona.textContent, "Ana {marca}");

  // What arrives later: a new template yes, a piece of data no.
  const late = new El({ [ATRIBUTO]: "Rol en {marca}" }), dato = new El({}, [new Text("Cliente {MARCA}")]);
  root.append(new El({}, [late, dato])); p.flush();
  assert.equal(late.textContent, "Rol en OikSys");
  assert.equal(dato.textContent, "Cliente {MARCA}");
  assert.equal(p.marcar("Desactivar en {marca}"), "Desactivar en OikSys");

  // Escribir lo mismo otra vez no provoca nada.
  const writes = span.writes;
  span.setAttribute(ATRIBUTO, "{marca}"); p.flush();
  assert.equal(span.writes, writes, "sin cambios no se escribe");
});

test("marca.js lleva el nombre de su salida: Nexo en dist/nexo", async () => {
  const d = dom(), el = new d.El({ [ATRIBUTO]: "Empresa Ejemplo {MARCA}" }), dato = new d.El({}, [new d.Text("{marca}")]);
  const p = await page(new d.El({}, [el, dato]), d, "Nexo");
  assert.equal(el.textContent, "Empresa Ejemplo NEXO");
  assert.equal(dato.textContent, "{marca}");
  assert.equal(p.marcar("{marca} y Plane"), "Nexo y Plane");
});

test("Equipo pone el nombre en la plantilla antes que los datos, y sin marca.js no se rompe", async () => {
  const source = (await readFile(join(repo, "modulos/equipo/web/marca.js"), "utf8")).replace(/^export /m, "");
  // Shell not deployed: there is no oiksysMarcar and the marker stays in view, with no exception.
  assert.equal(vm.runInNewContext(source + "\nMARCA", {}), "{marca}");
  const d = dom(), p = await page(new d.El(), d);
  globalThis.oiksysMarcar = p.marcar;
  const { confirmText } = await import("../modulos/equipo/web/admin-model.js");
  const { MARCA } = await import("../modulos/equipo/web/marca.js");
  assert.equal(MARCA, "OikSys");
  assert.match(confirmText({ name: "Ana {marca}" }, "desactivar"), /^Dar de baja a Ana \{marca\} en OikSys\./);
});

// What a person sees in a module never carries the name by hand: if it goes back to Nexo, it would say OikSys. And in
// the HTML a marker is only valid inside data-oiksys-marca: outside, nobody replaces it. Nobody reads the comments; the
// identifiers (parseOikSys, solo_oiksys) are not the name.
test("ningún módulo escribe el nombre del producto a mano ni deja un marcador suelto en el HTML", async () => {
  const NOMBRE = /\b(?:OikSys|OIKSYS|Nexo|NEXO)\b/, SUELTO = /\{(?:marca|MARCA)\}/;
  const sinComentarios = text => text.replace(/<!--[\s\S]*?-->/g, "").replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
  const found = [];
  for (const modulo of await readdir(join(repo, "modulos"))) {
    const web = join(repo, "modulos", modulo, "web");
    for (const file of await readdir(web, { recursive: true }).catch(() => [])) {
      if (!/\.(?:html|js|css|json)$/.test(file)) continue;
      sinComentarios(await readFile(join(web, file), "utf8")).split("\n").forEach((line, i) => {
        const html = file.endsWith(".html") ? line.replace(/data-oiksys-marca="[^"]*"/g, "") : "";
        if (NOMBRE.test(line) || SUELTO.test(html)) found.push(`modulos/${modulo}/web/${file}:${i + 1}: ${line.trim().slice(0, 80)}`);
      });
    }
  }
  assert.deepEqual(found, [], "plantillas con data-oiksys-marca o MARCA (docs/contracts/oiksys-shell-v1.md)");
});

// The script has to be before those of the module: its JavaScript takes the name when it is imported.
test("cada página de módulo carga /_shell/v1/marca.js antes que sus scripts de módulo", async () => {
  for (const modulo of await readdir(join(repo, "modulos"))) {
    const web = join(repo, "modulos", modulo, "web");
    for (const file of (await readdir(web, { recursive: true }).catch(() => [])).filter(f => f.endsWith(".html"))) {
      const html = await readFile(join(web, file), "utf8");
      // With free spaces: the build of Vite (web/app/ of a module in React) leaves two where it removes `vite-ignore`.
      const marca = html.search(/<script\s+src="\/_shell\/v1\/marca\.js"><\/script>/), modulos = html.search(/<script\s+type="module"/);
      assert.ok(marca >= 0 && (modulos < 0 || marca < modulos), `modulos/${modulo}/web/${file}`);
    }
  }
});
