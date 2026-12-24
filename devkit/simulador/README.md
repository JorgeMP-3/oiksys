# Simulador: un OikSys de mentira

Hace en local lo que una herramienta toca de OikSys, con **datos inventados**:

1. **El shell:** la cabecera de la página (`/_shell/v1/…`, `/styles.css`) con los tokens del sistema de diseño y una
   barra mínima con la persona de prueba.
2. **La identidad:** en cada petición a `/api/<módulo>/…` firma una identidad de prueba con la forma de
   `oiksys.identity.v1` (RS256, 15 segundos, para ese módulo) y el módulo la comprueba como en OikSys. La clave se
   genera al arrancar y no sirve para nada más.
3. **Los módulos:** responden las capacidades del catálogo con la forma de sus contratos y los mismos errores (400,
   401, 403, 404, 409, 503). Lo que no está en el catálogo da 404.

```sh
node simulador/servidor.mjs [--puerto 4810] [carpeta de una herramienta …]
./devkit simular [carpeta …]                    # lo mismo
```

`/_sim/` cambia de persona o simula caídas. `/_sim/identidad` enseña la identidad firmada que recibe el módulo, para
aprender (en OikSys nunca llega al navegador). Las personas están en `personas.json` y los datos salen de una semilla
en `datos.mjs`: los mismos para la misma fecha, en cualquier máquina.

El build de producción servido con `devkit simular` se abre sin la caja de OikSys, por lo que sus lecturas fallan
cerradas. Para probar las lecturas en local usa `pnpm dev` o las pruebas contra el simulador.

Para probar una herramienta con datos reales, crea un token personal en tu cuenta del portal y guárdalo en
`~/.config/oiksys/token` con permisos `0600`, o establece `OIKSYS_TOKEN`. Ejecuta `OIKSYS_REAL=1 pnpm dev` desde la
herramienta. Los datos llegan a tu ordenador y usan los permisos de quien creó el token; no los guardes en pruebas ni
ejemplos. Para volver a los datos inventados, ejecuta `pnpm dev` sin `OIKSYS_REAL`.

Los bloques se abren en `/__bloques/<herramienta>/<lugar>/<id>`; con una sola herramienta montada también vale
`/__bloques/<lugar>/<id>`. Para un bloque de cliente se puede elegir un `cl_…` sintético con el selector o con
`?cliente=cl_…`. Cambia persona y tamaño para probar cada estado. El marco puede asignar otro tamaño al declarado.
