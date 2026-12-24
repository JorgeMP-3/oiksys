const norm = value => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const icons = { home:"plane", results:"analysis", studio:"grapheus", paid:"analysis", webs:"webs" };

export function paletteGroups(index, sections, hasProfile, query) {
  const items = [
    ...sections.map(section => ({ ...section, kind:"Sección", group:"Tu espacio", icon:icons[section.id] ?? "plane", text:section.soon ? "Pronto · espacio en preparación" : "Ir a esta sección de {MARCA}" })),
    ...index.filter(item => !(sections.length && item.kind === "Página" && item.href === "/"))
      .map(item => ({ ...item, group:item.kind === "App" ? "Aplicaciones" : "Guías y páginas" })),
    ...(hasProfile ? [{ kind:"Acción", group:"Acciones", name:"Mi perfil", text:"Abre tus preferencias", action:"profile" }] : []),
  ];
  const term = norm(query.trim()), groups = new Map();
  for (const item of items) {
    if (term && !norm(`${item.name} ${item.text} ${item.kind} ${item.group}`).includes(term)) continue;
    if (!groups.has(item.group)) groups.set(item.group, []);
    groups.get(item.group).push(item);
  }
  return [...groups].map(([name, items]) => ({ name, items }));
}
