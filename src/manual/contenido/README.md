# Contenido del manual de usuario

Cada fichero `NN-nombre.md` es un capítulo. De estos mismos ficheros salen la **Ayuda dentro de la aplicación** y el **PDF**. Las instrucciones completas para mantenerlo están en `docs/manual/COMO-ACTUALIZAR.md`.

## Cabecera de cada capítulo (frontmatter)

```yaml
---
id: logistica                 # identificador estable del capítulo (no cambiarlo)
titulo: Logística             # título que se ve
orden: 8                      # posición en el índice
roles: [todos]                # roles a los que interesa: todos, o una lista de códigos
resumen: Pedir y seguir los traslados de coches entre ubicaciones.
---
```

Códigos de rol: `admin` (Súper-Admin), `tasador-creador` (Responsable), `tasador`, `vendedor`, `empleado` (Administración), `financiero`, `mantenimiento`, `invitado` (Cliente), y `responsable-logistico` (casilla «Resp. logística»).

## Tareas

Cada tarea es un apartado `##` con un **identificador estable** entre llaves. Los botones «?» de la aplicación apuntan a estos identificadores (ver `src/manual/pantallas.ts`), así que **no se cambian** aunque cambie el título:

```markdown
## Crear una orden de transporte {#logistica-nueva-orden}
```

Un apartado puede limitarse a unos roles con un comentario justo debajo del título:

```markdown
<!-- roles: responsable-logistico, admin -->
```

## Imágenes

`![Texto alternativo que describe la imagen](/manual/img/08-logistica-02-nueva-orden.webp)`

Las imágenes están en `public/manual/img/` y se generan con `scripts/manual/capturas.ts`.

## Recuadros

```markdown
> **Ejemplo** · Texto del ejemplo.
> **Consejo** · Texto del consejo.
> **Importante** · Restricción o aviso.
```

## Marcas pendientes

`[PENDIENTE: …]` señala un dato que falta (por ejemplo, el contacto de soporte). Una prueba automática las lista.
