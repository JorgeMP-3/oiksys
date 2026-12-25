// The site of a standalone installation, in the folder it is given.
import { build } from "../../src/build.mjs";

await build(process.argv[2]);
