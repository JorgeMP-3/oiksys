# Qué vive dónde

{marca} App es la entrada del equipo: mantiene la sesión, la identidad y la navegación.
Cada módulo conserva sus propios datos, API y despliegue. Plane gestiona el trabajo de diseño.

## Quién es dueño de qué

| Dueño | Qué conserva y resuelve | Cómo participa {marca} App |
| --- | --- | --- |
| {marca} App (BFF) | Sesión, personas, roles, vínculos y Webs. | Da entrada a las herramientas y módulos. |
| Plane | Proyectos, encargos, briefing, aprobaciones y adjuntos de diseño. | Se conecta a Plane por su API. |
| Anuncios | Anuncios de Meta, veredictos y propuestas por cliente. | Da acceso a Anuncios, que sustituye a Analysis. |
| CRM | Contactos y resultados de concesionarios. | Módulo en marcha, separado de Plane y de Anuncios; sus lecturas siguen en modo sombra. |
| Tableros | Pizarras de campañas. | Da acceso a Tableros. ClickUp sigue siendo origen de datos. |
| Equipo y Administración | Personas, ajustes, roles y permisos. | El panel administra también permisos del MCP. |
| MCP de {marca} | Acceso de asistentes a las herramientas, según los permisos de cada persona. | Se conecta a las API de los módulos y a Plane. |
| Correo y Vaultwarden | Buzones y sus permisos; contraseñas del equipo. | Ofrece entradas a sus herramientas. |
| Webs | Registro de webs, versiones y revisiones. | El BFF guarda versiones y Vista sirve los archivos. |

## Qué guarda {marca} App

Solo su estado propio: sesiones, Webs, preferencias, roles de presentación y
auditoría del portal. Los roles de {marca} App no cambian las
pertenencias ni amplían los permisos nativos de Plane. La identidad de trabajo se
comprueba con el backend; este documento no crea un servicio nuevo de cuentas.
El catálogo y las guías son contenido público versionado, no copias de datos vivos.

## Cuando algo nuevo no encaja

Identifica al dueño del dato, su regla y el permiso necesario.
Si ya existen, amplía su contrato y presenta el resultado en {marca} App. Si falta dueño
o se propone otra persistencia, lleva al coordinador la necesidad y una propuesta
de reparto antes de implementarla; una decisión de estructura corresponde a quien dirige el producto.
No dupliques datos ni traslades lógica al BFF para evitar esa decisión.

Referencias de implementación: [BFF](../../src/server.mjs),
[sesiones](../../src/session-store.mjs), [roles](../../src/roles.mjs),
[preferencias](../../src/profile.mjs), [Webs](../../src/webs.mjs),
[registro de Webs](../../src/webs-store.mjs) y [catálogo](../../content/apps.json). Estado del CRM: ficha (oiksys@main:apps/crm.md); corte de ClickUp: Plane-v2#1486.
