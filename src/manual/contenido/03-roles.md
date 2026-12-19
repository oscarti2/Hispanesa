---
id: roles
titulo: Roles y qué puede hacer cada uno
orden: 3
roles: [todos]
resumen: Los roles de la aplicación, las casillas individuales y la tabla de permisos.
---

# Roles y qué puede hacer cada uno

## Los roles {#roles-lista}

Cada usuario tiene **un rol**, que decide qué módulos ve y qué botones tiene.

| Rol (como aparece en pantalla) | Para quién |
|---|---|
| **Súper-Admin** | Administradores de la aplicación. Tiene todos los permisos, incluida la Configuración. |
| **Responsable** | Jefes de VO: gestionan tasaciones, compras y stock. |
| **Tasador** | Valoran los coches y fijan la oferta. |
| **Vendedor** | Comerciales: crean tasaciones de sus clientes, consultan stock y piden traslados. |
| **Administración** | Datos de compra y venta, ubicación y documentación de los coches. |
| **Financiero** | Seguros y pólizas de financiación. |
| **Mantenimiento** | Taller y campa: corrigen datos y fotos de los coches, sin ver precios. |
| **Invitado (Cliente)** | Cliente que recibe una invitación para tasar su propio coche desde casa. Su acceso caduca en la fecha indicada en la invitación. |

Además del rol, cada usuario puede tener dos **casillas individuales**, que marca un Súper-Admin:

- **Ver datos financieros**: ver costes, IVA, precio de coste y margen de los coches.
- **Resp. logística**: ser responsable logístico (asignar órdenes a viajes, cambiar viajes, reabrir órdenes, gestionar transportistas).

Un Súper-Admin también puede crear **roles personalizados** a partir de uno de estos (ver [Roles personalizados](#configuracion-roles-personalizados)).

> **Importante** · La tabla de este capítulo muestra los **permisos por defecto**. Un Súper-Admin puede cambiarlos para cada rol en **Configuración → Usuarios & Permisos → Permisos por rol**, así que en tu empresa pueden ser algo distintos. Si te falta un botón o una pestaña que necesitas, consúltalo con un Súper-Admin.

## Tabla de permisos por rol {#roles-matriz}

✔ = puede · — = no puede · *casilla* = solo si tiene marcada la casilla individual. El Súper-Admin puede hacerlo todo.

| Acción | Resp. | Tasador | Vendedor | Admón. | Financ. | Mant. | Invitado |
|---|---|---|---|---|---|---|---|
| Crear tasación | ✔ | ✔ | ✔ | ✔ | — | — | ✔ (solo retoma, con todas las fotos) |
| Ver todas las tasaciones | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — (solo las suyas) |
| Ver precios y ofertas | ✔ | ✔ | ✔ | ✔ | ✔ | — | — |
| Poner la oferta y editar precios | ✔ | ✔ | — | — | — | — | — |
| Editar todos los campos | ✔ | ✔ | — | — | — | ✔ | — |
| Pasar una tasación a Stock (comprado) | ✔ | ✔ | — | — | — | — | — |
| Consultar CARFAX | ✔ | ✔ | ✔ | ✔ | — | ✔ | — |
| Enviar al CRM | ✔ | ✔ | — | ✔ | — | — | — |
| Imprimir / PDF | ✔ | ✔ | ✔ | ✔ | — | — | — |
| Invitar clientes | — | — | ✔ | — | — | — | — |
| Ver Compras | ✔ | ✔ | — | ✔ | ✔ | ✔ | — |
| Crear coche DEMO | ✔ | — | — | — | — | — | — |
| Crear Compra Externa | ✔ | ✔ | ✔ | ✔ | — | — | — |
| Ver Stock | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — |
| Editar ubicación, destino, fechas y sociedad | ✔ | — | — | ✔ | — | ✔ | — |
| Recepción del coche | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — |
| Reservas y Registro de Venta | ✔ | ✔ | — | — | — | ✔ | — |
| Ver costes y margen | *casilla* | *casilla* | *casilla* | *casilla* | *casilla* | *casilla* | — |
| Maquetar fotos con IA | ✔ | ✔ | ✔ | ✔ | — | ✔ | — |
| Ver Renting | ✔ | ✔ | ✔ | ✔ | — | ✔ | — |
| Ver y gestionar Seguros y Financiación | — | — | — | — | ✔ | — | — |
| Ver Informes | — | ✔ | — | — | ✔ | — | — |
| Fotos Stock IA | — | — | — | — | — | — | — |
| Logística: ver, pedir traslados, comentar, confirmar recepción, recibir viajes | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | — |
| Logística: asignar a viajes, cambiar viajes, reabrir, transportistas | *casilla* | *casilla* | *casilla* | *casilla* | *casilla* | *casilla* | — |
| Configuración | — | — | — | — | — | — | — |

> **Importante** · Algunas restricciones no dependen de la configuración y se aplican siempre:
> - Una **recepción completada** solo la puede corregir un Súper-Admin.
> - Pasar una tasación a **Stock** solo lo pueden hacer Súper-Admin, Tasador y Responsable.
> - El **Invitado** nunca ve Informes, Logística, ni puede gestionar reservas y ventas.
> - Si no tienes la casilla **Ver datos financieros**, los costes y el margen no llegan a tu pantalla.
