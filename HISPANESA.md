# Hispanesa (entorno B)

Copia **independiente** de la aplicación de Tasación Inteligente VO, con su propio
GitHub, su propio proyecto de Google Cloud / Firebase y su propia facturación.
No comparte nada con la aplicación de producción de Grupo Bafer.

| Recurso | Valor |
|---|---|
| Proyecto de Google Cloud / Firebase | `hispanesa` |
| Base de datos Firestore | `hispanesabd` (europe-west1) |
| Bucket de Storage | `hispanesa.firebasestorage.app` (europe-west1) |
| Servidor (Cloud Run) | servicio `hispanesa` en europe-west1 |

## Candado anti-producción
`src/config/entornoHispanesa.ts`: el servidor se detiene al arrancar si el proyecto no es
`hispanesa`, si la base de datos es `baffer-*`, si el bucket no es de Hispanesa o si
`VERTEX_PROJECT_ID` apunta a producción.

En este repositorio no están los scripts de mantenimiento ni de despliegue de producción.

## Correo desactivado
`CORREO_DESACTIVADO` (por defecto, **desactivado**): `sendEmail` no envía nada y guarda cada
correo (para, asunto, remitente, cuerpo resumido, fecha) en la colección `correos_bloqueados`.
La recuperación de contraseña tampoco recurre al envío de Firebase.
Solo se envía correo con `CORREO_DESACTIVADO=false`.

## Usuarios
No hay correos con permisos fijos: el Súper-Admin se asigna en `users/{uid}.role = 'admin'`.

## Herramientas en local
Cargar siempre el entorno aislado antes de usar `gcloud` o `firebase`:

```powershell
. "C:\Oscar\Coches\Aplicación\tools\hispanesa-entorno.ps1"
```

Usa credenciales propias (`tools\hispanesa-config`) y deja intacta la configuración normal de `gcloud`.

## Sincronizar con producción
Hispanesa no comparte historial con `Apraivia/bafer-ai` (es una copia limpia), así que los
cambios de producción se traen como parche. El último commit de producción incluido está en
`.hispanesa-sync`.

```bash
git fetch apraivia main                       # solo lectura: el push a Apraivia está bloqueado
BASE=$(tr -d "\r\n" < .hispanesa-sync)
git diff --binary --full-index $BASE apraivia/main > /tmp/sync.patch
git apply --3way /tmp/sync.patch              # resolver conflictos si los hay
# Revisar que no entran referencias a producción (proyecto, baffer-*, correos fijos de admin)
git rev-parse --short apraivia/main > .hispanesa-sync
npm ci && npx tsc --noEmit && npx vitest run && npm run build
git commit -am "Hispanesa: sincroniza con producción hasta <commit>"
```

## Desplegar
Con el entorno aislado cargado:

```powershell
.\scripts\hispanesa\desplegar.ps1 -SoloComprobar   # comprueba sin desplegar
.\scripts\hispanesa\desplegar.ps1                  # despliega el servidor
firebase deploy --only "firestore,storage"         # reglas (solo si cambian)
firebase deploy --only hosting                     # web (solo si cambia firebase.json o public/)
```

El servidor está bajo demanda: se apaga si nadie lo usa y no ejecuta procesos automáticos
(`DISABLE_BACKGROUND_CRONS=true`). Ayvens y renting se sincronizan a mano desde la aplicación.

## Claves y usuarios
```powershell
.\scripts\hispanesa\guardar-secreto.ps1 -Nombre GEMINI_API_KEY      # pide el valor sin mostrarlo
npx tsx scripts/hispanesa/crear-superadmin.ts --email=correo@dominio  # crea o promueve un Súper-Admin
```
Los secretos guardados se conectan al servidor en el siguiente despliegue.
La URL del feed de Ayvens se configura desde la aplicación (se guarda en `settings/ald_config`).

## Replicar los datos de producción (entorno B como copia)
Hispanesa puede alinearse con los datos reales de producción. **Trata datos personales de
clientes**: hazlo solo con el visto bueno del responsable de los datos. En Hispanesa el envío
de correos está desactivado, así que la réplica no genera avisos a clientes.

Por qué no se usa la importación nativa de Firestore: **aplica el límite de 1500 bytes por campo
indexado aunque el campo esté exento**, y las tasaciones tienen textos y fotos embebidas largos.
La copia se hace con el Admin SDK (como escribe la propia aplicación), que sí respeta las exenciones.

Sobre la indexación (importante): producción tiene la indexación automática desactivada
globalmente, pero `hispanesabd` (base nueva) **no permite** desactivarla globalmente, así que la
tiene activada. Por eso `-Exenciones` exime **solo los campos grandes concretos** (lista en el
script) y NO colecciones enteras: eximir una colección entera desactivaría sus índices y rompería
las consultas que los necesitan (Logística, errores, etc.).

```powershell
. C:\Oscar\Coches\Aplicación\tools\hispanesa-entorno.ps1
# Primera vez (o si producción añade colecciones nuevas): incluye -Exenciones
.\scripts\hispanesa\sincronizar-con-produccion.ps1 -Admin tu-correo@dominio -Exenciones
# Actualizaciones posteriores:
.\scripts\hispanesa\sincronizar-con-produccion.ps1 -Admin tu-correo@dominio
```

El script copia las 41 colecciones a `hispanesabd`, copia las fotos del bucket de producción
(~4,75 GB) y restaura tu usuario administrador. Notas:
- **Sobrescribe**, no borra: un documento borrado en producción no desaparece en Hispanesa. Para
  una réplica idéntica desde cero, vaciar antes con `firebase firestore:delete --all-collections
  --database hispanesabd --force`.
- **Los accesos (contraseñas) no se copian**: Firebase Auth va aparte. Los usuarios de producción
  aparecen en los datos pero no pueden iniciar sesión hasta crearles acceso.
- Los cubos temporales de exportación/importación ya se borraron tras la primera réplica.

### Sincronización semanal (a mano por ahora)
Lanzador único que carga el entorno, ejecuta la réplica y guarda un registro con fecha en
`tools/hispanesa-config/logs/` (conserva los 12 últimos). No necesita tener el entorno cargado antes.

```powershell
# Comprobar que todo está listo sin copiar nada:
powershell -ExecutionPolicy Bypass -File "C:\Oscar\Coches\Aplicación\tools\hispanesa-sincronizacion-semanal.ps1" -SoloComprobar
# Sincronizar (datos + fotos + admin):
powershell -ExecutionPolicy Bypass -File "C:\Oscar\Coches\Aplicación\tools\hispanesa-sincronizacion-semanal.ps1"
```

Para automatizarla más adelante hay dos vías: una **tarea del Programador de tareas de Windows**
que ejecute ese mismo comando una vez por semana (requiere el equipo encendido a esa hora), o un
**trabajo programado en GCP** (corre aunque el PC esté apagado, pero exige dar a la cuenta de
servicio de Hispanesa acceso de lectura a producción). De momento se lanza a mano.
