---
id: tasaciones
titulo: Tasaciones
orden: 5
roles: [admin, tasador-creador, tasador, vendedor, empleado, financiero, mantenimiento, invitado]
resumen: Valorar el coche de un cliente, para aceptarlo como parte de pago (retoma) o para comprarlo.
---

# Tasaciones

Una tasación es la valoración del coche de un cliente. Puede ser una **Retoma** (el cliente lo entrega al comprar otro coche) o una **Compra** (el grupo compra el coche).

| Estado | Qué significa | Quién actúa ahora |
|---|---|---|
| **Pendiente** (pendiente de tasar) | Creada, sin oferta todavía. | El tasador. |
| **Tasado** | Tiene una oferta final. | El vendedor habla con el cliente. |
| **Comprado** | El cliente aceptó; el coche ha pasado a Compras y Stock. | Administración y VO. |

## El listado de tasaciones {#tasaciones-listado}

Al entrar en **Tasaciones** ves las tasaciones de la más reciente a la más antigua. Cada tarjeta muestra el coche, la matrícula, el estado, la oferta, el cliente, el vendedor, el tasador, el coche en el que está interesado y las fechas.

![Listado de tasaciones de un vendedor con tres tasaciones en estados distintos](/manual/img/05-tasaciones-01-listado.webp)

- Si tu rol no tiene **Ver todas las tasaciones**, solo ves las tuyas.
- Los filtros de arriba permiten buscar por marca, modelo, bastidor, matrícula, vendedor, tasador y estado.

![Filtros del listado de tasaciones resaltados](/manual/img/05-tasaciones-12-filtros.webp)

## Crear una tasación {#tasaciones-crear}

1. Pulsa el botón rojo **+** de abajo a la derecha.

   ![Botón para crear una tasación nueva, resaltado](/manual/img/05-tasaciones-02-boton-nueva.webp)

2. **Tipo de tasación**: elige **Retoma** o **Compra**.
3. **Tipo de vehículo**: Vehículo Ocasión o Vehículo Nuevo.
4. **Fotos estandarizadas**: pulsa cada hueco para hacer o subir la foto (frontal, diagonales, laterales, trasera, ruedas, cuentakilómetros, tapicería, motor, maletero, techo, ficha técnica por delante y por detrás, permiso de circulación, luna y la etiqueta del código del modelo). Las marcadas **OBLIGATORIA** son imprescindibles en las retomas.

   ![Primer paso de la tasación: tipo de tasación y huecos de fotos estandarizadas](/manual/img/05-tasaciones-03-nueva-tipo-y-fotos.webp)

   Con **Subida inteligente (máx. 22)** puedes subir todas las fotos de golpe: la IA coloca cada una en su hueco.

   ![Botón Subida inteligente resaltado](/manual/img/05-tasaciones-05-subida-inteligente.webp)

5. **Datos que rellena la IA**: al subir la **ficha técnica**, el **permiso de circulación**, el **cuentakilómetros** o la **etiqueta del código del modelo**, la aplicación lee la foto y rellena matrícula, bastidor, marca y modelo, fecha de matriculación, kilómetros y código del modelo. Revísalos siempre.
6. **Datos del vehículo**: completa lo que falte. Son obligatorios **Marca / Modelo**, **Acabado** y **Kilómetros**, además de la matrícula y el bastidor.

   ![Datos del vehículo: matrícula, marca y modelo, acabado, kilómetros, combustible, bastidor](/manual/img/05-tasaciones-06-datos-vehiculo.webp)

7. **Datos del cliente**: nombre, teléfono, email y DNI (opcional). En las retomas, también el coche en el que está interesado (**Interesado en**) y la **Fecha previsión entrega VN**.
8. Marca **Tiene IVA**, **Coche Probado** y **Verificado** si corresponde.
9. Pulsa **Siguiente**. Mientras la IA revisa las fotos verás «Analizando fotos con IA…»: marca la lista de comprobación, señala los daños en el dibujo y escribe observaciones por foto.
10. En el paso **Estado**, revisa lo que ha marcado la IA: lista mecánica y de carrocería, desgaste de neumáticos y daños en el dibujo del coche. Corrige lo que no sea cierto.
11. Pulsa **Finalizar Tasación**. Queda **Pendiente** y los tasadores reciben el aviso en la campana y por correo.

En el móvil se hace igual; es la forma más cómoda de hacer las fotos alrededor del coche:

![Nueva tasación en el móvil](/manual/img/05-tasaciones-04-nueva-movil.webp)

> **Importante** · No puedes pasar al paso **Estado** sin la matrícula y el bastidor: aparece «Campos Obligatorios Faltantes» con la lista de lo que falta. En las retomas, si no eres Súper-Admin, también son obligatorias las fotos mínimas y decir si tiene **segunda llave**. En una **Compra Externa** la matrícula y el bastidor no son obligatorios.

![Aviso de campos obligatorios al pulsar Siguiente sin rellenar los datos](/manual/img/05-tasaciones-07-error-obligatorios.webp)

> **Importante** · Si la matrícula o el bastidor ya se tasaron antes, aparece «Vehículo ya tasado previamente» con la oferta y la fecha anteriores. Úsalo como referencia y decide si sigues.

> **Ejemplo** · Laura Comercial atiende a Javier Ejemplo Gómez, que quiere un C-HR nuevo y entregar su Auris de 2017. Crea una **Retoma**, hace las fotos con el móvil y, al fotografiar la ficha técnica y el cuentakilómetros, la aplicación rellena la matrícula 0021DMN, «TOYOTA AURIS» y 98.400 km. Escribe el teléfono del cliente y «Interesado en: TOYOTA C-HR». En **Estado** la IA ha marcado un arañazo en la puerta trasera izquierda; Laura lo confirma y finaliza. El tasador recibe el aviso.

## La ficha de la tasación {#tasaciones-ficha}

Pulsa una tarjeta para abrir su ficha: datos del cliente, detalles del vehículo, dotación, fotos, estado y daños, y la valoración.

![Ficha de una tasación tasada con los datos del cliente y del vehículo](/manual/img/05-tasaciones-08-ficha.webp)

Las fotos están en tres grupos: **Fotos tasación**, **Fotos exposición** y **Fotos de daños**.

![Fotos de la tasación dentro de la ficha](/manual/img/05-tasaciones-09-fotos.webp)

Botones de la parte de arriba de la ficha:

| Botón | Para qué sirve | Quién lo tiene |
|---|---|---|
| Papelera | Eliminar la tasación (pide confirmación y no se puede deshacer). | Según permisos |
| Documento | Exportar a PDF el informe de tasación. | Con permiso de imprimir |
| Lápiz | Editar la tasación. | Según permisos |
| **Histórico** | Ver todos los cambios: quién, cuándo, valor anterior y nuevo. | Todos los que ven la ficha |

![Histórico de cambios de una tasación](/manual/img/05-tasaciones-11-historico.webp)

## Valorar una tasación {#tasaciones-valorar}
<!-- roles: tasador, tasador-creador, admin -->

1. Abre la tasación desde la campana o el listado.
2. Baja a **Valoración y Oferta**. Pulsa **Recomendar Precio con IA (Internet)**: la IA busca coches parecidos en portales y muestra el precio mínimo, medio y máximo de mercado, una oferta recomendada y los anuncios que ha usado.
3. Revisa las fotos, el estado y los daños. Escribe el **Reacondicionamiento (€)** y **Otros gastos (€)** previstos.
4. Escribe la **Oferta Inicial (€)** (la primera que se le da al cliente) y la **Oferta Final (€)**. Si la final es distinta de la inicial, elige en **Responsable** quién autorizó el cambio: es obligatorio («Responsable obligatorio»).
5. Pulsa **Actualizar Valoración**. Con oferta final, la tasación pasa a **Tasado**.

   ![Oferta Inicial, Oferta Final y Responsable](/manual/img/05-tasaciones-16-ofertas.webp)

6. Si quieres, responde a «¿Es correcta la valoración?». Si dices que no y explicas por qué, ayudas a afinar las próximas recomendaciones.

![Sección Valoración y Oferta con el botón de recomendación por IA resaltado](/manual/img/05-tasaciones-10-valoracion.webp)

> **Importante** · El precio que propone la IA es una **referencia**: la oferta la decide el tasador. Solo ven los precios quienes tienen **Ver precios / ofertas**, y solo los cambian Tasadores, Responsables y Súper-Admin.

> **Importante** · Al guardar, la aplicación revisa las **alertas de tasación** que haya configurado un Súper-Admin. Las que vienen de serie avisan por email a Tasadores y Responsables cuando el coche tiene **más de 150.000 km** o cuando la oferta se aleja **más de 750 €** (por encima o por debajo) del precio que propuso la IA, para revisar la valoración en equipo. Una alerta no se repite mientras no cambien los datos que la dispararon (los km o la oferta).

> **Consejo** · **Consultar CARFAX** muestra el historial del coche (kilómetros, siniestros). Pide confirmación antes de lanzar la consulta, porque cada consulta tiene coste.

## Comprar el coche {#tasaciones-comprar}
<!-- roles: tasador, tasador-creador, admin -->

1. Cuando el cliente acepta la oferta, abre la tasación y pulsa el lápiz (**Editar Tasación**).
2. En **Valoración y Oferta**, activa **Vehículo Comprado** e indica la fecha de compra.
3. Guarda. La tasación pasa a **Comprado** y el coche aparece en **Compras** y **Stock** con todos sus datos y fotos.

![Tasación comprada en el listado del vendedor](/manual/img/05-tasaciones-15-comprado.webp)

> **Importante** · Solo Súper-Admin, Tasador y Responsable pueden pasar una tasación a Stock. Si la matrícula ya existe en Stock, aparece «Matrícula ya existente» y hay que revisar el duplicado antes de seguir.

## Invitar a un cliente a tasar su coche {#tasaciones-invitar}
<!-- roles: vendedor, admin -->

1. En **Tasaciones**, pulsa **Invitar Usuarios**.
2. Escribe el correo del cliente, hasta cuándo vale el acceso y, si quieres, el concesionario.
3. Envía. El cliente recibe un correo para entrar.

![Ventana para invitar a un cliente](/manual/img/05-tasaciones-13-invitar-cliente.webp)

El cliente entra, crea una tasación de tipo Retoma, hace **todas** las fotos y rellena los datos de su coche. Solo ve sus propias tasaciones:

![Lo que ve el cliente invitado: solo su tasación](/manual/img/05-tasaciones-14-cliente-invitado.webp)

> **Importante** · El cliente invitado debe subir **todas** las fotos estandarizadas: si falta alguna, ve «Fotos Obligatorias Faltantes». No ve precios ni ofertas. Su acceso caduca en la fecha indicada.
