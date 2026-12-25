// A minimal JSON Schema validator for what the catalogue uses (type, required, properties, enum, const, items,
// additionalProperties and $ref). It checks that the simulator answers in the catalogue's shape.
export function validate(value, schema, document, at = "$") {
  if (schema.$ref) return validate(value, schema.$ref.replace(/^#\//, "").split("/").reduce((o, k) => o[k], document), document, at);
  const errors = [];
  if ("const" in schema && value !== schema.const) errors.push(`${at}: ${JSON.stringify(value)} ≠ ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${at}: ${JSON.stringify(value)} is not in ${JSON.stringify(schema.enum)}`);
  const types = schema.type === undefined ? null : [].concat(schema.type);
  if (types) {
    const is = value === null ? "null" : Array.isArray(value) ? "array" : Number.isInteger(value) ? "integer" : typeof value;
    const ok = types.includes(is) || (is === "integer" && types.includes("number"));
    if (!ok) return [...errors, `${at}: is ${is}, expected ${types.join("|")}`];
  }
  if (value === null) return errors;
  if (typeof value === "string" && schema.pattern && !new RegExp(schema.pattern).test(value)) errors.push(`${at}: «${value}» does not follow ${schema.pattern}`);
  if (Array.isArray(value) && schema.items) value.forEach((v, i) => errors.push(...validate(v, schema.items, document, `${at}[${i}]`)));
  if (typeof value === "object" && !Array.isArray(value)) {
    for (const k of schema.required ?? []) if (!(k in value)) errors.push(`${at}: ${k} is missing`);
    for (const [k, s] of Object.entries(schema.properties ?? {})) if (k in value) errors.push(...validate(value[k], s, document, `${at}.${k}`));
    if (schema.additionalProperties && typeof schema.additionalProperties === "object")
      for (const [k, v] of Object.entries(value)) if (!(k in (schema.properties ?? {}))) errors.push(...validate(v, schema.additionalProperties, document, `${at}.${k}`));
  }
  return errors;
}
