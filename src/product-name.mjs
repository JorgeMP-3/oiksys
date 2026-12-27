// The visible name of the product. What a person sees is written with {marca} («OikSys») or {MARCA} («OIKSYS»), next to
// the {company} of the installation, and the build puts the names in place.
import { companyText } from "./installation.mjs";

export const PRODUCT_NAME = "OikSys";

/** The text with the name of the product in place: {marca} as it is, {MARCA} in capitals. */
export const withProduct = (text) => text.replaceAll("{marca}", PRODUCT_NAME).replaceAll("{MARCA}", PRODUCT_NAME.toUpperCase());
/** And with that of the company. */
export const withNames = (text) => withProduct(companyText(text));
