// The visible name of the product. What a person sees is written with {marca} («OikSys») or {MARCA} («OIKSYS»), next to
// the {company} of the installation, and the build puts the names in place.
import { companyText } from "./installation.mjs";

export const PRODUCT_NAME = "OikSys";

/** The text with the names in place: {marca} as it is, {MARCA} in capitals. */
export const withNames = (text) =>
  companyText(text).replaceAll("{marca}", PRODUCT_NAME).replaceAll("{MARCA}", PRODUCT_NAME.toUpperCase());
