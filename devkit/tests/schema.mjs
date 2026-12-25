// A minimal JSON Schema validator for what the catalogue uses (type, required, properties, enum, const, items,
// additionalProperties and $ref). It checks that the simulator answers in the catalogue's shape.
export function validar(valor, esquema, documento, ruta = "$") {
  if (esquema.$ref) return validar(valor, esquema.$ref.replace(/^#\//, "").split("/").reduce((o, k) => o[k], documento), documento, ruta);
  const errores = [];
  if ("const" in esquema && valor !== esquema.const) errores.push(`${ruta}: ${JSON.stringify(valor)} ≠ ${JSON.stringify(esquema.const)}`);
  if (esquema.enum && !esquema.enum.includes(valor)) errores.push(`${ruta}: ${JSON.stringify(valor)} no está en ${JSON.stringify(esquema.enum)}`);
  const tipos = esquema.type === undefined ? null : [].concat(esquema.type);
  if (tipos) {
    const es = valor === null ? "null" : Array.isArray(valor) ? "array" : Number.isInteger(valor) ? "integer" : typeof valor;
    const ok = tipos.includes(es) || (es === "integer" && tipos.includes("number"));
    if (!ok) return [...errores, `${ruta}: es ${es}, se esperaba ${tipos.join("|")}`];
  }
  if (valor === null) return errores;
  if (typeof valor === "string" && esquema.pattern && !new RegExp(esquema.pattern).test(valor)) errores.push(`${ruta}: «${valor}» no cumple ${esquema.pattern}`);
  if (Array.isArray(valor) && esquema.items) valor.forEach((v, i) => errores.push(...validar(v, esquema.items, documento, `${ruta}[${i}]`)));
  if (typeof valor === "object" && !Array.isArray(valor)) {
    for (const k of esquema.required ?? []) if (!(k in valor)) errores.push(`${ruta}: falta ${k}`);
    for (const [k, s] of Object.entries(esquema.properties ?? {})) if (k in valor) errores.push(...validar(valor[k], s, documento, `${ruta}.${k}`));
    if (esquema.additionalProperties && typeof esquema.additionalProperties === "object")
      for (const [k, v] of Object.entries(valor)) if (!(k in (esquema.properties ?? {}))) errores.push(...validar(v, esquema.additionalProperties, documento, `${ruta}.${k}`));
  }
  return errores;
}
