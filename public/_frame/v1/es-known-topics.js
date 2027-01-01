// OikSys frame v1 · what is worth knowing of any client, in Spanish: how each thing is called when nobody has written it, and the words that say
// that somebody has (known-topics.js). They are looked for in lower case, with their accents: «de tú» is not «de tu parte».

/** The client in which the company keeps how it works, by its exact name: the same one that the connector looks for (mcp/plane_mcp/tools/client_context.py). */
export const COMPANY = "La oficina";

export default [
  { id: "approves", title: "Quién aprueba", words: /\b(aprueb|aprob|autori[cz]|decide|visto bueno|(da|dan|dar) el (ok|sí))/ },
  { id: "pays", title: "Cómo paga", words: /\b(paga|pagan|pagar|pago|pagos|cobra|cobro|cobros|cobrar|cobrarle|factura|facturas|facturar|facturaci[oó]n|domiciliado|domiciliaci[oó]n)\b/ },
  { id: "contact", title: "A quién llamar", words: /\b(llama|llamar|llamarle|llamarla|llamadle|llamadla|avisa|avisar|contacto|contactar|(se )?hablar? con|escribirle|whatsapp)\b/ },
  { id: "tone", title: "Cómo hablarle", words: /\b(de tú|de usted|tuteo|tutear|tutea|tono|hablarles?|trato|tratarles?)/ },
  { id: "never", title: "Qué no se hace", words: /\b(nunca|jam[aá]s|no se|no quieren?|evitar?|prohibido|nada de|sin permiso)(?![\p{L}])/u },
];
