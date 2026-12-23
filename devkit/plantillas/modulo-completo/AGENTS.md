# Herramienta de OikSys · para agentes

Esta herramienta se hizo con `oiksys-devkit` y vive en su carpeta `herramientas/`. **Las reglas están en el
`AGENTS.md` del devkit (`../../AGENTS.md`): léelo antes de cambiar nada.** En corto:

- Lee de OikSys solo con `leer("<id>")` o `useCapacidad("<id>")` de `@oiksys/cliente`, y solo lo que dice
  `oiksys-modulo.json` (con sus permisos exactos). `../../devkit catalogo` lista lo que hay.
- Los datos propios se leen y modifican con `llamar()`; aplica el alcance del manifiesto en cada petición del servidor.
- Interfaz con `@oiksys/ui`. Nada de un CDN ni en línea. Dependencias con versión exacta y preguntando antes, solo del
  registro público (ni `git`, ni `file:`, ni URLs) y sin `.pnpmfile`: OikSys no publica una herramienta que lo traiga.
- `oiksys/` no se toca. Ningún secreto ni dato real.
- Antes de dar nada por terminado: `../../devkit comprobar .` en verde.

La identidad no se escribe en el manifiesto (`id`, `uuid` o `identidad`): si se asigna, lo hace el registro.
Para `grupo` o `general`, sustituye el nombre, título, descripción y correo de
ejemplo.
Cambiar `nombre` o `ruta`, o reutilizar un nombre retirado, no conserva la herramienta ni sus concesiones; pide una
operación revisada. `devkit comprobar --renombrar` solo permite revisar el cambio y muestra ese aviso.
