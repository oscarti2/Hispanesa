// Qué apartado del manual abre el botón «?» de cada pantalla.
// Los valores son los ids estables de los apartados ({#id} en src/manual/contenido/*.md).
// Una prueba (src/test/manual/Manual.test.ts) falla si alguno no existe.
export const AYUDA_PANTALLAS = {
  tasaciones: 'tasaciones-listado',
  'tasacion-nueva': 'tasaciones-crear',
  compras: 'compras-listado',
  stock: 'stock-listado',
  logistica: 'logistica-pantalla',
  'logistica-nueva-orden': 'logistica-nueva-orden',
  'logistica-orden': 'logistica-detalle',
  renting: 'renting-buscar',
  polizas: 'polizas-seguros',
  informes: 'informes-crear',
  configuracion: 'configuracion-usuarios',
  'fotos-stock-ia': 'fotos-stock-ia-lotes',
} as const;

export type PantallaAyuda = keyof typeof AYUDA_PANTALLAS;
