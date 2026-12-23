# `./devkit comprobar`

Lo que se mira antes de proponer una herramienta, y otra vez cuando se revisa.

| Paso | Qué mira |
|---|---|
| `manifiesto` | `oiksys-modulo.json` cumple `oiksys-modulo.v1`; sus capacidades están en el catálogo; sus permisos son exactamente la unión de los de sus capacidades |
| `continuidad` | Compara nombre y ruta con `origin/main`; `--renombrar` permite revisar el cambio con un aviso |
| `oiksys` | La carpeta `oiksys/` es la de este devkit, sin tocar |
| `lecturas` | Solo lee con `leer`/`useCapacidad`/`rutaDe` y un id literal del manifiesto; ninguna otra red (`fetch`, `WebSocket`…) ni rutas a mano |
| `sin-cdn` | Nada de otro servidor en el código, la página o los estilos; nada en línea en el HTML |
| `dependencias` | `pnpm-lock.yaml`, versiones exactas, `packageManager` fijo, `minimumReleaseAge` ≥ 14 días, sin scripts de instalación y las versiones de `@oiksys/ui` |
| `secretos` | Claves, tokens, JWT, contraseñas escritas y ficheros `.env` |
| `instalar`, `tipos`, `pruebas`, `build` | `pnpm install --frozen-lockfile --ignore-scripts`, `typecheck`, `test` (contra el simulador) y `build` |
| `build-sin-cdn` | El build no pide nada a otro servidor ni lleva nada en línea |

`--rapido` hace solo las comprobaciones estáticas, sin instalar nada. Sale con 0 si todo está en verde.

No es la barrera: la API de cada módulo vuelve a comprobar los permisos de quien mira, y otra persona revisa el código.

Al final de la comprobación completa, el kit calcula una huella de los ficheros antes y después de probar el aislamiento y falla si cambian. El servidor del módulo corre en un proceso propio, separado del simulador y del que realiza las peticiones; una salida anticipada no cuenta como éxito.

La comprobación de aislamiento propia del kit prueba `GET` y `POST /notas?cliente=…`, la convención de la plantilla, con un cliente que Bruno no alcanza. Primero comprueba que la ruta y el cuerpo funcionan con Ana; si no, falla sin afirmar que haya aislamiento. `comprobar` muestra un aviso de cobertura parcial: las rutas y cuerpos personalizados requieren pruebas adicionales: el manifiesto todavía no los declara.
