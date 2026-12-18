// Matrícula única en Stock: dos fichas de Stock (compras, Ayvens y tasaciones compradas,
// incluidas las vendidas) no pueden compartir matrícula. Las tasaciones sin comprar sí pueden
// repetirla, porque un mismo coche se tasa varias veces. Reglas puras, sin Firestore, para
// usarlas igual en todas las pantallas y en las pruebas.
import { isRentingRecord } from './vehicleTabs';
import { normalizarMatricula } from './insurance';

export { normalizarMatricula };

export interface FichaCoche {
  id: string;
  plate?: string;
  vin?: string;
  brand_model?: string;
  car_type?: string;
  bought?: boolean;
  status?: string;
  estado_venta?: string;
  source?: string;
  [campo: string]: any;
}

// Ficha que cuenta como coche de Stock para la unicidad (también vendidos)
export const esFichaDeStock = (a: Partial<FichaCoche>): boolean => {
  if (isRentingRecord(a)) return false;
  if (a.entity_type === 'vehiculo' || a._collection === 'vehicles') return true;
  if (a.entity_type === 'tasacion' || a._collection === 'appraisals') return false;
  return ['COMPRA', 'ALD', 'DEMO', 'COMPRA_EXTERNA'].includes(a.car_type || '') ||
    a.bought === true || a.status === 'comprado' || a.status === 'vendido';
};

const SIN_MATRICULA = new Set(['SM', 'NA', 'SINMATRICULA', 'SINMATRICULAR', 'PENDIENTE']);

// Solo se comprueban matrículas reales (no "S/M", "N/A"... ni textos demasiado cortos)
export const matriculaComprobable = (m: any): boolean => {
  const n = normalizarMatricula(m).replace(/\//g, '');
  return n.length >= 4 && !SIN_MATRICULA.has(n);
};

// Formas en que puede estar guardada la misma matrícula, para buscarla en Firestore
export const variantesMatricula = (m: any): string[] => {
  const n = normalizarMatricula(m);
  if (!n) return [];
  const conEspacio = n.replace(/^(\d{4})([A-Z]{3})$/, '$1 $2');
  const conGuion = n.replace(/^(\d{4})([A-Z]{3})$/, '$1-$2');
  return Array.from(new Set([String(m).trim().toUpperCase(), n, conEspacio, conGuion])).filter(Boolean);
};

// Otra ficha de Stock con la misma matrícula (o null). excluirId: la ficha que se está guardando.
export function fichaStockConMismaMatricula(fichas: FichaCoche[], matricula: any, excluirId?: string | null): FichaCoche | null {
  if (!matriculaComprobable(matricula)) return null;
  const n = normalizarMatricula(matricula);
  return fichas.find(f => f.id !== excluirId && esFichaDeStock(f) && normalizarMatricula(f.plate) === n) || null;
}

const estadoFicha = (f: FichaCoche): string => {
  if (f.status === 'vendido' || (f.estado_venta || '').toLowerCase() === 'vendido') return 'vendido';
  if (f.car_type === 'ALD') return 'en Stock (Ayvens)';
  return 'en Stock';
};

// Mensaje para el usuario con los datos del coche que ya tiene esa matrícula
export function mensajeMatriculaDuplicada(existente: FichaCoche): string {
  const bastidor = (existente.vin || '').trim() || 'sin bastidor';
  const modelo = (existente.brand_model || '').trim() || 'sin modelo';
  return `Ya existe un coche con la matrícula ${existente.plate} (bastidor ${bastidor}, ${modelo}, ${estadoFicha(existente)}). ` +
    'No se puede repetir la matrícula en Stock: revisa si es el mismo coche o si la matrícula está mal escrita.';
}
