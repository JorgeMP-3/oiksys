// Nombre visible en los módulos (oiksys-shell.v1): plantillas en data-oiksys-marca y oiksysMarcar, de /_shell/v1/marca.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import vm from "node:vm";
import { marcar } from "../src/marca.mjs";

const repo = new URL("..", import.meta.url).pathname;
const ATRIBUTO = "data-oiksys-marca";

// Lo justo del DOM que usa marca.js. El observador entrega también las mutaciones que provoca marca.js, como un
// navegador: si una escritura provocara otra sin fin, flush() lo diría.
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
  // Como lo publica cada salida del build.
  vm.runInNewContext(marcar(await readFile(join(repo, "public/_shell/v1/marca.js"), "utf8"), nombre), context);
  const flush = () => { for (let i = 0; queue.length; i++) { assert.ok(i < 20, "las mutaciones no terminan"); observed(queue.splice(0)); } };
  flush();
  return { flush, marcar: context.window.oiksysMarcar };
}

test("marca.js pone el nombre solo en las plantillas, nunca en los datos del módulo", async () => {
  const d = dom(), { El, Text } = d;
  const title = new El({ [ATRIBUTO]: "Anuncios · Empresa Ejemplo {MARCA}" }, [new Text("Anuncios · Empresa Ejemplo")]);
  const span = new El({ [ATRIBUTO]: "{marca}" });
  const persona = new El({}, [new Text("Ana {marca}")]); // Un dato que llega de la API con llaves.
  const root = new El({}, [title, new El({}, [span, new Text(" y Plane"), persona])]);
  const p = await page(root, d);
  assert.equal(title.textContent, "Anuncios · Empresa Ejemplo OIKSYS");
  assert.equal(span.textContent, "OikSys");
  assert.equal(persona.textContent, "Ana {marca}");

  // Lo que llega después: una plantilla nueva sí, un dato no.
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
  // Shell sin desplegar: no hay oiksysMarcar y el marcador queda a la vista, sin excepción.
  assert.equal(vm.runInNewContext(source + "\nMARCA", {}), "{marca}");
  const d = dom(), p = await page(new d.El(), d);
  globalThis.oiksysMarcar = p.marcar;
  const { confirmText } = await import("../modulos/equipo/web/admin-model.js");
  const { MARCA } = await import("../modulos/equipo/web/marca.js");
  assert.equal(MARCA, "OikSys");
  assert.match(confirmText({ name: "Ana {marca}" }, "desactivar"), /^Dar de baja a Ana \{marca\} en OikSys\./);
});

// Lo que ve una persona en un módulo nunca lleva el nombre a mano: si se vuelve a Nexo, diría OikSys. Y en el
// HTML un marcador solo vale dentro de data-oiksys-marca: fuera, nadie lo sustituye.
// Los comentarios no los lee nadie; los identificadores (parseOikSys, solo_oiksys) no son el nombre.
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

// El script tiene que estar antes que los del módulo: su JavaScript toma el nombre al importarse.
test("cada página de módulo carga /_shell/v1/marca.js antes que sus scripts de módulo", async () => {
  for (const modulo of await readdir(join(repo, "modulos"))) {
    const web = join(repo, "modulos", modulo, "web");
    for (const file of (await readdir(web, { recursive: true }).catch(() => [])).filter(f => f.endsWith(".html"))) {
      const html = await readFile(join(web, file), "utf8");
      // Con espacios libres: el build de Vite (web/app/ de un módulo en React) deja dos donde quita `vite-ignore`.
      const marca = html.search(/<script\s+src="\/_shell\/v1\/marca\.js"><\/script>/), modulos = html.search(/<script\s+type="module"/);
      assert.ok(marca >= 0 && (modulos < 0 || marca < modulos), `modulos/${modulo}/web/${file}`);
    }
  }
});
