# Manual de usuario — Fase 1: Inventario

Inventario sacado del código de la rama `feat/logistica` (commit `de11efe`, incluye el módulo Logística del PR #137, aún sin fusionar). Todo lo que sigue sale del código; lo que no he podido confirmar sin ver la app funcionando está marcado **[VERIFICAR EN FASE 3]**.

Las contradicciones y riesgos detectados están en `INFORME-INCIDENCIAS.md`. No forman parte del manual.

---

## 1. Mapa de la aplicación

La app es una sola página: no tiene direcciones (URL) por pantalla. Se navega con las pestañas de la cabecera (escritorio) o con el menú desplegable del nombre del módulo (móvil). Las ventanas se abren encima de la pantalla.

### 1.1 Acceso

| Pantalla | Cómo se llega | Contenido |
|---|---|---|
| Inicio de sesión | Al abrir la app sin sesión | Email, Contraseña, **Entrar**, **¿Has olvidado tu contraseña?**, **Entrar con Google** |
| Recuperar contraseña | **¿Has olvidado tu contraseña?** | Envía un correo con enlace. Mensaje: «Se ha enviado un correo con instrucciones para restablecer tu contraseña.» |
| Restablecer contraseña | Enlace del correo | Nueva contraseña → «Contraseña actualizada correctamente.» |

### 1.2 Cabecera (siempre visible)

- Pestañas, según permisos: **Tasaciones**, **Compras**, **Stock**, **Logística**, **Renting**, **Pólizas**, **Informes**, **Fotos Stock IA**, **Configuración**.
- Campana **Notificaciones**: avisos de tasaciones pendientes (solo tasadores) y de Logística (todos). «No tienes notificaciones pendientes» cuando no hay. **Borrar todas**.
- Usuario: nombre, rol, cerrar sesión.

### 1.3 Pantallas y ventanas

| Módulo | Pantalla o ventana | Ruta de navegación | Permiso para verlo |
|---|---|---|---|
| **Tasaciones** | Listado (totales, filtros, tarjetas/tabla) | Pestaña **Tasaciones** | Todos (rol con sesión) |
| | Nueva tasación, paso 1 **Datos** (tipo, fotos, cliente, vehículo, dotación, publicación) | **+ Nueva Tasación** | `create_appraisals` |
| | Nueva tasación, paso 2 **Estado** (lista de comprobación y daños) | **Siguiente** | ídem |
| | Aviso «Vehículo ya tasado previamente» | Automático al escribir matrícula/bastidor | — |
| | Ficha de la tasación (Datos principales, cliente, vehículo, especificaciones, dotación, estado y varios, publicación, registro fotográfico, estado y daños, **Valoración y Oferta**, registro de venta, reserva) | Pulsar una tasación | Ver: propia o `view_all_appraisals` |
| | Histórico del vehículo | Botón **Histórico** de la ficha | ídem |
| | Calibrar Tasación IA | **¿Es correcta la valoración?** → No | `view_prices` |
| | Informe CARFAX | Ficha → CarFax / Informe DGT | `view_carfax` |
| | Exportar a PDF / Percha | Iconos de la ficha | `print_pdf` |
| | Invitar usuarios | **Invitar Usuarios** | `invite_users` |
| | Confirmar eliminación | Papelera de la ficha | `delete_appraisal` |
| **Compras** | Listado (con «Más filtros (Gestión)», exportar) | Pestaña **Compras** | `view_compras` |
| | Nueva Compra / Entrada (mismo formulario que la tasación) | **+ Nueva Compra / Entrada** | `create_appraisals` + `create_demo` / `create_compra_externa` según tipo |
| | Ficha del coche: Datos de Compra, Clasificación y Estado, Datos Estimativos, Datos de Venta | Pulsar un coche | Datos financieros: Súper-Admin o casilla «Ver datos financieros» |
| **Stock** | Listado (casilla **Incluye Ayvens**, filtros, exportar) | Pestaña **Stock** | `view_ald` |
| | Ficha del coche (como Compras + Recepción, Reserva, Registro de Venta, Fotos de exposición, Fotos de stock, Publicación y Portales, garantía) | Pulsar un coche | ídem |
| | Recepción del coche | Ficha → **Recepción del coche** | Cualquier rol salvo invitado |
| | Registrar Venta | Ficha → **Registrar Venta** | `manage_stock_sales` |
| | Seleccionar Fotos de Stock | Ficha → **Seleccionar Fotos de Stock** | [VERIFICAR] |
| **Logística** | Vistas Pendientes / Realizados / Canceladas | Pestaña **Logística** | `view_logistica` (nunca invitado) |
| | Nueva orden | **+ Nueva orden** | ídem |
| | Detalle de la orden (Solicitud, Transporte, Recepción, Coche, Comentarios de entrega, Historial) | Pulsar una orden | ídem |
| | Editar / Asignar transporte / Confirmar recepción / Reabrir / Cancelar | Botones del detalle | Según tabla 2.3 |
| | Transportistas | Vista **Transportistas** | Responsable logístico |
| **Renting** | Listado de ofertas, filtros, detalle con tabla de cuotas | Pestaña **Renting** | `view_renting` |
| | Actualizar desde el correo / Cargar fichero | Botones del listado | `view_renting` |
| **Pólizas** | Pestaña **Seguros**: resumen, listado, detalle con historial | Pestaña **Pólizas** → **Seguros** | `view_seguros` |
| | Nueva póliza, Editar, Asignar a un coche, Quitar del coche, Renovar, Cancelar | Botones | `manage_seguros` |
| | Pestaña **Financiación**: listado, Nueva póliza de financiación, Editar, Cancelar, Traspasar | **Pólizas** → **Financiación** | `view_financiacion` / `manage_financiacion` |
| **Informes** | Indicadores, Configurar Informe, Gestión de Informes (guardar, cargar, compartir, eliminar) | Pestaña **Informes** | `view_reports` (nunca invitado) |
| **Fotos Stock IA** | Generador (Nuevo modelo / Cambiar color / Subir lote propio) | Pestaña **Fotos Stock IA** | Módulo activo en Ajustes + `generate_ai_stock_photos` |
| **Configuración** | Usuarios & Permisos, Ajustes Globales, Catálogos, Fotos de Stock, Prompts, Integraciones, Histórico de Leads, Importar Datos, Logs & Alertas | Pestaña **Configuración** | Solo Súper-Admin |

### 1.4 Flujos principales

1. **Tasación → compra → stock:** Nueva Tasación → Pendiente de tasar → el tasador pone Oferta Final → Tasado → «Vehículo Comprado» → el coche aparece en Compras y Stock.
2. **Compra directa:** Compras → Nueva Compra / Entrada → Stock.
3. **Preparación y venta:** Stock → Recepción → Fotos → Publicar en portales → Reserva → Registrar Venta → sale de Stock (sigue en Compras como vendido).
4. **Traslado:** Logística → Nueva orden → Asignar transporte → Comentarios de entrega → Confirmar recepción → nueva ubicación en Stock.
5. **Seguro de coche en uso:** Pólizas → Nueva póliza → Asignar a un coche («Estado del coche = Uso») → Quitar / Renovar / Cancelar.

---

## 2. Roles y permisos

### 2.1 Roles

| Nombre en pantalla | Código | Para quién |
|---|---|---|
| Súper-Admin | `admin` | Administradores. Tiene todos los permisos siempre. |
| Responsable | `tasador-creador` | Jefe de VO. |
| Tasador | `tasador` | Tasadores. |
| Vendedor | `vendedor` | Comerciales. |
| Administración | `empleado` | Administración. |
| Financiero | `financiero` | Seguros y financiación. |
| Mantenimiento | `mantenimiento` | Taller/campa: corrige datos y fotos, sin precios. |
| Invitado (Cliente) | `invitado` | Cliente que tasa su coche desde casa. |
| *(sin nombre)* | `usuario` | Rol antiguo, no aparece en la pantalla de permisos (ver incidencias). |

Casillas por usuario (independientes del rol): **Ver datos financieros** y **Resp. logística**.

**Importante:** la matriz de abajo son los **valores por defecto** del código. El Súper-Admin puede cambiarlos en Configuración → Permisos por rol. El manual describirá los valores por defecto y avisará de que pueden variar. En la fase 2 leeré los valores reales configurados en `baffer-test` (no en producción).

### 2.2 Matriz rol × acción (valores por defecto)

Leyenda: ✔ sí · — no · Dónde: **UI** = la interfaz oculta o muestra · **S** = el servidor lo comprueba · **R** = las reglas de la base de datos lo comprueban.

| Acción | Resp. | Tasador | Vendedor | Admón. | Financ. | Mant. | Invitado | Dónde |
|---|---|---|---|---|---|---|---|---|
| Crear tasación | ✔ | ✔ | ✔ | ✔ | — | — | ✔ (solo Retoma, fotos obligatorias) | UI; R (solo propia, sin oferta) |
| Ver todas las tasaciones | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — (solo las suyas) | UI; S; R |
| Ver precios / ofertas | ✔ | ✔ | ✔ | ✔ | ✔ | — | — | UI |
| Poner oferta / editar precios | ✔ | ✔ | — | — | — | — | — | UI; R (bloquea a no-personal de tasación) |
| Editar todos los campos | ✔ | ✔ | — | — | — | ✔ | — | UI; R |
| Pasar tasación a Stock (comprado) | ✔ | ✔ | — | — | — | — | — | S (solo Súper-Admin, Tasador, Responsable) |
| Eliminar tasación | — | — | — | — | — | — | — | UI; R (ver incidencias) |
| Consultar CARFAX | ✔ | ✔ | ✔ | ✔ | — | ✔ | — | UI; S |
| Enviar al CRM | ✔ | ✔ | — | ✔ | — | — | — | UI; S |
| Imprimir / PDF | ✔ | ✔ | ✔ | ✔ | — | — | — | UI |
| Invitar usuarios | — | — | ✔ | — | — | — | — | UI; S |
| Ver Compras | ✔ | ✔ | — | ✔ | ✔ | ✔ | — | UI; S |
| Crear DEMO | ✔ | — | — | — | — | — | — | UI; R |
| Crear Compra Externa | ✔ | ✔ | ✔ | ✔ | — | — | — | UI; R |
| Ver Stock | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — | UI; S |
| Editar logística y destino (ubicación, fechas, sociedad) | ✔ | — | — | ✔ | — | ✔ | — | UI |
| Recepción del coche | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — | S (una vez completada, solo la corrige el Súper-Admin) |
| Reservas y Registro de Venta | ✔ | ✔ | — | — | — | ✔ | — | UI; S |
| Ver datos financieros (costes, margen) | casilla | casilla | casilla | casilla | casilla | casilla | — | S (se quitan los datos al enviarlos) |
| Maquetación de fotos con IA | ✔ | ✔ | ✔ | ✔ | — | ✔ | — | UI |
| Ver Renting | ✔ | ✔ | ✔ | ✔ | — | ✔ | — | UI; S; R |
| Ver / gestionar Seguros | — | — | — | — | ✔ / ✔ | — | — | UI; S; R (solo Financiero) |
| Ver / gestionar Financiación | — | — | — | — | ✔ / ✔ | — | — | UI; S; R (solo Financiero) |
| Ver Informes | — | ✔ | — | — | ✔ | — | — | UI |
| Generar fotos de stock con IA | — | — | — | — | — | — | — | UI; S |
| Editar/duplicar/borrar lotes de fotos de stock | — | — | — | — | — | — | — | S (solo Súper-Admin) |
| Ver Logística, pedir traslados, comentar, confirmar recepción | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — | UI; S; R |
| Asignar transporte, reabrir, transportistas | casilla | casilla | casilla | casilla | casilla | casilla | — | UI; S; R |
| Configuración (usuarios, catálogos, ajustes) | — | — | — | — | — | — | — | UI; S; R (ver incidencias: catálogos) |

El Súper-Admin puede hacerlo todo; no aparece en la tabla.

### 2.3 Logística: detalle por estado

| Acción | Quién | En qué estado |
|---|---|---|
| Editar motivo, destino y fecha límite | Solicitante; responsable o Súper-Admin | Solicitante: Solicitado. Responsable: Solicitado o Asignado. |
| Asignar / cambiar transporte | Responsable o Súper-Admin | Solicitado o Asignado |
| Cancelar (con motivo) | Solicitado: solicitante o responsable. Asignado: solo responsable | Solicitado, Asignado |
| Comentario de entrega | Cualquier usuario de Logística | Asignado |
| Confirmar recepción | Cualquier usuario de Logística | Asignado |
| Reabrir (con motivo) | Responsable o Súper-Admin | Recibido |

---

## 3. Validaciones y mensajes de error

### 3.1 Inicio de sesión
- «Por favor, introduce tu correo electrónico para recuperar la contraseña.»
- Los mensajes de usuario o contraseña incorrectos los da el sistema de acceso de Google. **[VERIFICAR EN FASE 3 el texto exacto]**

### 3.2 Tasación / Nueva compra
| Regla | Mensaje (título · texto) | Dónde se aplica |
|---|---|---|
| Matrícula y bastidor obligatorios para pasar del paso 1 (salvo Compra Externa) | «Campos Obligatorios Faltantes» · «La matrícula y el número de bastidor son obligatorios para todos los usuarios para pasar a la siguiente pantalla.» | Solo interfaz |
| Invitado en Retoma: todas las fotos | «Fotos Obligatorias Faltantes» · «Como cliente (rol Invitado), debes subir obligatoriamente las 20 fotos estandarizadas indicadas para continuar.» | Solo interfaz |
| Retoma, cualquier rol salvo Súper-Admin: fotos mínimas y segunda llave | «Campos Obligatorios Faltantes» · «Como no eres Súper Administrador, es obligatorio rellenar los siguientes campos y subir las siguientes fotos mínimas para continuar:» + lista (incluye «Especificar si tiene o no Segunda Llave») | Solo interfaz |
| Al guardar | «Fotos Obligatorias Faltantes» · «Es obligatorio subir las fotos mínimas requeridas para poder guardar:» | Solo interfaz |
| Matrícula ya en Stock | «Matrícula ya existente» · «Ya existe un coche con la matrícula X (bastidor …, modelo, en Stock / vendido / en Stock (Ayvens)). …» | Interfaz y servidor (al pasar a Stock) |
| Error al guardar | «No se pudo guardar la tasación en la base de datos. Se ha registrado el incidente.» | — |
| Fotos mínimas por defecto (configurables en Ajustes Globales → Fotos Obligatorias) | Frontal, Trasera, laterales, 4 ruedas, luna, tapicería, cuentakilómetros, permiso de circulación, ficha técnica | — |
| Fotos | Se reducen a 1200 px como máximo y calidad JPEG 70 % antes de subir. Máximo 100 fotos de tasación y 150 de exposición por coche. | Interfaz y reglas |
| Kilómetros | De 0 a 5.000.000 | Reglas |

### 3.3 Stock
- Recepción: «No tienes permiso para registrar recepciones.» · «Esta recepción ya está completada. Solo un administrador puede corregirla.» · «Falta: …»
- Reserva/venta (servidor): «Permisos insuficientes: se requiere el permiso 'Gestionar Reservas y Ventas en Stock'» · «Esta operación solo está permitida en vehículos de Stock» · «El Estado de la Venta es «Reservado» pero la casilla «Reserva de Coche» no está marcada.» (y el caso inverso).
- Pasar a Stock: «Solo personal autorizado puede convertir una tasación en vehículo de Stock».

### 3.4 Logística
Fecha límite: «La fecha límite es obligatoria.» · «La fecha límite no puede ser anterior a hoy.»
Destino: «Elige la ubicación destino.» · «La ubicación destino no está en el catálogo de ubicaciones.» · «La ubicación destino es la ubicación actual del coche.»
Coche: «El coche ya no está en Stock.» · «La matrícula X está repetida en Stock. Hay que corregir el duplicado antes de pedir el traslado.»
Transporte: «Elige el transportista.» · «Ese transportista está desactivado.» · «El día de transporte no puede ser anterior a la fecha de solicitud.» · «Solo un responsable logístico o un Súper-Admin puede asignar transportista y día.»
Cancelar: «Indica el motivo de la cancelación.» · «La orden ya tiene transporte asignado: solo la puede cancelar un responsable logístico o un Súper-Admin.»
Comentarios: «Escribe un comentario o marca lo que se entrega.» · «Indica cuántas llaves (de 1 a 20).» · «Con «Otros», explica en el comentario qué se entrega.» · «Esta orden ya no admite comentarios.» · texto máximo 1.000 caracteres.
Recepción: «Escribe el nombre de quien recibe el coche.» · «La fecha de recepción no puede ser futura.» · «La fecha de recepción no puede ser anterior al día de transporte.» · «La orden todavía no tiene transporte asignado: no se puede confirmar la recepción.»
Reabrir: «Indica el motivo de la reapertura.» · «Solo se reabren órdenes recibidas.» · «El coche ya no está en DESTINO (ahora: …)…»
Transportistas: «El nombre del transportista es obligatorio.» · «Ya existe el transportista «X».»

### 3.5 Pólizas
Seguros: «La sociedad es obligatoria.» · «La compañía es obligatoria.» · «El número de póliza es obligatorio.» · «La prima debe ser un importe igual o mayor que 0.» · «La fecha de fin debe ser posterior a la de inicio.» · «Ya existe la póliza N de COMPAÑÍA.» · «Solo se pueden asegurar coches con Estado del coche = Uso.» · «La póliza ya está asignada al coche X. Quítala antes de asignarla a otro.» · «El coche ya tiene la póliza N (COMPAÑÍA).» · «La asignación no puede empezar antes del inicio de la póliza.» · «Solo se pueden renovar pólizas activas.» · «La renovación debe empezar después del inicio de la póliza anterior.»
Financiación: «Elige el coche que se financia.» · «El nombre de póliza es obligatorio.» · «El contrato es obligatorio.» · «El importe financiado debe ser mayor que 0.» · «Solo se pueden financiar coches comprados que no estén vendidos.» · «La nueva póliza no puede empezar antes del cierre de la anterior.»

### 3.6 Límites de uso
Demasiadas peticiones en 15 minutos: «Demasiadas solicitudes de restablecimiento. Inténtalo en unos minutos.» (10) · «Demasiadas consultas a CARFAX. Inténtalo en unos minutos.» (30) · «Demasiados envíos de correo. Inténtalo en unos minutos.» (60).

---

## 4. Estados y ciclos de vida

**Tasación:** `Pendiente de tasar` → (se guarda una Oferta Final > 0) → `Tasado` → (se activa «Vehículo Comprado») → `Comprado` (se crea el coche en Compras/Stock). La ficha muestra además los estados **Revisión** y **Cerrado** [VERIFICAR EN FASE 3 qué los provoca; no he encontrado en el código un paso que los asigne].

**Coche (Compras/Stock):** en Stock mientras no esté vendido. **Estado de la venta** (catálogo): por defecto `En venta`; `Reservado` va ligado a la casilla «Reserva de Coche» (marcar una cambia la otra); `Vendido` al registrar la venta → sale de Stock y queda en Compras. **Estado del coche** (catálogo, p. ej. «Uso» para coches asegurables). **Estado en portales**: Visible / No visible. **Recepción**: borrador → completada (los km y la ubicación pasan a la ficha).

**Orden de transporte:** `Solicitado` → (asignar) → `Asignado` → (confirmar recepción) → `Recibido`; `Recibido` → (reabrir) → `Asignado`; `Solicitado`/`Asignado` → (cancelar) → `Cancelado`.

**Póliza de seguro:** Activa (sin asignar / asignada a un coche) → Renovada / Cancelada.
**Póliza de financiación:** Activa → Cancelada / Cerrada por traspaso (nueva póliza activa).
**Usuario invitado:** tiene fecha de caducidad de la cuenta.

---

## 5. Funciones automáticas y con IA

| Función | Cuándo actúa | Qué hace | Qué puede fallar / qué revisar |
|---|---|---|---|
| Lectura de documentación | Al subir la foto de **Ficha Técnica**, **Ficha Técnica por detrás** o **Permiso de Circulación Delante** | Rellena matrícula, bastidor, marca/modelo, fecha de matriculación y especificaciones | Foto borrosa o con reflejos → datos vacíos o erróneos. Revisar siempre matrícula y bastidor. |
| Lectura del código del modelo | Al subir **Foto Toshiko** (etiqueta del código del modelo) | Rellena el código KATASHIKO y datos de versión | Ídem |
| Lectura de kilómetros | Al subir **Cuenta Kilómetros** | Rellena los kilómetros | Confundir parcial y total; revisar. |
| Análisis de daños | Al pulsar **Siguiente** en el paso 1 («Analizando fotos con IA (n/total)…») | Marca la lista de comprobación, los daños del dibujo y escribe observaciones por foto | Puede marcar daños que no existen o no ver otros. Revisar el paso 2 entero. Si falla, se sigue sin rellenar. |
| Clasificación de fotos | Al subir varias fotos a la vez | Coloca cada foto en su hueco (frontal, trasera…) | Revisar que cada foto está en su sitio. |
| Tasación recomendada | Ficha → Valoración y Oferta | Busca anuncios parecidos en portales: mínimo, medio, máximo, oferta recomendada y anuncios usados | Referencia, no precio final. El tasador decide. |
| Comparativa de entrega | Ficha → Comparativa de Entrega | Compara fotos de tasación y de entrega | Revisar a mano. |
| Maquetación de fotos | Ficha → fotos de exposición | Pone las fotos sobre un fondo de exposición | Revisar el resultado. |
| Fotos de stock con IA | Fotos Stock IA | Genera lotes de estudio o cambia el color | Revisar cada foto antes de usarla. |
| Garantía | Siempre | Calcula la garantía por marca y fecha de matriculación | Configurable en Ajustes Globales. |
| Precios | Siempre | IVA (€), coste final, margen y PVP financiado | Calculados; no se escriben a mano. |
| Sincronizaciones | Diarias o manuales (Configuración → Integraciones) | Stock de Ayvens, ofertas de renting | Avisos en la pantalla si la última carga falló. |

---

## 6. Notificaciones

| Qué la provoca | Quién la recibe | Canal |
|---|---|---|
| Tasación nueva pendiente de tasar | Súper-Admin, Tasador, Responsable | Campana (y aviso emergente al entrar) + correo |
| Tasación valorada | El vendedor que la creó | Correo (lo envía el personal de tasación) |
| Orden de transporte nueva | Responsables logísticos y Súper-Admin | Campana |
| Transporte asignado o cambiado | Solicitante | Campana |
| Coche recibido | Solicitante + responsable que asignó | Campana |
| Errores de la aplicación | Súper-Admin | Configuración → Logs & Alertas (y alertas por correo configurables) |

Nadie recibe avisos de lo que hace él mismo (Logística). Los avisos de tasaciones se guardan en el propio navegador [VERIFICAR: si se cambia de dispositivo, pueden volver a aparecer].

---

## 7. Propuesta de índice del manual

0. Portada e información del documento
1. Cómo usar este manual
2. Primeros pasos
3. Roles y qué puede hacer cada uno
4. Guía rápida por rol (Comercial, Tasador, Responsable VO, Administración, Financiero, Mantenimiento/taller, Responsable logístico, Súper-Admin, Cliente invitado)
5. Tasaciones
6. Compras
7. Stock (incluye recepción, publicación, reservas y ventas)
8. Logística
9. Renting
10. Pólizas: Seguros y Financiación
11. Informes
12. Fotos de stock con IA
13. Configuración (Súper-Admin)
14. Ejemplos completos de principio a fin (los tres pedidos + «Cliente invitado tasa su coche desde casa»)
15. Restricciones y mensajes de error
16. Funciones con IA: cómo hacer buenas fotos y qué revisar
17. Preguntas frecuentes
18. Glosario
19. Soporte `[PENDIENTE: contacto de soporte]`
20. Historial de cambios

### 7.1 Capturas previstas (≈95)

| Capítulo | Capturas |
|---|---|
| Primeros pasos | login; recuperar contraseña; cabecera escritorio; menú móvil; campana abierta |
| Tasaciones (390×844 en los pasos con fotos) | listado; tipo de tasación; fotos vacías; fotos con «Analizando…»; datos rellenados por IA; aviso ya tasado; datos cliente; datos vehículo; **error matrícula/bastidor**; **error fotos obligatorias**; paso Estado con daños; ficha; Valoración y Oferta (IA); calibrar; Vehículo Comprado; histórico; invitar; CARFAX (confirmación) |
| Compras | listado; más filtros; ficha Datos de Compra; costes y margen; **ficha sin datos financieros** (usuario sin casilla) |
| Stock | listado; Incluye Ayvens; recepción (borrador y completa); **recepción ya completada (error)**; publicación y argumento; seleccionar fotos de stock; reserva; **aviso falta comprobante**; registrar venta; **matrícula ya existente** |
| Logística | pendientes con colores; filtros; nueva orden; **coche bloqueado**; detalle; editar; asignar; comentarios; confirmar recepción (otra persona y nombre libre); **error de fecha**; realizados; reabrir; canceladas; transportistas; **vista de un usuario sin casilla (sin botones)** |
| Renting | listado; detalle con tabla de cuotas; «Sin cuota para esta combinación» |
| Pólizas | resumen seguros; nueva póliza; asignar; quitar; renovar; **error coche no en Uso**; financiación listado; traspasar |
| Informes | indicadores; configurar columnas; guardar; compartir |
| Fotos Stock IA | generador; cambiar color; lote; editar lote |
| Configuración | usuarios; permisos por rol; catálogos; ajustes globales |

---

## 8. Puntos que necesito que decidas

1. **Rama base.** El manual documenta Logística, que aún no está en `main`. Propongo crear `docs/manual-usuario` desde `feat/logistica`. Si se fusiona antes el PR #137, la rebaso sobre `main`.
2. **Matriz de permisos.** ¿Documento los valores por defecto (con aviso de que el Súper-Admin puede cambiarlos) o los que tengáis configurados en producción? Para lo segundo necesito que me los pases o que me dejes leer solo esa configuración.
3. **Herramientas nuevas que harán falta** (las propondré con detalle en su fase, no instalo nada ahora): Playwright para las capturas (fase 3); una librería de Markdown para la ayuda integrada (fase 5); y la conversión de Markdown a PDF (fase 6).
4. **Rol `usuario`**: existe en el código pero no en la pantalla de permisos. ¿Lo dejo fuera del manual?
5. **Fotos Stock IA**: por defecto ningún rol salvo el Súper-Admin puede generar ni editar lotes. ¿Lo documento como función solo de Súper-Admin?
