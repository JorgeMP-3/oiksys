// Pretend shell · shell.js: adds a minimal side bar, as the OikSys one does, with the test person.
const anfitrion = document.querySelector("[data-oiksys-shell]");
if (anfitrion) {
  const barra = document.createElement("aside");
  barra.className = "ox-rail sim-rail";
  const titulo = document.createElement("strong");
  titulo.className = "sim-marca";
  titulo.textContent = "OikSys · simulador";
  const persona = document.createElement("p");
  persona.className = "sim-persona";
  persona.textContent = "…";
  const cambiar = document.createElement("a");
  cambiar.href = `/_sim/?volver=${encodeURIComponent(location.pathname)}`;
  cambiar.textContent = "Cambiar persona o fallo";
  const tema = document.createElement("button");
  tema.type = "button";
  tema.className = "sim-tema";
  tema.textContent = "Claro / oscuro";
  tema.addEventListener("click", () => {
    const raiz = document.documentElement;
    const oscuro = raiz.dataset.theme ? raiz.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    raiz.dataset.theme = oscuro ? "light" : "dark";
    try { localStorage.setItem("oiksys-sim-tema", raiz.dataset.theme); } catch { /* nada */ }
  });
  const aviso = document.createElement("p");
  aviso.className = "sim-aviso";
  aviso.textContent = "Datos sintéticos. Nada de esto es real.";
  barra.append(titulo, persona, cambiar, tema, aviso);
  anfitrion.prepend(barra);
  fetch("/_sim/yo", { credentials: "same-origin" })
    .then((r) => r.json())
    .then((yo) => {
      persona.textContent = yo.persona ? `${yo.persona.nombre} · ${yo.persona.rol ?? "empresa cliente"}` : "Sin sesión";
      if (yo.fallo) persona.textContent += ` · fallo: ${yo.fallo}`;
      for (const tool of yo.herramientas ?? []) {
        const group = document.createElement("p"); group.textContent = tool.area;
        const link = document.createElement("a"); link.href = tool.ruta; link.textContent = tool.titulo;
        barra.append(group, link);
        for (const block of tool.bloques) {
          const item = document.createElement("a"); item.href = `/__bloques/${tool.ruta.split("/")[2]}/${block.lugar}/${block.id}`; item.textContent = `Bloque: ${block.titulo}`; barra.append(item);
        }
      }
    })
    .catch(() => { anfitrion.dataset.shellError = ""; });
}
