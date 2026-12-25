# OikSys, explicado de forma sencilla

Lee esto antes de construir nada. Si eres un agente, úsalo para explicárselo a la persona con tus palabras, en cinco o
seis frases y sin tecnicismos.

## Qué es OikSys

OikSys es **la casa común de las herramientas de una empresa**. El nombre viene del griego: *oikos*, la casa, y
*systema*, piezas unidas. Cada persona tiene **una sola cuenta** y entra por dos puertas que dan los mismos datos con
los mismos permisos:

- **El portal**, en el navegador: dónde empieza el día. Qué tengo que hacer hoy, cómo van mis clientes, qué ha
  cambiado y dónde está cada cosa.
- **Su propio agente de IA** (Claude, ChatGPT o Codex), conectado por el **MCP de OikSys**: el agente puede ver y
  hacer lo mismo que esa persona, y nada más.

Las aplicaciones no se mezclan: cada una guarda sus datos y las demás se los piden por su API. Los permisos los da el
panel de Administración y **cada aplicación los vuelve a comprobar**: nadie ve más de lo que le toca.

OikSys sirve para cualquier empresa: el nombre, la marca y los datos de cada una son ajustes de su instalación.

## Un ejemplo: una agencia de marketing para concesionarios

Los datos inventados del simulador son los de una empresa que ayuda a **concesionarios de coches** a vender más en el
canal online. Su trabajo de cada mes, contado en sencillo:

1. Para cada **cliente** (un concesionario o un grupo de concesionarios) se prepara la **campaña** del mes: las
   **piezas** de diseño (una oferta, un vídeo…), que se encargan, se aprueban y se entregan en **Plane**.
2. Las piezas se publican como **anuncios** en Meta (Facebook e Instagram), en las **cuentas** publicitarias del
   cliente. **Anuncios** reúne cuánto se gasta y qué resultados da cada uno.
3. Los anuncios traen **leads**: personas interesadas que llegan al CRM del concesionario y pueden acabar en cita y
   en venta. El **CRM** de OikSys junta esos resultados.
4. El equipo mira todo junto para decidir qué funciona y qué cambiar el mes siguiente.

Ahí es donde encaja una herramienta tuya: una vista o un cálculo sobre esos datos que hoy no tienes a mano.

## Palabras que vas a oír

| Palabra | Qué significa |
|---|---|
| **Cliente** | La empresa para la que trabaja la tuya; en el ejemplo, un concesionario o un grupo. No es el comprador del coche |
| **Persona** | Quien entra en OikSys con su cuenta: alguien del equipo o una persona invitada de un cliente |
| **Campaña** | El trabajo comercial de un cliente en un mes |
| **Pieza** | Una unidad de trabajo de diseño de un cliente en Plane: una oferta, un vídeo… |
| **Anuncio** | Un anuncio publicado en Meta dentro de una cuenta del cliente |
| **Lead** | Una persona interesada que llega al CRM de un concesionario. Las fuentes del CRM pueden repetir leads: no se suman |
| **Permiso** | Lo que una persona puede ver o hacer, por ejemplo `anuncios:leer`. Lo concede Administración |
| **Capacidad** | Una lectura de OikSys que una herramienta puede pedir, con su permiso. Están en el catálogo (`./devkit catalogo`) |
| **Herramienta** | Una página tuya que vive en el portal, en `/m/<nombre>/`, y lee con los permisos de quien la abre |
| **Manifiesto** | `oiksys-modulo.json`: el nombre, el dueño, qué lee, qué permisos pide y para quién es |
| **Simulador** | Un OikSys de mentira, en tu ordenador, con personas y datos inventados |

## Las aplicaciones de OikSys

- **Portal:** la entrada común, con sesión, navegación, Inicio y las herramientas del equipo.
- **MCP:** conecta el agente de cada persona con OikSys, dentro de sus permisos.
- **Plane:** organiza el trabajo de diseño: proyectos, piezas, materiales y aprobaciones. Sustituye a ClickUp.
- **Anuncios:** los anuncios de Meta de cada cliente, con sus cifras, veredictos y propuestas.
- **CRM:** los contactos y resultados de los concesionarios.
- **Tableros:** las pizarras de campañas del equipo.
- **Administración:** personas, roles y permisos.

## Qué puedes construir

| Tipo | Qué es | ¿Con este kit? |
|---|---|---|
| **Herramienta ligera** | Una página que lee datos de OikSys y los presenta, filtra o calcula. Sin servidor propio | **Sí, hoy** |
| **Panel** | Ordenar el portal e Inicio a tu gusto | No hace falta kit: se hace en el portal, con «Mi vista» |
| **Módulo completo** | Una herramienta con datos propios (guardar notas, envíos…) y su propio servidor | Sí, en tu ordenador; publicarlo necesita el visto bueno de quien administra OikSys |
| **Escribir en OikSys** | Crear o cambiar algo en Plane, Meta, el correo o el CRM desde una herramienta | Se practica en el simulador con `ejecutar()`: vista previa, confirmación de la persona y recibo. La primera acción elegida es comentar un anuncio; se activa en el portal por separado |
| **Ver tus datos reales en local** | Probar tu herramienta con tus datos y tus permisos, en vez de los inventados | Con un token personal de solo lectura (`OIKSYS_REAL=1 pnpm dev`), cuando el portal lo active. Hasta entonces, el simulador |

Si lo que la persona quiere necesita escribir fuera de su herramienta, propón la versión que solo lee y que pida lo que falta
(`AGENTS.md`, «Si falta algo»).

## Tu herramienta, de tu ordenador al portal

1. **Crear:** `./devkit crear <nombre>` saca la herramienta de la plantilla.
2. **Probar:** `pnpm dev` la abre dentro del simulador. Cambia de persona de prueba (Ana lo ve todo, Bruno un cliente,
   Carla nada) y simula caídas.
3. **Comprobar:** `devkit comprobar` mira que no lleve secretos ni nada de fuera, que solo lea lo que declara y que
   sus pruebas pasen.
4. **Proponer:** se pide su repositorio y se abre una PR ([`publishing.md`](publishing.md)).
5. **Revisar y publicar:** quien mantiene OikSys la revisa y, con la aprobación que toque, la publica en el portal.
   Una persona administradora da el permiso de usarla a quien deba.

Una vez publicada, la herramienta pide cada dato al portal con la identidad de quien la abre: si alguien no ve un
cliente en OikSys, tampoco lo ve en la herramienta. Declarar un permiso en el manifiesto no lo concede. El agente puede
usar el MCP para entender los datos reales; la herramienta no llama al MCP y en el kit solo hay datos inventados.

Una herramienta puede elegir su área de menú y ofrecer bloques para Inicio o para la página de un cliente. Cada bloque
usa su propio documento, respeta los mismos permisos de la herramienta y se adapta al tamaño que recibe del marco.
