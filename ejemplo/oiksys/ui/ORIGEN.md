# OikSys design system

`src/` is `@oiksys/ui`: the components and tokens every tool shares. `./devkit preparar` copies it into the `oiksys/`
folder of each tool and `./devkit comprobar` checks that the copy matches. `tokens-shell.css` is a copy of the shell's
tokens (`node devkit/scripts/tokens.mjs`) and only the simulator serves it.
