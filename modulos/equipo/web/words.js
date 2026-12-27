// The word this company has for its clients (docs/contracts/installation-vocabulary.md). /_shell/v1/marca.js gives it, as it
// gives the visible name (marca.js). Without that script, or in a company that has chosen none, each text stays as it is
// written here. Only the texts of the page go through it, never a name or an identifier.
const given = globalThis.oiksysWords;
export const clientText = given?.clientText ?? ((text) => text);
export const phrase = given?.phrase ?? ((parts, ...values) => String.raw({ raw: parts }, ...values));
export const agree = given?.agree ?? ((m) => m);
export const invited = given?.invited ?? ((client) => client);
