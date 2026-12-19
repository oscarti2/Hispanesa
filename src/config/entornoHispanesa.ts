// Candado del entorno Hispanesa (entorno B).
// Este código es una copia independiente de la aplicación de producción de Grupo Bafer
// y NUNCA debe leer ni escribir en sus recursos. Si detecta alguno, se detiene.

export const PROYECTO_HISPANESA = 'hispanesa';
export const BASE_DATOS_HISPANESA = 'hispanesabd';
export const BUCKET_HISPANESA = 'hispanesa.firebasestorage.app';

// Recursos de producción (Grupo Bafer) que este entorno tiene prohibido usar.
const PROYECTOS_PRODUCCION = ['ai-studio-applet-webapp-cdd3a'];
const MARCAS_PRODUCCION = ['cdd3a', '837947889924'];

export interface RecursosEntorno {
  proyecto?: string;
  baseDatos?: string;
  bucket?: string;
  proyectoVertex?: string;
}

/** Devuelve por qué el entorno está prohibido, o null si es seguro. */
export function motivoEntornoProhibido(r: RecursosEntorno): string | null {
  const proyecto = (r.proyecto || '').trim();
  const baseDatos = (r.baseDatos || '').trim();
  const bucket = (r.bucket || '').trim().replace(/^gs:\/\//, '');
  const proyectoVertex = (r.proyectoVertex || '').trim();

  if (proyecto !== PROYECTO_HISPANESA) {
    return `el proyecto de Firebase es «${proyecto || '(vacío)'}» y solo se permite «${PROYECTO_HISPANESA}»`;
  }
  if (/^baffer-/i.test(baseDatos)) {
    return `la base de datos «${baseDatos}» es de producción`;
  }
  if (bucket && (!bucket.startsWith(PROYECTO_HISPANESA) || MARCAS_PRODUCCION.some((m) => bucket.includes(m)))) {
    return `el bucket «${bucket}» no es de Hispanesa`;
  }
  if (proyectoVertex && (PROYECTOS_PRODUCCION.includes(proyectoVertex) || MARCAS_PRODUCCION.some((m) => proyectoVertex.includes(m)))) {
    return `VERTEX_PROJECT_ID apunta al proyecto de producción «${proyectoVertex}»`;
  }
  return null;
}

/** Lanza un error (y detiene el arranque) si algún recurso no es de Hispanesa. */
export function comprobarEntornoHispanesa(r: RecursosEntorno): void {
  const motivo = motivoEntornoProhibido(r);
  if (motivo) {
    throw new Error(`[CANDADO HISPANESA] Arranque bloqueado: ${motivo}. Este entorno no puede tocar producción.`);
  }
}
