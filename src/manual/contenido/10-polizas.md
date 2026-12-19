---
id: polizas
titulo: "Pólizas: Seguros y Financiación"
orden: 10
roles: [admin, financiero]
resumen: Los seguros de los coches en uso y las pólizas bancarias con las que se financia el stock.
---

# Pólizas: Seguros y Financiación

**Pólizas** tiene dos pestañas: **Seguros** y **Financiación**. Por defecto solo las ven el rol Financiero y el Súper-Admin.

## Seguros: el resumen {#polizas-seguros}

Arriba, tarjetas con el resumen: **Activas**, **Asignadas**, **Sin asignar**, **Vencen en 30 días**, **Vencidas sin decidir** y **Prima activa**. Al pulsar una tarjeta se filtra el listado.

Debajo, el listado: sociedad, compañía, nº de póliza, coche asignado, prima, franquicia, inicio, fin y estado. Se puede ver **Por compañía** o **Por coche**, buscar y filtrar por sociedad, compañía y estado.

![Pantalla de Seguros con el resumen y el listado de pólizas](/manual/img/10-polizas-01-seguros.webp)

![Vista Por coche](/manual/img/10-polizas-04-por-coche.webp)

## Nueva póliza {#polizas-nueva}

1. Pulsa **Nueva póliza**.
2. Rellena **Sociedad**, **Compañía**, **Nº de póliza**, **Prima (€)**, **Franquicia (€)**, **Fecha inicio**, **Fecha fin** y, si quieres, **Observaciones**.
3. Pulsa **Guardar**. La póliza queda **Activa** y **sin asignar**.

![Ventana Nueva póliza](/manual/img/10-polizas-02-nueva-poliza.webp)

> **Importante** · Todos los campos con asterisco son obligatorios. La prima debe ser 0 o más, la fecha de fin posterior a la de inicio, y no puede repetirse el mismo número de póliza en la misma compañía («Ya existe la póliza N de COMPAÑÍA.»).

## Asignar, quitar, renovar y cancelar {#polizas-asignar}

Abre una póliza para ver su detalle e historial:

![Detalle de una póliza asignada a un coche](/manual/img/10-polizas-03-detalle.webp)

| Acción | Qué pide | Qué pasa |
|---|---|---|
| **Asignar a un coche** | Coche con **Estado del coche = Uso**, fecha desde y prima para ese coche. | La póliza cubre ese coche. En su ficha se ve que tiene seguro. |
| **Quitar del coche** | Fecha hasta y motivo. | La póliza queda libre para otro coche. |
| **Renovar** | Nuevo periodo. | Se crea la póliza nueva; la anterior queda **Renovada**. |
| **Cancelar** | Fecha y motivo. | Queda **Cancelada**. |

> **Importante** · «Solo se pueden asegurar coches con Estado del coche = Uso.» · «La póliza ya está asignada al coche X. Quítala antes de asignarla a otro.» · «El coche ya tiene la póliza N (COMPAÑÍA).» · «La asignación no puede empezar antes del inicio de la póliza.» · «Solo se pueden renovar pólizas activas.».

> **Ejemplo** · El Yaris Cross DEMO 0005DMN, en estado **Uso**, está cubierto por la póliza ZURICH DEMO-0001. Si el coche se vende, Fernando Financiero pulsa **Quitar del coche** con la fecha de hoy y motivo «Vendido», y después **Asignar a un coche** para el siguiente coche de cortesía.

## Financiación {#polizas-financiacion}

La pestaña **Financiación** lista las pólizas bancarias con las que se financia la compra de los coches: nombre, contrato, coche, importe financiado, inicio, fin, días y estado.

![Pestaña Financiación con una póliza activa y otra cancelada](/manual/img/10-polizas-05-financiacion.webp)

- **Nueva póliza de financiación**: coche, nombre de la póliza, contrato, factura, importe financiado, inicio, fin y observaciones.
- **Editar** o **Cancelar** (con fecha y motivo).
- **Traspasar**: cierra la póliza en una fecha y crea la nueva para el mismo coche desde ese día.

> **Importante** · «Solo se pueden financiar coches comprados que no estén vendidos.» · «El importe financiado debe ser mayor que 0.» · «La nueva póliza no puede empezar antes del cierre de la anterior.».
