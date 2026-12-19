---
id: configuracion
titulo: Configuración
orden: 13
roles: [admin]
resumen: Usuarios, permisos, catálogos y ajustes generales. Solo Súper-Admin.
---

# Configuración

Solo el **Súper-Admin** ve la pestaña **Configuración**. A la izquierda están las secciones.

## Usuarios y permisos {#configuracion-usuarios}

- **Gestión de Accesos**: el botón **Crear Nuevo Usuario** abre una ventana para dar de alta a una persona con su nombre de usuario, contraseña (mínimo 6 caracteres), email, teléfono, rol y delegación.
- **Usuarios registrados**: buscar un usuario, cambiar su rol, marcar sus casillas (**Ver datos financieros**, **Resp. logística**) o eliminarlo (pide confirmación).
- **Usuarios invitados**: los clientes invitados y hasta cuándo tienen acceso.
- **Permisos por rol**: elige el rol y activa o desactiva cada permiso. Cada permiso explica qué permite. Los cambios se aplican al momento a todos los usuarios con ese rol.

![Configuración: usuarios registrados](/manual/img/13-configuracion-01-usuarios.webp)

> **Ejemplo** · Para que los vendedores puedan registrar ventas: **Permisos por rol → Vendedor →** activa **Gestionar Reservas y Ventas en Stock**. Si solo debe tenerlo una persona, cámbiale el rol en lugar de dárselo a todos.

> **Importante** · Al eliminar un usuario, pierde el acceso a la aplicación. Revisa bien a quién eliges.

## Roles personalizados {#configuracion-roles-personalizados}

Si ningún rol encaja con un puesto (por ejemplo, «Jefe de Ventas VO»), crea uno propio en **Permisos por rol → Crear rol personalizado**:

1. Escribe el **Nombre del rol** y, si quieres, una descripción con sus responsabilidades.
2. Elige el **Perfil base**: el rol del que parte (cualquiera menos Súper-Admin e Invitado). Copia sus permisos y, además, decide las reglas de seguridad que se le aplican (por ejemplo, si puede ver todas las tasaciones).
3. Guarda y ajusta sus permisos como los de cualquier otro rol.

Desde ese momento el rol aparece al crear o editar usuarios y como destinatario de las alertas.

![Ventana Crear Rol Personalizado](/manual/img/13-configuracion-05-crear-rol.webp)

> **Importante** · Las reglas de seguridad de los datos siguen siendo las del **perfil base**, aunque actives más permisos: elige el perfil más parecido al puesto. Un rol personalizado solo se puede eliminar cuando ningún usuario lo tiene («Rol en uso»).

## Alertas de tasación {#configuracion-alertas}

En **Alertas** se configuran los avisos por email que salta la aplicación al crear o valorar una tasación. Vienen dos de serie: **Vehículo con más de 150.000 km** y **Desviación de ±750 € frente a la IA**, que avisan a Tasadores y Responsables.

Para crear una, pulsa **Nueva Alerta** e indica:

- **Nombre de la alerta** y una **Descripción breve**.
- **Tipo de control**: **Kilometraje del vehículo (km)**, **Desviación oferta tasador vs IA (€)**, **Importe de oferta final (€)** o **Antigüedad del vehículo (años)**.
- **Condición** (mayor que, menor que…) y el valor; en la desviación, el **Sentido de desviación** (por encima, por debajo o ambos).
- **Roles destinatarios del email** (también los personalizados) y, si hace falta, otros correos.
- Un mensaje con las instrucciones para el equipo cuando salte.

![Configuración: alertas de tasación](/manual/img/13-configuracion-04-alertas.webp)

Cada alerta tiene un interruptor para **activarla o pausarla** y botones para **enviar un correo de prueba**, editarla o eliminarla. Si se borraron las de serie, **Restaurar por defecto** las recupera.

> **Ejemplo** · Dirección quiere enterarse de las ofertas altas: crea la alerta «Oferta de más de 30.000 €», tipo **Importe de oferta final (€)**, **Mayor que (>)** 30000, destinatarios **Responsable** y **Súper-Admin**.

## Catálogos {#configuracion-catalogos}

Las listas de todos los desplegables: sociedades, tipos de venta, entidades financieras, orígenes, estados del coche, **ubicaciones**, concesionarios, estados de la venta, tipos de IVA, tipos de VO, compañías de seguros… Si falta una opción en un desplegable, se añade aquí.

![Configuración: catálogos](/manual/img/13-configuracion-03-catalogos.webp)

## Ajustes globales y otras secciones {#configuracion-ajustes}

![Configuración: ajustes globales](/manual/img/13-configuracion-02-ajustes-globales.webp)

| Sección | Para qué sirve |
|---|---|
| **Ajustes Globales** | Activar módulos (maquetación con IA, generador de fotos de stock), fotos obligatorias de las tasaciones y garantía calculada. |
| **Alertas** | Avisos por email al tasar (ver [Alertas de tasación](#configuracion-alertas)). |
| **Fotos de Stock** | Lotes de fotos de estudio (ver *Fotos Stock IA*). |
| **Prompts** | Textos que usa la IA y plantillas de argumentos y correos. |
| **Integraciones** | Sincronización de stock y renting, y conexión con el CRM. |
| **Histórico de Leads** | Envíos al CRM. |
| **Importar Datos** | Cargas masivas desde CSV o Excel. |
| **Logs & Alertas** | Errores de la aplicación para revisar incidencias. |
