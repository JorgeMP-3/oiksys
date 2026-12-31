# The portal, drawn for the computer

Drawings of the screens of OikSys, made on 30 December 2026. Everything in them is invented. Nothing here is part of the product: this branch has no history in common with the others and is never merged.

- Each `*.html` opens by itself in a browser. `index.html` is Inicio and `cliente.html` the page of a client: Jorge approved both. The rest are the screens that were missing.
- `src/` writes them: `cd src && for f in pc clientes oficina administracion administracion_perfil primer-dia primer-dia-cuenta primer-dia-cliente agentes_cambios agentes_datos agentes_conversacion agentes_registro juntas; do python3 $f.py; done`. No package is needed.
- For whoever builds: `src/administracion-notas.md`, `src/agentes-notas.md`, `src/oficina-notas.md` and `src/primer-dia-informe.md` say where each thing comes from and what no reading of OikSys gives yet.
- `juntas.html` puts every screen beside how it was. Its pictures are not in this branch: `src/fotos/juntas.sh` takes them on the machine where it was drawn.
- `src/guardar.sh "what changed"` brings this copy up to date.
