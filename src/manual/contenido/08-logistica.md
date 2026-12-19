---
id: logistica
titulo: Logística
orden: 8
roles: [admin, tasador-creador, tasador, vendedor, empleado, financiero, mantenimiento]
resumen: Pedir el traslado de un coche propio a otra ubicación, organizarlo en viajes y confirmar su llegada.
---

# Logística

## Qué es una orden de transporte {#logistica-que-es}

Una **orden de transporte** es la petición de llevar un coche propio de Stock a otra ubicación. Cada orden asignada va en un **viaje**: un camión con origen, destino, fecha y transportista que puede llevar varios coches. Al confirmar su llegada, la ubicación del coche en Stock se actualiza sola.

| Estado | Qué significa |
|---|---|
| **Solicitado** | Alguien ha pedido el traslado. Falta el transporte. |
| **Asignado** | Un responsable logístico la ha metido en un viaje (transportista y día). |
| **Recibido** | Se ha confirmado la llegada. El coche ya está en el destino. |
| **Cancelado** | La orden se anuló, con un motivo. |

| Acción | Cualquier usuario de Logística | Responsable logístico |
|---|---|---|
| Ver órdenes y pedir traslados | ✔ | ✔ |
| Editar motivo, destino y fecha límite | Sus órdenes, en **Solicitado** | Órdenes en **Solicitado** o **Asignado** |
| Asignar a un viaje, cambiar de viaje y cambiar un viaje | — | ✔ |
| Cancelar | Sus órdenes en **Solicitado** | ✔ (también en **Asignado**) |
| Comentarios de entrega, confirmar recepción y recibir un viaje | ✔ (orden **Asignado**) | ✔ |
| Ver viajes y descargar la hoja de carga | ✔ | ✔ |
| Reabrir una orden recibida; transportistas | — | ✔ |

Son responsables logísticos los usuarios con la casilla **Resp. logística** y los Súper-Admin. Los clientes invitados no ven Logística.

## La pantalla de Logística {#logistica-pantalla}

- Vistas: **Pendientes** (la fecha límite más próxima primero), **Realizados**, **Canceladas**, **Viajes** y **Transportistas**.
- Filtros por matrícula, motivo, destino y transportista.
- Cada orden ocupa dos líneas: arriba, la solicitud y el coche; abajo, ubicación actual, destino, motivo, transporte y número de viaje.
- Colores: **Vencida** (rojo) si ha pasado la fecha límite y **Menos de 48 h** (ámbar) si vence pronto.

![Vista Pendientes con una orden vencida, una que vence en menos de 48 horas y una solicitada](/manual/img/08-logistica-01-pendientes.webp)

En el móvil:

![Logística en el móvil](/manual/img/08-logistica-13-movil.webp)

## Pedir un traslado {#logistica-nueva-orden}

1. Pulsa **+ Nueva orden**.
2. En **Coche**, busca por matrícula, modelo o ubicación y márcalo.
3. Elige el **Motivo**: Venta, Enseñar, Preparar o Reubicar.
4. Elige la **Ubicación destino** (no aparece la ubicación actual del coche).
5. Indica la **Fecha límite** (hoy o posterior) y pulsa **Crear orden**. Los responsables logísticos reciben un aviso.

Si eres responsable logístico, marca **Asignar ya a un viaje** para meter la orden en un viaje al crearla (ver [Asignar a un viaje](#logistica-asignar)).

![Ventana Nueva orden con la lista de coches](/manual/img/08-logistica-02-nueva-orden.webp)

> **Importante** · No se pueden elegir coches que ya tienen una orden pendiente («Ya tiene una orden pendiente»), con la matrícula repetida en Stock, de Ayvens o vendidos.

![Coches bloqueados en la lista porque ya tienen una orden pendiente](/manual/img/08-logistica-03-coche-bloqueado.webp)

> **Importante** · Mensajes al crear la orden: «La fecha límite es obligatoria.», «La fecha límite no puede ser anterior a hoy.», «Elige la ubicación destino.», «La ubicación destino es la ubicación actual del coche.», «La matrícula X está repetida en Stock. Hay que corregir el duplicado antes de pedir el traslado.».

## El detalle de una orden {#logistica-detalle}

Pulsa una orden para ver la solicitud, el transporte, la recepción, el coche, los comentarios de entrega y el historial. En **Viaje** aparece su número: púlsalo para abrir el viaje. Los botones dependen del estado y de tu rol.

![Detalle de una orden asignada con sus botones y comentarios](/manual/img/08-logistica-04-detalle.webp)

Un usuario que no es responsable logístico ve la misma orden con menos botones:

![Detalle de la orden visto por un vendedor](/manual/img/08-logistica-12-vista-sin-permiso.webp)

## Asignar a un viaje {#logistica-asignar}
<!-- roles: responsable-logistico, admin -->

1. Abre una orden **Solicitado** y pulsa **Asignar a viaje**.
2. Elige una opción:
   - **Viaje existente**: marca uno de la lista (viajes pendientes o en curso; los del mismo trayecto que la orden llevan la marca «mismo trayecto»).
   - **Nuevo viaje**: indica **Origen del viaje**, **Destino del viaje**, **Fecha del viaje**, **Transportista** (solo los activos) y, si quieres, la **Capacidad (coches)**. El número de viaje (V-AAAA-NNNN) se pone al guardar. Si el camión vuelve, marca **Ida y vuelta** (ver [Viajes de ida y vuelta](#logistica-ida-vuelta)).
3. Pulsa **Asignar**. La orden pasa a **Asignado**, con el transportista y el día del viaje, y quien la pidió recibe un aviso.

Para pasar una orden a otro viaje, usa **Cambiar de viaje**.

![Asignar una orden a un viaje nuevo](/manual/img/08-logistica-05-asignar.webp)

> **Importante** · Los avisos en ámbar no impiden asignar: «El coche está en X y el viaje sale de Y (el camión tendrá que pasar a recogerlo).», «La orden va a X y el viaje, a Y.», «El viaje es para N coches y con este llevaría M.».

> **Importante** · Si la orden es la **única** de su viaje y la cambias de viaje o la cancelas, aparece «Es la única orden del viaje V-…: si la cambias, el viaje se anulará. ¿Seguro que quieres continuar?». Confirma con **Sí, cambiar y anular el viaje** o **Sí, cancelar y anular el viaje**.

## Viajes {#logistica-viajes}

En la vista **Viajes** están los viajes **Pendientes y en curso**, **Realizados** y **Anulados**. Puedes buscar por número de viaje o por matrícula.

| Estado del viaje | Qué significa |
|---|---|
| **Pendiente** | Todavía no ha llegado su fecha. |
| **En curso** | Ya es el día del viaje, o ha llegado algún coche. |
| **Realizado** | Han llegado todos sus coches. |
| **Anulado** | Se quedó sin órdenes y se anuló, o pasó su día sin ningún coche (por ejemplo, la vuelta de un viaje de ida y vuelta que no se usó). |

![Vista Viajes](/manual/img/08-logistica-14-viajes.webp)

Pulsa un viaje para ver su trayecto, fecha, transportista y coches. Desde ahí:

- **Hoja de carga PDF** o **Excel**: la lista de coches del viaje (matrícula, marca y modelo, color, bastidor, origen y destino) para el transportista.
- **Cambiar viaje** (responsables): origen, destino, fecha, transportista o capacidad. Los cambios pasan a sus órdenes pendientes, con una entrada en su historial y aviso a quien las pidió. Si ya ha llegado algún coche, la fecha no se puede cambiar.
- **Recibir viaje**: confirmar de una vez la llegada de varios coches (ver [Confirmar la recepción](#logistica-recepcion)).

![Detalle de un viaje con sus coches](/manual/img/08-logistica-15-detalle-viaje.webp)

## Viajes de ida y vuelta {#logistica-ida-vuelta}
<!-- roles: responsable-logistico, admin -->

Cuando el camión lleva coches a un sitio y vuelve con otros, crea un viaje de **ida y vuelta**:

1. Al crear un **Nuevo viaje**, marca **Ida y vuelta** e indica la **Fecha de vuelta** (no puede ser anterior a la de ida).
2. Al guardar se crean **dos tramos** con el mismo número: **V-AAAA-NNNN-I** (ida: origen → destino) y **V-AAAA-NNNN-V** (vuelta: destino → origen), con el mismo transportista y la misma capacidad.
3. La orden que estás asignando va al tramo de su sentido: a la vuelta si va justo del destino al origen; si no, a la ida. La ventana lo indica antes de guardar.

![Nuevo viaje de ida y vuelta](/manual/img/08-logistica-18-ida-vuelta.webp)

Cada coche va **en un solo tramo**. Para meter otra orden en la vuelta, elige ese tramo en **Viaje existente**: en la lista aparecen los dos, como «Ida de ida y vuelta» y «Vuelta de ida y vuelta».

Cada tramo funciona como un viaje: tiene su estado, su **Hoja de carga** y su **Recibir viaje**, y la recepción se activa desde la fecha de su tramo. En el detalle del viaje se indica de qué tramo se trata, con un enlace para abrir el otro.

> **Importante** · Si con **Cambiar viaje** cambias el **transportista** o el **trayecto** de un tramo, el otro tramo y sus órdenes cambian también (el trayecto, al revés). Las fechas son de cada tramo, pero la ida no puede quedar después de la vuelta.

> **Ejemplo** · Transportes Demo Norte lleva el lunes un coche de Toyota_Miranda a Toyota_Burgos y el miércoles vuelve con otro. Pedro Logística crea el viaje V-2026-0010 de ida y vuelta: el primer coche va en V-2026-0010-I y, al asignar la orden del segundo, elige V-2026-0010-V. Si nadie usa la vuelta, el día siguiente a su fecha pasa a **Anulados**.

## Comentarios de entrega {#logistica-comentarios}

Con la orden **Asignado**, en **Comentarios de entrega** marca lo que viaja con el coche: **Documentación**, **Llaves** (cuántas), **Ficha técnica**, **Otros**, y un texto libre. Pulsa **Añadir comentario**.

![Sección de comentarios de entrega](/manual/img/08-logistica-06-comentarios.webp)

> **Importante** · Los comentarios no se editan ni se borran: si algo cambia, añade otro. Hay que escribir algo o marcar al menos una casilla; con **Otros**, explica qué se entrega; las llaves van de 1 a 20.

## Confirmar la recepción {#logistica-recepcion}

1. Abre la orden y pulsa **Confirmar recepción**.
2. **Quién recibe**: tú, u **Otra persona** (de la lista de usuarios, o escribe su nombre si no usa la aplicación).
3. **Fecha y hora**: por defecto, ahora.
4. **Estado del coche**: **Kilómetros**, **Juegos de llaves** y **Libros de documentación (OK / KO)** son obligatorios. Las fotos del cuentakilómetros, de las llaves y de los libros, de momento, son opcionales: si subes una que no querías, pulsa **Quitar** sobre ella.
5. Añade observaciones si las hay y confirma.

La orden pasa a **Recibido**, la ubicación y los kilómetros del coche en Stock se actualizan y se avisa a quien lo pidió y al responsable.

![Ventana Confirmar recepción](/manual/img/08-logistica-07-confirmar-recepcion.webp)

El botón **Confirmar recepción** solo se activa **a partir del día del viaje**. Antes, aparece desactivado con un aviso que explica la fecha prevista y qué hacer:

![Aviso de recepción todavía no disponible](/manual/img/08-logistica-16-aviso-recepcion.webp)

> **Importante** · Si el coche llega antes de lo previsto, un responsable logístico abre su viaje y adelanta la fecha con **Cambiar viaje**. La fecha de recepción no puede ser futura ni anterior al día de transporte.

Para un viaje con varios coches, abre el viaje y pulsa **Recibir viaje**: indica una vez quién recibe y cuándo, marca los **Coches que han llegado** y rellena el estado de cada uno. Los que no marques se quedan pendientes. Si a un coche marcado le falta algún dato, se indica cuál (por ejemplo, «0006DMN: falta Kilómetros.»).

![Recibir un viaje entero](/manual/img/08-logistica-17-recibir-viaje.webp)

> **Ejemplo** · Laura Comercial tiene un cliente interesado en el Aygo X 0006DMN, que está en Toyota_Miranda. Crea una orden: motivo **Venta**, destino **Toyota_Burgos**. Pedro Logística recibe el aviso y la asigna a un viaje nuevo de Toyota_Miranda a Toyota_Burgos, con **Transportes Demo Norte**, para hoy. Mario Taller añade el comentario: documentación, 2 llaves y ficha técnica. Al llegar, Laura confirma la recepción (kilómetros, 2 llaves, libros OK) y el Aygo aparece en Stock en Toyota_Burgos.

## Corregir una recepción {#logistica-corregir-recepcion}

Si al confirmar la recepción quedó algún dato mal (kilómetros, llaves, libros, fotos, quién recibió, fecha u observaciones):

1. Abre la orden **Recibido** y pulsa **Corregir recepción**. Pueden hacerlo quien confirmó la recepción, los responsables logísticos y los Súper-Admin.
2. La ventana se abre con los datos actuales. Cambia lo que esté mal y escribe el **Motivo de la corrección**.
3. Pulsa **Guardar corrección**.

Se aplican las mismas reglas que al recibir: kilómetros, llaves y libros obligatorios, y la fecha ni futura ni anterior al día de transporte. La orden sigue **Recibido**; si cambias los kilómetros, también se cambian en la ficha del coche. En el **Historial** queda qué cambió, quién y por qué.

![Corregir una recepción](/manual/img/08-logistica-19-corregir-recepcion.webp)

> **Importante** · Si después de la recepción alguien cambió los kilómetros del coche en Stock, la corrección no los toca: aparece «Los kilómetros del coche se han cambiado en Stock después de la recepción…» y hay que corregirlos en la ficha del coche. Si no cambias nada, aparece «No has cambiado ningún dato de la recepción.».

## Cancelar, editar y reabrir {#logistica-reabrir}

- **Editar**: motivo, destino y fecha límite. El coche y la fecha de solicitud no cambian.
- **Cancelar orden**: siempre con un motivo («Indica el motivo de la cancelación.»). Pasa a **Canceladas**. Si era la única orden de su viaje, el viaje se anula (pide confirmación).

  ![Cancelar una orden con motivo](/manual/img/08-logistica-08-cancelar.webp)

- **Reabrir** (responsables, en **Realizados**): con un motivo. La orden vuelve a **Asignado** y el coche a su ubicación anterior. No se puede si el coche se ha movido después.

![Vista Realizados](/manual/img/08-logistica-09-realizados.webp)

![Vista Canceladas](/manual/img/08-logistica-10-canceladas.webp)

## Transportistas {#logistica-transportistas}
<!-- roles: responsable-logistico, admin -->

En **Transportistas** se dan de alta, se cambia el nombre y se activan o desactivan. No se borran: los inactivos no se ofrecen al crear o cambiar un viaje, pero siguen en las órdenes y viajes antiguos.

![Vista Transportistas con uno desactivado](/manual/img/08-logistica-11-transportistas.webp)

> **Importante** · «El nombre del transportista es obligatorio.» · «Ya existe el transportista «X».»
