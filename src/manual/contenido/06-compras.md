---
id: compras
titulo: Compras
orden: 6
roles: [admin, tasador-creador, tasador, empleado, financiero, mantenimiento]
resumen: El registro de todos los coches propios, en venta o vendidos, con sus costes y márgenes.
---

# Compras

## El listado de compras {#compras-listado}

**Compras** reúne todos los coches propios del grupo: los que están en venta y los ya vendidos.

- Los que vienen de una tasación **comprada**.
- Los coches **DEMO** y las **compras externas** (comprados sin tasación, por ejemplo en una subasta).
- No aparecen los coches de Ayvens ni las ofertas de renting.

Arriba están el total y los filtros: matrícula, marca, modelo, sociedad, concesionario, estado del coche, estado en portales y estado de la venta.

![Listado de Compras con coches de demostración en distintos estados](/manual/img/06-compras-01-listado.webp)

Para encontrar un coche concreto, escribe su matrícula en **Buscar por matrícula**:

![Búsqueda por matrícula en Compras](/manual/img/06-compras-02-buscar.webp)

> **Consejo** · Un coche sin fotos de exposición aparece tapado con la imagen «coche en preparación» hasta que se le suben fotos.

## Dar de alta una compra directa {#compras-nueva}
<!-- roles: tasador-creador, tasador, empleado, admin -->

1. En **Compras**, pulsa el botón **+** (**Nueva Compra / Entrada**).
2. Elige el tipo: **Compra**, **DEMO** o **Compra Externa** (según tus permisos).
3. Sube las fotos (opcionales) y rellena los datos del coche como en una tasación: la IA también lee la ficha técnica y el permiso de circulación.
4. Pulsa **Guardar Vehículo**. El coche entra en Compras y en Stock.

> **Importante** · Solo el Responsable y el Súper-Admin pueden crear coches **DEMO**. La **Compra Externa** la pueden crear Responsable, Tasador, Vendedor y Administración.

## Datos de compra {#compras-datos}

Abre un coche para ver su ficha. La sección **Datos de compra** recoge:

![Ficha de un coche comprado](/manual/img/06-compras-03-ficha.webp)

| Grupo | Campos |
|---|---|
| Compra | Sociedad compradora, origen, tipo de compra (**Efectiva** o **Virtual**), fecha de registro, fecha de entrada contable, fecha de factura y fecha de pago. |
| Ubicación y estado | Estado del coche, destino, concesionario, ubicación, asignado a y movimiento de destino. |
| Costes | Precio de compra sin IVA, reacondicionamiento, vales, impuesto de matriculación, tipo de IVA (**IVA** o **REBU**). La aplicación calcula **IVA (€)**, **Precio coste final** y **Margen**. |
| Datos estimativos | Peritación, cuotas, franquicias y valor de tasación. |
| Datos de venta | PVP contado, descuento por financiación, PVP financiado (calculado), tipo de IVA y estado de la venta. |

![Sección Datos de compra de la ficha](/manual/img/06-compras-04-datos-compra.webp)

> **Ejemplo** · Un coche comprado por 12.000 € sin IVA, con 800 € de reacondicionamiento y tipo de IVA «IVA»: IVA (€) = 21 % de 12.800 € = 2.688 €; precio coste final = 15.488 €. Con un PVP contado de 17.900 €, el margen es 2.412 €. Con «REBU» no se suma IVA y el coste final sería 12.800 €.

> **Importante** · Los costes, el IVA, el precio de coste y el margen solo los ve quien tiene la casilla **Ver datos financieros** (o es Súper-Admin). Sin ella, esos campos no llegan a tu pantalla. La ubicación, el destino, las fechas y la sociedad solo los editan Responsable, Administración, Mantenimiento y Súper-Admin.
