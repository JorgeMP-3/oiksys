# Revisión de `JorgeMP-3/update-application`, primera vuelta

Revisa Claude (Opus 5.6). El cambio lo escribió otro agente; yo no he participado.

## NOT READY: `cb1da07f2f2837c3a49fb1eaeb1d2164fa052aad`

La orden hace lo que se pidió, y lo hace bien, menos en un caso: **un apagón justo después de actualizar borra los datos de la aplicación.** Es un arreglo pequeño.

## Lo que la frena

**Los datos copiados no se aseguran en el disco antes de borrar los originales.** `try_update` copia `/data` con `cp -a`, da la versión por buena y `finish_application_update` borra la copia original. El sistema tarda hasta unos 30 segundos en escribir de verdad lo copiado. Si se va la luz en ese rato, la orden ya ha dicho «Application updated», los archivos quedan con 0 bytes y no hay otra copia en el servidor. Solo queda el backup que se hiciera antes.

Cómo lo he visto: el código de este commit sobre un disco ext4 de prueba, con unos 6 s entre la copia y el final, y una copia del disco en varios momentos, tal como lo dejaría un apagón. No he cortado la luz de un servidor de verdad.

| Apagón después de «Application updated» | `citas.db` | `citas.json` | Original |
|---|---|---|---|
| 1 s | 0 de 344.064 bytes | 0 de 868.890 bytes | sigue en `.application-change`, y la siguiente orden lo borra |
| 10 s | 0 bytes | 0 bytes | borrado |
| 18 s | 0 bytes | 0 bytes | borrado |
| Los mismos tres, escribiendo el disco antes de confirmar | entero | entero | — |

Lo he repetido, porque depende de cuándo decide el sistema escribir. Sin asegurar el disco se perdieron los datos en 6 de 7 veces. Asegurándolo antes de confirmar, en ninguna de 2.

Hay que asegurar en el disco los archivos copiados, código y datos, antes de escribir `application-ready`. En `add-app` falta lo mismo antes de su marca: ahí no se pierden datos, pero el portal entero puede quedar apagado (está en el comentario de la PR 76). Conviene arreglar las dos en esta rama.

Para repetirlo: `power-cut.py`, en esta misma carpeta.

## Lo que he visto funcionar

En mi laboratorio, siguiendo solo la guía, con una aplicación inventada, registros y una base SQLite.

| Caso | Resultado |
|---|---|
| Versión buena | Entra en 15 s. Mismos datos, permisos, papeles y credencial |
| Le falta un módulo | Vuelve sola a la anterior en 32 s, y dice la causa |
| Borra los datos y se cae | Vuelve sola, con los datos intactos |
| Contesta 500, tarda 25 s en arrancar o solo escucha dentro | Vuelve sola, en 42 a 48 s |
| No cabe la copia de los datos | Vuelve sola, en 14 s |
| `kill -9` en cuatro momentos, y `start` | Tres vuelven a la anterior y el ya confirmado termina. Datos intactos |
| Diez órdenes equivocadas | Rechazadas sin parar nada |

El portal contestó siempre durante los cambios. La aplicación estuvo cerrada 13 s cuando fue bien y de 12 a 46 s cuando falló. Pasan las 26 pruebas de `site.py`.

## Sugerencias, no la frenan

- **Escribir el límite de tiempo.** Una versión sana que tarda 25 s en preparar sus datos se rechaza siempre: solo se esperan 15 s, o `timeout_s` más 5. Ni la guía ni el contrato lo dicen, y la primera migración grande se topará con ello.
- **Decir qué falló en la comprobación.** «Did not answer its health check» sale igual si contesta 500, si tarda o si no escucha donde debe.
- Avisar en la guía de que una versión que arranca bien y falla después ya no vuelve sola. Lo he leído en el código, no lo he probado.

## Lo que no he mirado

La batería completa, el ensayo `--applications` de su autora, un navegador en esta rama, varias aplicaciones a la vez y un apagón de verdad.
