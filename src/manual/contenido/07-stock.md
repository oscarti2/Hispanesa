---
id: stock
titulo: Stock
orden: 7
roles: [admin, tasador-creador, tasador, vendedor, empleado, financiero, mantenimiento]
resumen: Los coches a la venta y todo lo necesario para recibirlos, prepararlos, publicarlos, reservarlos y venderlos.
---

# Stock

## El listado de Stock {#stock-listado}

**Stock** muestra los coches disponibles (no vendidos) con su foto de portada, matrícula, color, kilómetros, combustible, PVP contado, estado de la venta, concesionario, tipo de IVA y estado del coche.

![Listado de Stock con coches de demostración](/manual/img/07-stock-01-listado.webp)

- **Incluir Ayvens**: añade los coches que el grupo vende por cuenta de Ayvens. Por defecto no se incluyen.

  ![Desplegable Incluir Ayvens resaltado](/manual/img/07-stock-02-incluir-ayvens.webp)

- **Más filtros (Gestión)** abre filtros adicionales (sociedad, origen, tipo de IVA, fechas…).

  ![Filtros adicionales de Stock](/manual/img/07-stock-03-mas-filtros.webp)

- Hay filtros de precio, kilómetros y año de matriculación.

En el móvil, las tarjetas se ponen una debajo de otra:

![Listado de Stock en el móvil](/manual/img/07-stock-13-movil.webp)

> **Importante** · Si la misma matrícula está en dos fichas, el listado muestra las dos. Avisa a un Súper-Admin para corregir el duplicado: mientras tanto, por ejemplo, no se puede pedir un traslado de ese coche.

![Dos fichas con la misma matrícula en Stock](/manual/img/07-stock-12-matricula-repetida.webp)

## La ficha del coche {#stock-ficha}

Pulsa un coche para abrir su ficha: datos principales, detalles del vehículo, datos de compra, recepción, datos de venta, especificaciones, publicación y fotos.

![Ficha de un coche de Stock](/manual/img/07-stock-04-ficha.webp)

- **Percha**: descarga el cartel con el precio y los datos principales para colgarlo en el coche.
- Lápiz: editar. **Histórico**: todos los cambios.

## Recibir un coche {#stock-recepcion}

Cuando un coche llega a la campa o al concesionario, se registra su **recepción**:

1. Abre la ficha y pulsa el lápiz.
2. En **Recepción del Coche** pulsa **Continuar recepción** (o empezarla si es la primera vez).

   ![Recepción a medias en la ficha del coche](/manual/img/07-stock-05-recepcion-en-curso.webp)

3. Rellena **Kilómetros** con su foto, **Llaves** (cuántos juegos) con su foto, **Libros de documentación** (sí / no) con su foto y la **Ubicación** al recibirlo.

   ![Formulario de recepción del coche](/manual/img/07-stock-06-recepcion-formulario.webp)

4. Si te falta algo, guarda y sigue después: la ficha muestra «En curso» con quién la dejó guardada y cuándo.
5. Al completarla, los kilómetros y la ubicación pasan a la ficha del coche.

> **Importante** · Para completar la recepción hacen falta todos los datos y las fotos; si falta algo aparece «Falta: …» con la lista. Una recepción **completada** ya no se puede cambiar: solo un Súper-Admin la puede corregir con **Corregir recepción** («Esta recepción ya está completada. Solo un administrador puede corregirla.»). Los clientes invitados no pueden registrar recepciones.

![Botón Corregir recepción en una recepción completada](/manual/img/07-stock-07-recepcion-completada.webp)

## Preparar el coche para la venta {#stock-preparar}

En modo edición:

- **Datos de venta**: PVP contado y descuento por financiación; el PVP financiado se calcula solo.

  ![Datos de venta en la ficha del coche](/manual/img/07-stock-08-datos-venta.webp)

- **Fotos exposición**: las fotos reales para publicar. Marca la portada (**Marcar como Portada**).
- **Seleccionar fotos de stock**: usar un lote de fotos de estudio del mismo modelo y color (ver *Fotos Stock IA*).

  ![Fotos de exposición y botón Seleccionar fotos de stock](/manual/img/07-stock-10-fotos-exposicion.webp)

- **Publicación y portales**: estado en portales (**Visible** / **No visible**) y **argumento comercial** con plantilla Toyota, Lexus u Otros.

  ![Publicación y portales](/manual/img/07-stock-09-publicacion.webp)

- **Garantía**: se calcula sola según la marca y la fecha de matriculación.

> **Importante** · Un coche **sin fotos de exposición** no se puede poner **Visible** en portales («Sube fotos de exposición para poder ponerlo Visible.») y en el listado aparece tapado como «coche en preparación».

## Reservar un coche {#stock-reservar}
<!-- roles: tasador-creador, tasador, mantenimiento, admin -->

1. Abre la ficha y pulsa el lápiz.
2. Marca **Reserva de Coche**. Se rellenan la fecha de reserva y el vendedor de la reserva.
3. Sube el comprobante de pago de la reserva.
4. Guarda. El **estado de la venta** pasa a **Reservado**. Si quitas la reserva, vuelve a **En venta**.

![Coche reservado en el listado de Stock](/manual/img/07-stock-11-reservado.webp)

> **Importante** · El estado «Reservado» y la casilla «Reserva de Coche» van siempre juntos: si no coinciden, la aplicación no guarda y lo explica («El Estado de la Venta es «Reservado» pero la casilla «Reserva de Coche» no está marcada.»). Solo los roles con **Gestionar reservas y ventas** pueden hacerlo.

## Registrar la venta {#stock-vender}
<!-- roles: tasador-creador, tasador, mantenimiento, admin -->

1. En la ficha, abre **Registro de Venta** y marca el coche como vendido.
2. Rellena sociedad que vende, vendedor, tipo de venta, comprador y precio de venta (se propone el PVP contado).
3. Si hay financiación: entidad, importe financiado, tarifa, meses y seguros.
4. Fechas de venta y de factura, y productos adicionales vendidos.
5. Guarda. El coche sale de Stock y queda como **Vendido** en Compras.

> **Ejemplo** · Llega a la campa el Corolla Touring 0001DMN. Mario Taller hace la recepción: 38.450 km, 2 llaves, libros sí, ubicación Salamanca. Marketing selecciona las fotos de exposición y lo pone **Visible**. Un cliente lo reserva y, a la semana, se registra la venta: desaparece de Stock y en Compras se ve vendido con su margen.
