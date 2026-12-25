# Proponer y publicar una herramienta

## 1. Crear y probar

Crea la herramienta con `./devkit crear <nombre> --titulo "<Título>"`. Completa en `oiksys-modulo.json` la
`descripcion`, la persona `dueno` y el nivel de publicación. En su carpeta, instala con
`pnpm install --frozen-lockfile` y arranca `pnpm dev`. El simulador usa datos inventados: prueba con Ana, Bruno y
Carla y simula un fallo de identidad.

Pasa `../../devkit comprobar .` completo. Corrige los errores antes de proponer la herramienta. Declara solo las
capacidades que necesite y sus permisos exactos; esos permisos no se conceden por escribirlos en el manifiesto.

## 2. Pedir su repositorio y abrir una PR

Desde la carpeta de la herramienta ejecuta `../../devkit proponer .` (en Windows, `node ../../bin/devkit.mjs proponer .`). Comprueba todo y prepara la issue con los datos necesarios; añade `--seco` para verla sin crearla. Quien mantiene OikSys crea el repositorio `oiksys-mod-<nombre>` y te da acceso.

Clona ese repositorio, copia la herramienta en él, crea una rama y abre una PR contra `main`. Sube también `oiksys/`
y `pnpm-lock.yaml`; no subas `node_modules/`, `dist/`, secretos ni datos reales. Para publicar, el manifiesto debe
indicar `publicacion.nivel` `grupo` (con sus roles) o `general`. `personal` es solo para uso local.

## 3. Revisión y publicación

Quien mantiene OikSys revisa la PR, pasa de nuevo `devkit comprobar` y comprueba, entre otras cosas, que sin permiso no se ve nada
y que un fallo de OikSys se muestra como tal. Si hace falta corregir algo, te lo pide en la PR. Una vez aprobada y
mergeada, la publicación necesita la aprobación correspondiente: quien mantiene OikSys aprueba `grupo`;
quien lo administra aprueba `general`, cualquier módulo completo (B2) y cualquier herramienta que toque datos personales. **Mergear no es aprobar
ni publicar.** Tras la aprobación, se publica la versión revisada en `/m/<nombre>/`.

Una persona administradora concede en Administración el permiso `herramientas:<nombre>:usar` a quienes deban abrirla.
En una herramienta de grupo también debe corresponderles uno de los roles declarados. Cada persona necesita además
los permisos de los datos que lee la herramienta: la lista del manifiesto no concede acceso. El menú «Herramientas»
y la dirección directa respetan esos permisos, y las lecturas usan la identidad de quien abre la herramienta.

## 4. Nueva versión

Sube `version` en el manifiesto, prueba y abre otra PR. Quien mantiene OikSys revisa y publica la nueva versión; puede volver a la
anterior si hace falta. Si actualizas el devkit, usa `devkit preparar` para renovar `oiksys/` en la herramienta y vuelve
a pasar `devkit comprobar` antes de proponer el cambio.

La identidad no se escribe en el manifiesto (`id`, `uuid` o `identidad`): si se asigna, lo hace el registro.
Para `grupo` o `general`, sustituye el nombre, título, descripción y correo de
ejemplo.
Cambiar `nombre` o `ruta`, o reutilizar un nombre retirado, no conserva la herramienta ni sus concesiones; pide una
operación revisada. `devkit comprobar --renombrar` solo permite revisar el cambio y muestra ese aviso.
