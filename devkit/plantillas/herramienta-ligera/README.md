# Mi herramienta

Escribe aquí, para personas, qué hace y para quién. La descripción corta va en `oiksys-modulo.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev                    # contra el simulador de OikSys, con datos inventados
pnpm test                   # pruebas contra el simulador
../../devkit comprobar .    # lo que se mira antes de proponerla
```

Hecha con [`oiksys-devkit`](../../README.md). Para proponerla, [`publicar.md`](../../publicar.md).

### Ejemplo opcional de bloque

El documento `bloques/inicio.html` está apagado. Para ofrecerlo en Inicio, añade al manifiesto (JSON no admite
comentarios) el campo siguiente y cambia el ejemplo por tu contenido:

```json
"bloques": [{"id":"resumen", "titulo":"Resumen", "lugar":"inicio", "documento":"bloques/inicio.html", "alto":"m"}]
```

El test `[bloque:resumen] sin permiso` prueba el estado vacío con Carla. El tamaño del marco puede cambiar: adapta el
contenido al `alto` de `contexto()` y escucha `alCambiarContexto()`. Para un bloque de cliente usa el `cliente` de ese
contexto en cada lectura por cliente, y prueba que otro cliente recibe `cliente_no_permitido`.
