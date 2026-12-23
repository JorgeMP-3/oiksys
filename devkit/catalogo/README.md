# Catálogo de capacidades

Lo que una herramienta puede leer o proponer en OikSys: `capacidades.openapi.json`, en OpenAPI 3.1. Borrador del contrato
`oiksys-capacidades.v1` (**propuesta**).

Cada operación es una capacidad. Su `operationId` es el id que se usa en `leer("<id>")`, y `x-oiksys-capacidad` dice
su versión, el módulo que la sirve, su contrato, los permisos que pide a quien mira y si es estable.

- Lecturas y acciones solo por rutas públicas de OikSys. La herramienta llega con la sesión de quien la abre; las acciones requieren confirmación.
- Dentro de una versión, el módulo dueño solo añade campos: ignora los que no conozcas.
- `./devkit catalogo` lo lista. `./devkit preparar` escribe los tipos de cada respuesta en `oiksys/cliente/`.
- Lo mantiene quien mantiene OikSys: cuando cambia una capacidad, cambian a la vez el catálogo y el simulador
  (`pruebas/catalogo.test.mjs` lo comprueba).

`clientes.listar` y `anuncios.muro` solo están en el simulador: `devkit comprobar` rechaza un manifiesto que las pida.
