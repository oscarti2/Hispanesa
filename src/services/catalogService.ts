import { db } from '../lib/firebase';
import { collection, getDocs, doc, setDoc, updateDoc, deleteDoc, query, orderBy } from 'firebase/firestore';

export interface CatalogItem {
  id: string;
  name: string;
  days?: number;
  percentage?: number;
}

export const DEFAULT_TIPOS_IVA: CatalogItem[] = [
  { id: 'rebu', name: 'REBU', percentage: 0 },
  { id: 'iva', name: 'IVA', percentage: 21 }
];

export const DEFAULT_SOCIEDADES = [
  'GrupoBafer',
  'Hispanesa',
  'MotorBafer',
  'Ayvens'
];

export const DEFAULT_ORIGENES = [
  'Sustitución',
  'Renovación',
  'Demo',
  'Sponsor',
  'Quinto',
  'Ayvens',
  'Bansacar',
  'Motorbafer',
  'Autobafer',
  'Hispanesa',
  'Buyback'
];

export const DEFAULT_ESTADOS_COCHE = [
  'Reacondicionamiento',
  'Uso',
  'Nueva Entrada',
  'Pendiente de reacondicimiento',
  'Venta'
];

export const DEFAULT_UBICACIONES = [
  'Toyota_Burgos',
  'Toyota_Miranda',
  'Toyota_Aranda de Duero',
  'Lexus_Leon',
  'Lexus_Valladolid',
  'Lexus_Burgos',
  'Bafer Hispanesa',
  'Dursan',
  'Salamanca',
  'M45',
  'Otros'
];

export const DEFAULT_ESTADOS_PORTALES = [
  'Visible',
  'No Visible'
];

export const DEFAULT_ESTADOS_VENTA = [
  'Pendiente',
  'En venta',
  'Reservado',
  'Vendido'
];

export const DEFAULT_DELEGACIONES = [
  'Toyota_Burgos',
  'Toyota_Miranda',
  'Toyota_Aranda de Duero',
  'Lexus_Leon',
  'Lexus_Valladolid',
  'Lexus_Burgos',
  'Bafer Hispanesa'
];

export const DEFAULT_TIPOS_ENTRADA = [
  'Demo/Sponsor',
  'Compra Externa'
];

export const DEFAULT_TIPOS_VO = [
  'Seminuevo',
  'Ocasión',
  'Demo',
  'Km 0'
];

// Datos del vehículo: se guardan y se publican en MAYÚSCULAS (ver lib/textoVehiculo.ts)
export const DEFAULT_COMBUSTIBLES = ['GASOLINA', 'DIÉSEL', 'HÍBRIDO', 'HÍBRIDO ENCHUFABLE', 'ELÉCTRICO', 'GLP / GNC'];
export const DEFAULT_CAMBIOS = ['AUTOMÁTICO', 'MANUAL'];
export const DEFAULT_CARROCERIAS = [
  'BERLINA', 'CABRIO', 'COMPACTO', 'COUPÉ', 'DEPORTIVO', 'FAMILIAR', 'FURGONETA', 'INDUSTRIAL',
  'ISOTERMO', 'MONOVOLUMEN', 'PICKUP', 'SUV', 'TODOTERRENO', 'UTILITARIO', 'OTROS',
];
export const DEFAULT_ETIQUETAS = ['0', 'ECO', 'C', 'B', 'SIN ETIQUETA'];

// Seguros: compañías aseguradoras de las pólizas
export const DEFAULT_COMPANIAS_SEGURO = ['ALLIANZ', 'CASER', 'MAPFRE', 'MUTUA', 'ZURICH'];

export const DEFAULT_REGLAS_VENCIMIENTO: CatalogItem[] = [
  { id: 'sustitucion', name: 'Sustitución', days: 180 },
  { id: 'demo', name: 'Demo', days: 120 },
  { id: 'km0', name: 'KM0', days: 120 },
  { id: 'sponsor', name: 'Sponsor', days: 120 }
];

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '_')
    .replace(/^_+|_+$/g, '') || 'item_' + Math.random().toString(36).substring(2, 7);
}

export async function getCatalogItems(collectionName: string): Promise<CatalogItem[]> {
  if (collectionName === 'reglas_vencimiento') {
    return fetchCatalogWithDays('reglas_vencimiento', DEFAULT_REGLAS_VENCIMIENTO);
  }
  if (collectionName === 'tipos_iva') {
    return fetchCatalogWithDetails('tipos_iva', DEFAULT_TIPOS_IVA);
  }

  const defaultMap: Record<string, string[]> = {
    sociedades: DEFAULT_SOCIEDADES,
    origenes: DEFAULT_ORIGENES,
    estados_coche: DEFAULT_ESTADOS_COCHE,
    ubicaciones: DEFAULT_UBICACIONES,
    delegaciones: DEFAULT_DELEGACIONES,
    estados_venta: DEFAULT_ESTADOS_VENTA,
    estados_portales: DEFAULT_ESTADOS_PORTALES,
    tipo_entrada: DEFAULT_TIPOS_ENTRADA,
    tipos_vo: DEFAULT_TIPOS_VO,
    combustibles: DEFAULT_COMBUSTIBLES,
    cambios: DEFAULT_CAMBIOS,
    carrocerias: DEFAULT_CARROCERIAS,
    etiquetas: DEFAULT_ETIQUETAS,
    companias_seguro: DEFAULT_COMPANIAS_SEGURO,
    tipos_venta: DEFAULT_TIPOS_VENTA,
    productos_adicionales_venta: DEFAULT_PRODUCTOS_ADICIONALES_VENTA,
    entidades_financieras: DEFAULT_ENTIDADES_FINANCIERAS,
    nombres_poliza_financiacion: DEFAULT_NOMBRES_POLIZA_FINANCIACION,
  };
  return fetchCatalog(collectionName, defaultMap[collectionName] || []);
}

export async function fetchCatalogWithDetails(
  collectionName: string,
  defaults: CatalogItem[]
): Promise<CatalogItem[]> {
  try {
    const q = query(collection(db, collectionName), orderBy('name'));
    const snapshot = await getDocs(q);
    let list = snapshot.docs.map(d => ({ 
      id: d.id, 
      name: (d.data().name || d.id) as string,
      days: typeof d.data().days === 'number' ? d.data().days : undefined,
      percentage: typeof d.data().percentage === 'number' ? d.data().percentage : undefined
    }));
    
    if (list.length === 0) {
      const seeded = await Promise.all(
        defaults.map(async item => {
          const docId = item.id || slugify(item.name);
          const docRef = doc(db, collectionName, docId);
          const dataToSave: any = { name: item.name };
          if (item.days !== undefined) dataToSave.days = item.days;
          if (item.percentage !== undefined) dataToSave.percentage = item.percentage;
          await setDoc(docRef, dataToSave);
          return { id: docId, name: item.name, days: item.days, percentage: item.percentage };
        })
      );
      list = seeded;
    }
    return list;
  } catch (err) {
    console.warn(`[Catalog] Error fetching ${collectionName}, falling back to defaults:`, err);
    return defaults;
  }
}

export async function fetchCatalogWithDays(
  collectionName: string,
  defaults: CatalogItem[]
): Promise<CatalogItem[]> {
  try {
    const q = query(collection(db, collectionName), orderBy('name'));
    const snapshot = await getDocs(q);
    let list = snapshot.docs.map(d => ({ 
      id: d.id, 
      name: (d.data().name || d.id) as string,
      days: typeof d.data().days === 'number' ? d.data().days : undefined
    }));
    
    if (list.length === 0) {
      const seeded = await Promise.all(
        defaults.map(async item => {
          const docId = item.id || slugify(item.name);
          const docRef = doc(db, collectionName, docId);
          const dataToSave: any = { name: item.name };
          if (item.days !== undefined) dataToSave.days = item.days;
          await setDoc(docRef, dataToSave);
          return { id: docId, name: item.name, days: item.days };
        })
      );
      list = seeded;
    }
    return list;
  } catch (err) {
    console.warn(`[Catalog] Error fetching ${collectionName}, falling back to defaults:`, err);
    return defaults;
  }
}

export async function fetchCatalog(
  collectionName: string,
  defaults: string[]
): Promise<CatalogItem[]> {

  try {
    const q = query(collection(db, collectionName), orderBy('name'));
    const snapshot = await getDocs(q);
    let list = snapshot.docs.map(d => ({ id: d.id, name: (d.data().name || d.id) as string }));
    
    if (list.length === 0) {
      const seeded = await Promise.all(
        defaults.map(async name => {
          const docId = slugify(name);
          const docRef = doc(db, collectionName, docId);
          await setDoc(docRef, { name });
          return { id: docId, name };
        })
      );
      list = seeded;
    }
    return list;
  } catch (err) {
    console.warn(`[Catalog] Error fetching ${collectionName}, falling back to defaults:`, err);
    return defaults.map(name => ({ id: slugify(name), name }));
  }
}

export async function addCatalogItem(collectionName: string, name: string, days?: number, percentage?: number): Promise<CatalogItem> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('El nombre no puede estar vacío');
  const docId = slugify(trimmed);
  const docRef = doc(db, collectionName, docId);
  const data: any = { name: trimmed };
  if (days !== undefined) data.days = days;
  if (percentage !== undefined) data.percentage = percentage;
  await setDoc(docRef, data);
  return { id: docId, name: trimmed, days, percentage };
}

// Corrige el texto (y días o % si el catálogo los tiene) de una opción existente.
// Los coches que ya guardaron el valor anterior lo conservan.
export async function updateCatalogItem(collectionName: string, id: string, name: string, days?: number, percentage?: number): Promise<CatalogItem> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('El nombre no puede estar vacío');
  const data: any = { name: trimmed };
  if (days !== undefined) data.days = days;
  if (percentage !== undefined) data.percentage = percentage;
  await updateDoc(doc(db, collectionName, id), data);
  return { id, name: trimmed, days, percentage };
}

export async function deleteCatalogItem(collectionName: string, id: string): Promise<void> {
  const docRef = doc(db, collectionName, id);
  await deleteDoc(docRef);
}

export const DEFAULT_TIPOS_VENTA = ['Contado', 'Financiación lineal', 'Easy', 'Privilege'];

export const DEFAULT_PRODUCTOS_ADICIONALES_VENTA = ['CARE', 'SEGURO TOYOTA/LEXUS', 'SEGURO EXTERNO', 'GASTOS', 'TAKUMA'];

export const DEFAULT_NOMBRES_POLIZA_FINANCIACION = ['DEMO TFS', 'USADO TFS', 'USADO TES', 'SPONSOR TFS', 'SPONSOR SANTANDER', 'SABADELL', 'BBVA', 'SANTANDER', 'CAIXA'];

export const DEFAULT_ENTIDADES_FINANCIERAS = ['TFS', 'LFS', 'Santander', 'Sabadell', 'Caixa', 'BBVA'];
