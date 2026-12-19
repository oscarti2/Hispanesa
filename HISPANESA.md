# Hispanesa (entorno B)

Copia **independiente** de la aplicación de Tasación Inteligente VO, con su propio
GitHub, su propio proyecto de Google Cloud / Firebase y su propia facturación.
No comparte nada con la aplicación de producción de Grupo Bafer.

| Recurso | Valor |
|---|---|
| Proyecto de Google Cloud / Firebase | `hispanesa` |
| Base de datos Firestore | `hispanesabd` (europe-west1) |
| Bucket de Storage | `hispanesa.firebasestorage.app` (europe-west1) |
| Servidor (Cloud Run) | servicio `hispanesa` en europe-west1 |

## Candado anti-producción
`src/config/entornoHispanesa.ts`: el servidor se detiene al arrancar si el proyecto no es
`hispanesa`, si la base de datos es `baffer-*`, si el bucket no es de Hispanesa o si
`VERTEX_PROJECT_ID` apunta a producción.

En este repositorio no están los scripts de mantenimiento ni de despliegue de producción.

## Correo desactivado
`CORREO_DESACTIVADO` (por defecto, **desactivado**): `sendEmail` no envía nada y guarda cada
correo (para, asunto, remitente, cuerpo resumido, fecha) en la colección `correos_bloqueados`.
La recuperación de contraseña tampoco recurre al envío de Firebase.
Solo se envía correo con `CORREO_DESACTIVADO=false`.

## Usuarios
No hay correos con permisos fijos: el Súper-Admin se asigna en `users/{uid}.role = 'admin'`.

## Herramientas en local
Cargar siempre el entorno aislado antes de usar `gcloud` o `firebase`:

```powershell
. "C:\Oscar\Coches\Aplicación\tools\hispanesa-entorno.ps1"
```

Usa credenciales propias (`tools\hispanesa-config`) y deja intacta la configuración normal de `gcloud`.
