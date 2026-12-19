---
id: errores
titulo: Restricciones y mensajes de error
orden: 15
roles: [todos]
resumen: Qué significa cada mensaje de error y qué hacer.
---

# Restricciones y mensajes de error

## Acceso {#errores-acceso}

| Mensaje | Qué pasa | Qué hacer |
|---|---|---|
| «Tu usuario no está registrado en el sistema o ha sido eliminado por un administrador.» | No tienes alta en la aplicación. | Pide el alta a un Súper-Admin. |
| «Tu invitación de acceso ha expirado…» | Tu acceso de cliente ha caducado. | Contacta con tu asesor para renovarla. |
| «Por favor, introduce tu correo electrónico para recuperar la contraseña.» | Has pulsado «¿Has olvidado tu contraseña?» sin escribir el email. | Escribe el email y vuelve a pulsar. |
| «Demasiadas solicitudes de restablecimiento. Inténtalo en unos minutos.» | Has pedido muchos correos seguidos. | Espera unos minutos. |

## Tasaciones {#errores-tasaciones}

| Mensaje | Qué pasa | Qué hacer |
|---|---|---|
| «Campos Obligatorios Faltantes» | Falta la matrícula, el bastidor u otro dato obligatorio (o, en retomas, fotos mínimas o la segunda llave). | Completa lo que dice la lista. |
| «Fotos Obligatorias Faltantes» | Faltan fotos obligatorias para continuar o guardar. | Sube las fotos indicadas. |
| «Vehículo ya tasado previamente» | Esa matrícula o bastidor ya tiene una tasación. | Consulta la anterior y decide. |
| «Matrícula ya existente» | Ya hay un coche con esa matrícula en Stock. | Revisa el duplicado con un Súper-Admin. |
| «Solo personal autorizado puede convertir una tasación en vehículo de Stock» | Tu rol no puede marcarla como comprada. | Pídeselo a un tasador o responsable. |
| «Demasiadas consultas a CARFAX. Inténtalo en unos minutos.» | Muchas consultas seguidas. | Espera unos minutos. |
| «Responsable obligatorio» | La Oferta Final es distinta de la Oferta Inicial y no se ha indicado quién lo autorizó. | Elige el **Responsable** junto a las ofertas. |

## Stock {#errores-stock}

| Mensaje | Qué pasa | Qué hacer |
|---|---|---|
| «Falta: …» | La recepción no tiene todos los datos o fotos. | Complétalos, o guarda y sigue después. |
| «Esta recepción ya está completada. Solo un administrador puede corregirla.» | La recepción ya se cerró. | Pide la corrección a un Súper-Admin. |
| «No tienes permiso para registrar recepciones.» | Tu rol no puede (cliente invitado). | — |
| «Permisos insuficientes: se requiere el permiso 'Gestionar Reservas y Ventas en Stock'» | No puedes reservar ni vender. | Pídeselo a quien tenga el permiso. |
| «El Estado de la Venta es «Reservado» pero la casilla «Reserva de Coche» no está marcada.» | El estado y la casilla no coinciden. | Marca la casilla o cambia el estado. |
| «Sube fotos de exposición para poder ponerlo Visible.» | Sin fotos no se publica. | Sube fotos de exposición. |
| «Atención: En N fotografía(s) no se ha podido sustituir la matrícula tras 3 intentos…» | Al aplicar fotos de stock pasándolas por IA (**Seleccionar fotos de stock**), alguna foto seguía con una matrícula o un portaplacas incorrecto. No se ha guardado ninguna, para no publicarlas mal. | Reintenta, pon esas fotos «Sin IA» o exclúyelas, y vuelve a aplicar. |

## Logística {#errores-logistica}

| Mensaje | Qué hacer |
|---|---|
| «La fecha límite es obligatoria.» / «…no puede ser anterior a hoy.» | Pon una fecha de hoy en adelante. |
| «Elige la ubicación destino.» / «La ubicación destino es la ubicación actual del coche.» | Elige otro destino. |
| «La matrícula X está repetida en Stock…» | Corrige el duplicado antes de pedir el traslado. |
| «El coche ya no está en Stock.» | El coche se vendió o salió de Stock. |
| «Solo un responsable logístico o un Súper-Admin puede asignar transportista y día.» / «…puede cambiar un viaje.» | Pídeselo a un responsable logístico. |
| «Indica el origen del viaje.» / «Indica el destino del viaje.» / «Indica la fecha del viaje.» / «Elige el transportista.» | Completa los datos del nuevo viaje. |
| «El origen y el destino del viaje no pueden ser el mismo.» | Corrige el trayecto. |
| «La capacidad tiene que ser un número entre 1 y 99.» | Corrige la capacidad o déjala vacía. |
| «El viaje V-… está anulado: elige otro o crea uno nuevo.» (o realizado) | Elige otro viaje o crea uno nuevo. |
| «Ya han llegado coches de este viaje: no se puede cambiar la fecha.» | Cambia solo el transportista, o pasa las órdenes pendientes a otro viaje. |
| «Es la única orden del viaje V-…: si la cambias / cancelas, el viaje se anulará.» | Confirma si quieres anular el viaje. |
| «Ese transportista está desactivado.» | Elige otro o pide que lo activen. |
| «La orden ya tiene transporte asignado: solo la puede cancelar un responsable logístico o un Súper-Admin.» | Pídeselo a un responsable. |
| «Escribe un comentario o marca lo que se entrega.» / «Indica cuántas llaves (de 1 a 20).» | Completa el comentario. |
| «La fecha de recepción no puede ser futura.» / «…no puede ser anterior al día de transporte.» | Corrige la fecha o pide que adelanten la fecha del viaje. |
| «La recepción se podrá confirmar a partir del día de transporte (dd/mm/aaaa).» | Espera a ese día, o pide a un responsable que adelante la fecha del viaje. |
| «Falta: Kilómetros, Juegos de llaves, Libros de documentación (OK / KO).» | Completa el estado del coche. |
| «No se ha podido leer: Foto …. Vuelve a subirla.» | La foto subida no es válida. Vuelve a subirla o pulsa **Quitar**. |
| «Indica el motivo de la corrección.» / «No has cambiado ningún dato de la recepción.» | Al corregir una recepción, escribe el motivo y cambia algún dato. |
| «Los kilómetros del coche se han cambiado en Stock después de la recepción…» | Corrige los kilómetros en la ficha del coche. |
| «Indica la fecha de vuelta.» / «La fecha de vuelta no puede ser anterior a la de ida.» | Completa o corrige la fecha de vuelta del viaje de ida y vuelta. |
| «La ida no puede ser después de la vuelta…» / «La vuelta no puede ser antes que la ida…» | Al cambiar la fecha de un tramo, respeta la del otro (o cambia antes la del otro tramo). |
| «Marca al menos un coche que haya llegado.» | Al recibir un viaje, marca los coches que han llegado. |
| «La orden todavía no tiene transporte asignado: no se puede confirmar la recepción.» | Espera a que se asigne. |
| «Solo se reabren órdenes recibidas.» / «El coche ya no está en DESTINO…» | No se puede reabrir: el coche se movió después. |

## Pólizas {#errores-polizas}

| Mensaje | Qué hacer |
|---|---|
| «Solo se pueden asegurar coches con Estado del coche = Uso.» | Cambia el estado del coche o elige otro. |
| «La póliza ya está asignada al coche X. Quítala antes de asignarla a otro.» | Quítala primero. |
| «Ya existe la póliza N de COMPAÑÍA.» | Revisa el número. |
| «La fecha de fin debe ser posterior a la de inicio.» | Corrige las fechas. |
| «Solo se pueden financiar coches comprados que no estén vendidos.» | Elige un coche en stock. |
