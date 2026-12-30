// OikSys frame v1 · gives an element its own CSS properties (`--at`, `--r`) from a template. The content policy takes no `style=`.
import { nothing } from "./lib/lit-html.js";
import { Directive, directive } from "./lib/directive.js";

/** `<li ${vars({ "--at": "40%" })}>` */
export const vars = directive(class extends Directive {
  render() { return nothing; }
  update({ element }, [values]) { for (const [name, value] of Object.entries(values)) element.style.setProperty(name, String(value)); return nothing; }
});
