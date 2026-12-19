# Cómo actualizar el manual de usuario

El manual tiene **una sola fuente**: los ficheros Markdown de `src/manual/contenido/`. De ellos salen:

- la **Ayuda dentro de la aplicación** (icono **?** de la cabecera y botones **?** de cada pantalla), que se actualiza sola al desplegar la aplicación;
- el **PDF** (`docs/manual/Manual-de-usuario.pdf`), que se genera con un script.

Regla principal: **el manual describe la aplicación tal como es**. Lo que no funciona o se contradice no se «arregla» en el texto: se anota en [`INFORME-INCIDENCIAS.md`](INFORME-INCIDENCIAS.md).

## Qué hay y dónde

| Qué | Dónde |
|---|---|
| Capítulos (un fichero por capítulo) | `src/manual/contenido/NN-nombre.md` · formato en su [`README.md`](../../src/manual/contenido/README.md) |
| Capturas | `public/manual/img/NN-modulo-NN-nombre.webp` |
| Qué apartado abre cada botón **?** | `src/manual/pantallas.ts` |
| Lectura, filtro por rol, búsqueda y novedades | `src/manual/manual.ts` |
| Panel de la Ayuda | `src/components/ayuda/` |
| Pruebas | `src/test/manual/Manual.test.ts` |
| Datos de demostración | `scripts/manual/seed-demo.ts` (solo funciona contra `baffer-test`) |
| Capturas automáticas | `scripts/manual/capturas.ts` y `lib-capturas.ts` |
| PDF | `scripts/manual/pdf.ts` |

## Cambiar un texto

1. Edita el capítulo en `src/manual/contenido/`.
2. **No cambies los identificadores** `{#...}` de los apartados aunque cambies el título: los usan los botones **?** y los enlaces.
3. Si un apartado es solo para algunos roles, ponlo debajo del título: `<!-- roles: financiero, admin -->`.
4. Ejecuta las pruebas del manual: `npx vitest run src/test/manual`.

## Añadir una tarea o una pantalla nueva

1. Añade el apartado `## Título {#modulo-tarea}` en su capítulo, con un id nuevo, corto y en minúsculas.
2. Si la pantalla tiene botón **?**, añade la pareja en `src/manual/pantallas.ts` y pon en la pantalla `<BotonAyuda pantalla="..." />` (en las ventanas de Logística basta con `ayuda="..."` en `ModalLogistica`).
3. Las pruebas fallan si un botón apunta a un apartado que no existe, si se repite un id, si falta una imagen o si un enlace interno está roto.

## Avisar a los usuarios de los cambios («Novedades en la ayuda»)

Añade un apartado **arriba** de `20-historial.md`, con su fecha:

```markdown
## 1.1 · 20/01/2027 {#historial-1-1}
<!-- fecha: 2027-01-20 -->

- Nuevo apartado: [Cambiar el transportista](#logistica-cambiar-transportista).
```

Cada usuario verá un punto en el icono **?** hasta que abra la Ayuda. Lo visto se guarda en su navegador, así que si cambia de equipo verá las novedades una vez más.

Actualiza también `version` y `fecha` en la cabecera de `00-portada.md` (salen en la portada del PDF).

## Rehacer las capturas

Las capturas se hacen **siempre con datos de demostración** en `localhost` contra `baffer-test`. Nunca con datos de producción.

1. Arranca la aplicación en local (`npm run dev`), conectada a `baffer-test`.
2. Crea los datos de demostración (usuarios, coches DMN, tasaciones, órdenes, pólizas…):
   ```
   npx tsx scripts/manual/seed-demo.ts             # simulación: dice qué haría
   npx tsx scripts/manual/seed-demo.ts --ejecutar  # los crea (borra antes los anteriores)
   ```
   El script **se niega a funcionar** si la base de datos no es `baffer-test`. Las contraseñas de los usuarios de demostración se guardan en `scripts/manual/.demo-credenciales.json`, que no se sube al repositorio.
3. Haz las capturas:
   ```
   npx tsx scripts/manual/capturas.ts                  # todas (unos 25 minutos)
   npx tsx scripts/manual/capturas.ts 08-logistica     # solo las que empiezan así (admite varias separadas por comas)
   ```
   Cada captura oculta lo que no sea de demostración y **no se guarda** si queda a la vista una matrícula, un bastidor, un correo o una clave reales. Revisa igualmente las imágenes nuevas antes de subirlas.
4. Para una captura nueva, añade su definición en `scripts/manual/capturas.ts` (usuario, móvil o no, pasos) y cítala en el capítulo.
5. **Al terminar, borra los datos de demostración**, para que no aparezcan en la aplicación:
   ```
   npx tsx scripts/manual/seed-demo.ts --borrar
   ```

Requisitos: Chrome instalado (`C:/Program Files/Google/Chrome/Application/chrome.exe`, o la variable `CHROME_PATH`) y las credenciales de Google Cloud del equipo con acceso a `baffer-test`. En Windows, después de cualquier `npm install` hay que reinstalar los binarios nativos (sharp, rollup, lightningcss, tailwind oxide, esbuild) con `npm i --no-save --os=win32 --cpu=x64 ...`; si no, la aplicación no arranca en local.

## Generar el PDF

```
npx tsx scripts/manual/pdf.ts                         # → docs/manual/Manual-de-usuario.pdf
npx tsx scripts/manual/pdf.ts --salida otro.pdf --html
```

Usa los mismos ficheros Markdown, `marked` para pasarlos a HTML y el Chrome del equipo para imprimir el PDF (A4, portada, índice, un capítulo por página y número de página). Las capturas se pasan a JPEG para que el PDF pese unos 4 MB. Si el PDF de destino está abierto en un visor, ciérralo antes.

## Datos pendientes

`[PENDIENTE: ...]` marca un dato que falta. Ahora mismo no queda ninguno. La prueba `solo quedan los datos [PENDIENTE] conocidos` falla si aparece uno: complétalo o, si debe quedarse, añádelo a la lista de la prueba y a esta sección.

El contacto de soporte (`19-soporte.md`) es provisional: cámbialo cuando haya un buzón definitivo.

## Antes de publicar

- [ ] `npx vitest run src/test/manual` en verde.
- [ ] `npx tsc --noEmit` sin errores.
- [ ] Capturas nuevas revisadas a ojo: solo datos de demostración.
- [ ] Historial y versión de la portada actualizados.
- [ ] PDF regenerado.
- [ ] Datos de demostración borrados de `baffer-test` (`seed-demo.ts --borrar`).
- [ ] Revisada la tabla de permisos del capítulo «Roles» frente a **Configuración → Permisos por rol** de producción (en pruebas no son los de fábrica).
