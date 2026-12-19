# Informe de incidencias detectadas al preparar el manual

**Uso interno. No forma parte del manual de usuario.** Sacado del código (rama `feat/logistica`, commit `de11efe`) y completado al recorrer la aplicación en `localhost` con los datos de demostración de `baffer-test` (fases 3 y 6, 13/12/2026).

Gravedad: 🔴 alta · 🟠 media · 🟡 baja.

## 1. Riesgos de seguridad

| # | Gravedad | Qué | Dónde |
|---|---|---|---|
| S1 | 🔴 | **Cuentas con privilegios por correo fijo.** Dos direcciones concretas tienen trato de Súper-Admin y de personal de tasación sea cual sea su rol (una personal y `admin@bafer.local`). Si alguien consigue una de esas cuentas, o una se da de alta con ese correo en otro proveedor, obtiene acceso total. | `firestore.rules` (`isStaff`, `isAdmin`) |
| S2 | 🟠 | **Cuenta de respaldo del servidor** (`admin@bafer.local`, ajuste `admin_fallback`). Las reglas de Seguros indican que el servidor la usa en modo de respaldo. Conviene confirmar dónde se guardan sus credenciales y quién puede usarlas. No se documentará en el manual. | `firestore.rules`, `settings/admin_fallback` |
| S3 | 🟠 | **Cualquier usuario con sesión, incluido un cliente invitado, puede leer la lista completa de usuarios** (correos, roles, casillas). | `firestore.rules` → `users: allow read: if isSignedIn()` |
| S4 | 🟠 | **Funciones de IA sin control de rol.** Cualquier usuario con sesión, incluido un invitado, puede lanzar directamente las funciones de IA (lectura de documentos, análisis de daños, valoración de mercado, maquetación, clasificación). Hay un riesgo de coste por abuso. | `src/server/routes/geminiAiRoutes.ts` (solo exige sesión) |
| S5 | 🟡 | **Rutas públicas sin sesión:** feeds XML (`/export/*`, `/api/export/*`), `view-image`, el proxy de imágenes externas y el webhook del CRM. Los feeds probablemente sean públicos a propósito (portales). Conviene confirmar que no exponen datos financieros ni de clientes. | `server.ts` → `verifyFirebaseToken` |
| S6 | 🟡 | **Rutas de depuración** (`/api/test-gemini`, `/api/debug-env-and-vertex`) abiertas sin sesión cuando el servidor no se ejecuta en modo producción. Hay que confirmar que en Cloud Run `NODE_ENV=production`. | `server.ts` |
| S8 | 🔴 | **Las cuentas de acceso son las mismas en pruebas y en producción** (un solo proyecto de Firebase con dos bases de datos). Al entrar, si el usuario no tiene ficha en la base de datos de ese entorno, **la aplicación borra su cuenta de acceso**. Ejemplo: un usuario real que pruebe `localhost` (que usa `baffer-test`) y no tenga ficha allí pierde su cuenta también para producción. Además, entrar como `admin@bafer.local` o con el correo del propietario crea o asciende la ficha a Súper-Admin automáticamente. | `App.tsx` → inicio de sesión (`deleteUser` si no hay ficha; `isAdminSeed`) |
| S7 | 🟡 | Cualquier usuario con sesión puede **leer y crear** comentarios de calibración de la IA (`valuation_feedback`). | `firestore.rules` |

## 2. Contradicciones entre interfaz, servidor y reglas

| # | Gravedad | Qué | Detalle |
|---|---|---|---|
| C1 | 🟠 | **Eliminar tasaciones.** El permiso «Eliminar Tasaciones» está desactivado para todos salvo el Súper-Admin. Pero las reglas permiten borrar a cualquier Tasador o Responsable, y a cualquier usuario no invitado **sus propias tasaciones**. | Interfaz: `delete_appraisal`. Reglas: `appraisals allow delete` |
| C2 | 🟠 | **Permisos de Seguros y Financiación configurables pero rígidos en las reglas.** Si el Súper-Admin da «Gestionar Seguros» a otro rol (p. ej. Administración), la interfaz y el servidor lo permiten, pero las reglas solo dejan a Súper-Admin y Financiero. Cuando el servidor trabaja con el acceso de respaldo, a ese usuario le fallará. | `firestore.rules` → `polizas`, `asignaciones_poliza`, `polizas_financiacion` |
| C3 | 🟠 | **Mantenimiento puede cambiar ofertas.** El rol Mantenimiento no ve precios (`view_prices` desactivado), pero las reglas le dejan actualizar cualquier campo de tasaciones y coches, incluida la oferta y el precio de compra. | `firestore.rules` → `appraisals/vehicles allow update: getUserRole() == 'mantenimiento'` |
| C4 | 🟠 | **Catálogos y ajustes.** La pantalla de Configuración es solo del Súper-Admin, pero las reglas dejan a Tasadores y Responsables escribir en todos los catálogos y en los ajustes no sensibles. | `firestore.rules` → catálogos `allow write: if isStaff()`; `settings` |
| C5 | 🟠 | **Validaciones solo en la interfaz.** Matrícula y bastidor obligatorios, fotos obligatorias, segunda llave: el servidor y las reglas no lo comprueban. Una tasación creada fuera del formulario se guarda sin ellos. | `App.tsx` `handleNext` / guardar; las reglas no exigen `plate`/`vin` |
| C6 | 🟡 | **Permisos de tasador por defecto.** «Tasador» y «Responsable» no tienen «Eliminar Tasaciones» en la matriz, pero las reglas les tratan como personal con borrado total de tasaciones **y coches** (`vehicles allow delete: if isStaff()`). | — |
| C7 | 🟡 | **Fotos Stock IA.** La interfaz muestra la gestión de lotes según el permiso «Generar Fotos de Stock con IA», pero editar, duplicar, ordenar o borrar lotes exige Súper-Admin en el servidor. Un usuario con el permiso verá botones que le fallarán. Confirmado en el código; en pruebas no hay ningún rol con el permiso, así que no se ha visto en pantalla. El manual lo avisa. | `stockPhotosRoutes.ts` (`requireAdmin`) |
| C8 | 🟡 | **Pasar una tasación a Stock.** El servidor solo lo permite a Súper-Admin, Tasador y Responsable, pero el permiso «Editar Precios / Ofertas» es configurable por rol. Si se da a otro rol, verá «Vehículo Comprado» y le fallará. Sin comprobar en pantalla: en pruebas ningún otro rol tiene ese permiso. | `server.ts` `/api/appraisals/:id/convert-to-vehicle` |

## 3. Funciones a medias o dudosas (a confirmar en la fase 3)

| # | Qué |
|---|---|
| F1 | Estados de tasación **«Revisión»** y **«Cerrado»**: aparecen en la ficha, pero no he encontrado qué los provoca. |
| F2 | Seguros y Financiación tienen en el servidor una opción para **eliminar pólizas** que no he visto en la interfaz. |
| F3 | Los **avisos de tasaciones** de la campana se guardan en el navegador: pueden repetirse al cambiar de dispositivo o borrarse al limpiar el navegador. |
| F5 | **Avisos de Logística sin reglas en `baffer-test`**: las reglas de `notificaciones` del PR #137 no están desplegadas en la base de pruebas, así que la campana de Logística sale vacía en `localhost` («[Notificaciones] No se pueden leer: Missing or insufficient permissions.»). No es un fallo del código. Al desplegar `firestore.rules`, repetir la captura `02-primeros-pasos-08-notificaciones` con un responsable logístico. |
| F6 | **Fotos de Stock** (Configuración) no tiene captura: todos los lotes de `baffer-test` son de coches reales y la pantalla quedaba vacía al ocultarlos. Para capturarla haría falta un lote de demostración. |
| F7 | **Los permisos por rol de `baffer-test` no son los de fábrica**: en pruebas el Responsable y el empleado de Logística no ven Stock. El manual describe los permisos por defecto (y avisa de que el Súper-Admin puede cambiarlos); antes de usar el manual en producción conviene comparar la tabla del capítulo «Roles» con **Configuración → Permisos por rol** de `baffer-main`. |
| F8 | La pestaña **Fotos Stock IA** nunca se muestra al Súper-Admin (`user.role !== 'admin'`), y por defecto ningún otro rol tiene el permiso: con los valores de fábrica nadie ve esa pestaña. El Súper-Admin usa **Configuración → Fotos de Stock**. Probablemente es intencionado; el manual lo explica así. |
| F4 | Rol **`usuario`**: existe en el código con permisos propios, pero no aparece en la pantalla de permisos por rol. Los usuarios antiguos con este rol no se pueden configurar desde la interfaz. |

## 4. Textos confusos o inexactos en la interfaz

| # | Qué |
|---|---|
| T1 | El mensaje al invitado dice «debes subir obligatoriamente **las 20 fotos**», pero el formulario pide **22** huecos de foto. |
| T2 | El mensaje «La matrícula y el número de bastidor son obligatorios **para todos los usuarios**» no se aplica en Compra Externa. |
| T3 | El nombre interno «Toshiko» / «KATASHIKO» aparece en pantalla («Foto Toshiko», «KATASHIKO ID»). Para el usuario no está claro qué foto es: la etiqueta del código del modelo. |
| T4 | La etiqueta «Marca / Modelo *», «Acabado *» y «Kilómetros *» llevan asterisco de obligatorio, pero el formulario deja continuar sin ellos. |
| T5 | Mensaje mixto de idioma o tono: «Permisos insuficientes: se requiere el permiso 'Gestionar Reservas y Ventas en Stock'» frente a los mensajes de Logística, más naturales. |
