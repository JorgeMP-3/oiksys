# Permiso de uso por herramienta · extensión de `oiksys.permisos.v1`

> **Status:** in force for tool identity (BFF schema 21). It extends, and does not replace,
> [`oiksys.permisos.v1`](oiksys-permisos-v1.md).

Each registered tool has an immutable BFF-assigned UUID. Use authorization is keyed by this ID, never by its name.
Granting use does not grant capabilities or client access; the owning module checks each read.

## Resolución

- El rol del equipo es la plantilla. Una excepción explícita de la persona sustituye a su plantilla para esa herramienta:
  `true` concede y `false` deniega; sin excepción manda el rol, y sin plantilla se deniega.
- Una persona desconocida, invitada o dada de baja no puede usarla. El shell comprueba su registro y publicación antes de consultar el permiso: una herramienta desconocida o no
  publicada se deniega aunque quede una concesión antigua. La identidad de una herramienta no se reutiliza para otra.
- La visibilidad por nivel de publicación y el permiso de uso se aplican ambos; el menú no abre una puerta adicional.
  El acceso directo a `/m/<nombre>/` y el puente del iframe vuelven a comprobar el uso de esa herramienta.
- Una fila ilegible deniega y no deja caer al rol. Si falla la lectura del registro o de los permisos, la llamada falla
  cerrada: la ruta directa responde 503 y el menú no muestra herramientas, nunca con un permiso supuesto o anterior.
- El BFF ofrece al menú y a la guarda del shell la función asíncrona propuesta
  `PermisosStore.puedeUsarHerramienta(personaId, toolId, handle = this.db)`: `true` o `false` para una decisión válida,
  y error si no puede resolverla. La persona procede de la sesión autenticada en el servidor, nunca de un ID aportado
  por el navegador; the shell resolves the route to a verified published tool ID before calling it. Firma acordada con el dueño del corte 3.

## Administración: extensión de las rutas existentes

Solo quien administra (`can_manage_roles`) lee y cambia estos permisos desde la pantalla **Administración → Permisos**
que ya existe; no se crea una pantalla nueva. Los nuevos campos de `GET /api/admin/permisos` son aditivos: el resto del
formato y sus consumidores existentes conservan sus reglas.

```json
{
  "herramientas": [{"id": "<tool-uuid>", "nombre": "resumen-clientes", "titulo": "Resumen de clientes", "state": "published"}],
  "herramientas_roles": {"paid": {"<tool-uuid>": true}},
  "herramientas_personas": {"<uuid>": {"<tool-uuid>": false}}
}
```

The administration list comes from the persistent BFF registry and includes title, name, ID and publication state.
The serving gate checks the approved bundle link against the active publication; a manifest alone cannot establish
identity. Retired tools and unmatched legacy grants remain visible for review and removal and grant no access.

Con `OIKSYS_BFF_HERRAMIENTAS=0` o ausente, el BFF omite los campos de herramientas y los permisos existentes siguen
funcionando. Con el flag activo, un fallo al leer el registro da 503; no se presenta como una lista vacía. Una escritura
que incluya una herramienta se rechaza si el registro no está disponible, sin aplicar parcialmente el resto de cambios.
La persona que administra puede elegir rol o persona en la pantalla actual. Una excepción ausente significa «como su
rol»; `false` es una revocación explícita, y sin fila para el rol significa denegar.

`PUT /api/admin/permisos` acepta, además de los cambios existentes, estas variantes dentro de `changes`:

```json
{"kind": "rol", "role": "paid", "herramienta": "<tool-uuid>", "action": "usar", "permitido": true}
{"kind": "persona", "user_id": "<uuid>", "herramienta": "<tool-uuid>", "action": "usar", "permitido": false}
```

`permitido: null` retira la fila: para un rol vuelve a denegar; para una persona vuelve a su rol. `true` o `false`
fijan la decisión. Se exige que la herramienta esté registrada, the fields and tool ID are valid y no haya destinos
repetidos. Se mantiene el límite de cambios, la validación de Origin y CSRF, la versión de la foto y el 409 por conflicto.
La guarda de cambios sobre los propios permisos o el propio rol es la misma de `oiksys.permisos.v1`.

Las escrituras se vuelven a autorizar dentro de la transacción y bajo el mismo bloqueo que los demás permisos. Cada
cambio efectivo se audita con actuante, destination, tool ID, `usar`, valor anterior y nuevo; la versión de
`GET /api/admin/permisos` y la del alcance efectivo avanzan con el cambio. Una retirada no deja una concesión latente.
No se cambia el significado de `leer`, `editar` o `borrar`, ni se amplían automáticamente las credenciales de servicios.

## Preparación y vuelta atrás

The migration transfers role and person grants only where correspondence has been verified; unmatched grants remain
visible and cannot authorize access. If `ejemplo` is already published, its bundle and grants are verified and linked
once; otherwise it receives an ID at first publication. Rename preserves ID and grants; retirement disables access, and
a later publication reusing the name receives a new ID and no grants. Registration failures and concurrency fail closed.

The later BFF release must include a backup, migration verification and rollback with tools disabled until a valid guard
is restored. An older image that authorizes by name must not serve tools.
