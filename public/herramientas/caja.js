// La caja de una herramienta (oiksys-caja.v1), en la página del shell /m/<nombre>/. El marco va con `sandbox="allow-scripts"`
// (origen opaco: sin cookies ni sesión) y solo habla con el shell por un MessageChannel que se le entrega en su primer
// `load`. Si el marco vuelve a cargar (se recarga o intenta navegar), se cierra el canal y la caja: el documento nuevo no
// recibe nada. Si el relé ve que ya no se puede usar (permiso retirado o versión nueva), también se cierra. La CSP de esta página solo deja al marco cargar la carpeta de su herramienta.
import { VERSION, crearRele } from "./rele.js";
import { crearConfirmador } from "./dialogo.js";

const puesto = document.querySelector("iframe[data-caja]"), datos = document.querySelector("[data-caja-config]");
if (puesto && datos) {
  // The look of the new frame (oiksys-frame.v1, «The bridge»): this page knows it from its first paint (pre.js wrote
  // it on <html>), and the tool cannot read it (no storage in an opaque origin). The frame's name says it, in a fixed
  // form and with nothing else: no person, no session, no address. Without the mark, the frame has no name.
  const { okFrame, okTheme, okMode } = document.documentElement.dataset;
  const aspecto = okFrame === "next" && /^[a-z]{1,32}$/.test(okTheme ?? "") && /^(light|dark)$/.test(okMode ?? "") ? `ok:frame=next;theme=${okTheme};mode=${okMode}` : null;
  // A frame takes its name when it is made: changed afterwards, the name does not reach its document. So with the
  // mark the frame of the markup, which has loaded nothing yet, gives its place to a copy of itself (every
  // attribute, `sandbox` too) that is born with the name and its address: one load, as always.
  const marco = aspecto ? Object.assign(puesto.cloneNode(false), { name: aspecto }) : puesto;
  const config = JSON.parse(datos.textContent);
  let cargas = 0, puerto = null, rele = null;
  const confirmar = crearConfirmador(document, marco, config.titulo);
  const cerrar = () => {
    rele?.cerrar(); puerto?.close(); rele = puerto = null;
    marco.remove();
    const aviso = document.querySelector("[data-caja-cerrada]"); if (aviso) aviso.hidden = false;
  };
  marco.addEventListener("load", () => {
    if (++cargas > 1) return cerrar();
    const canal = new MessageChannel();
    puerto = canal.port1; rele = crearRele(config, { origen: location.origin, alRevocar: cerrar, confirmar });
    puerto.onmessage = async event => {
      const actual = puerto, respuesta = await rele?.atender(event.data);
      // La respuesta sale por el puerto que la pidió, también la que deniega por revocación justo antes de cerrar.
      if (respuesta) try { actual?.postMessage(respuesta); } catch {}
    };
    // Origen opaco: no se puede nombrar como destino. El puerto solo lo recibe el documento que acaba de cargar.
    marco.contentWindow.postMessage({ v: VERSION, tipo: "oiksys-caja.v1/puerto", herramienta: config.nombre }, "*", [canal.port2]);
  });
  marco.src = marco.dataset.src;
  if (marco !== puesto) puesto.replaceWith(marco);
  window.addEventListener('pagehide', cerrar, { once: true });
}
