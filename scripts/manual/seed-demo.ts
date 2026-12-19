/**
 * Datos y usuarios de demostración para el manual de usuario (solo en `baffer-test`).
 *
 *   npx tsx scripts/manual/seed-demo.ts             → simulación: dice qué haría, no escribe nada
 *   npx tsx scripts/manual/seed-demo.ts --ejecutar  → borra los datos de demostración anteriores y los vuelve a crear
 *   npx tsx scripts/manual/seed-demo.ts --borrar    → solo borra los datos de demostración
 *
 * Seguridad:
 * - Aborta si la base de datos configurada (FIRESTORE_DATABASE_ID en .env o firebase-applet-config.json)
 *   no es `baffer-test`. Nunca escribe en `baffer-main`.
 * - Solo toca lo que crea: documentos con id `demo-manual-*` o con `demo_manual: true`, lo que cuelga de
 *   ellos (historial, comentarios y avisos de sus órdenes, asignaciones de sus pólizas), cuentas de acceso
 *   con correo `@demo-manual.bafer.test` y fotos en `uploads/demo-manual/`.
 * - Aborta si alguna matrícula o bastidor inventados ya existe en una ficha que no es de demostración.
 * - Las contraseñas de los usuarios de prueba se generan la primera vez y se guardan en
 *   scripts/manual/.demo-credenciales.json (excluido de git). No se imprimen.
 *
 * Todos los datos son ficticios: matrículas con formato válido que empiezan por 000, bastidores con
 * «DEM», clientes inventados, teléfonos 600 000 0xx y correos @example.com.
 */
import admin from 'firebase-admin';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';
import sharp from 'sharp';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import * as logistica from '../../src/server/logisticaService';
import * as viajes from '../../src/server/viajesService';
import * as seguros from '../../src/server/insuranceService';
import * as financiacion from '../../src/server/financiacionService';
import { prepararRecepcion } from '../../src/lib/recepcion';

// ---------- configuración y comprobaciones de seguridad ----------

const BASE_PERMITIDA = 'baffer-test';
const PREFIJO = 'demo-manual-';
const DOMINIO = 'demo-manual.bafer.test';
const CARPETA_FOTOS = 'uploads/demo-manual';
const RAIZ = process.cwd();
const FICHERO_CREDENCIALES = path.join(RAIZ, 'scripts', 'manual', '.demo-credenciales.json');

const modo = process.argv.includes('--ejecutar') ? 'ejecutar' : process.argv.includes('--borrar') ? 'borrar' : 'simular';

function leerEnv(): Record<string, string> {
  const f = path.join(RAIZ, '.env');
  if (!fs.existsSync(f)) return {};
  const env: Record<string, string> = {};
  for (const linea of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = linea.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return env;
}

const env = leerEnv();
const config = JSON.parse(fs.readFileSync(path.join(RAIZ, 'firebase-applet-config.json'), 'utf8'));
const baseDatos = process.env.FIRESTORE_DATABASE_ID || env.FIRESTORE_DATABASE_ID || config.firestoreDatabaseId;
const bucketNombre = process.env.FIREBASE_STORAGE_BUCKET || env.FIREBASE_STORAGE_BUCKET || config.storageBucket;

if (baseDatos !== BASE_PERMITIDA) {
  console.error(`ABORTADO: la base de datos configurada es «${baseDatos}». Este script solo funciona con «${BASE_PERMITIDA}».`);
  process.exit(1);
}

admin.initializeApp({ projectId: config.projectId, storageBucket: bucketNombre });
const db = getFirestore(admin.app(), BASE_PERMITIDA);
const auth = getAuth();
const bucket = getStorage().bucket(bucketNombre);

const plan: string[] = [];
const nota = (t: string) => { plan.push(t); console.log(`  · ${t}`); };
const escribir = modo === 'ejecutar';

// ---------- fechas ----------

const AHORA = new Date();
const dia = (n: number, h = 10) => { const d = new Date(AHORA); d.setDate(d.getDate() + n); d.setHours(h, 0, 0, 0); return d; };
const isoDia = (n: number) => dia(n).toISOString().slice(0, 10);
const iso = (n: number, h = 10) => dia(n, h).toISOString();

// ---------- usuarios de prueba ----------

type Rol = 'admin' | 'tasador-creador' | 'tasador' | 'vendedor' | 'empleado' | 'financiero' | 'mantenimiento' | 'invitado';
interface UsuarioDemo { clave: string; nombre: string; rol: Rol; responsable_logistico?: boolean; ver_datos_financieros?: boolean; invitado?: boolean }

const USUARIOS: UsuarioDemo[] = [
  { clave: 'admin', nombre: 'Ana Admin', rol: 'admin' },
  { clave: 'responsable', nombre: 'Roberto Responsable VO', rol: 'tasador-creador', ver_datos_financieros: true },
  { clave: 'tasador', nombre: 'Tomás Tasador', rol: 'tasador' },
  { clave: 'comercial', nombre: 'Laura Comercial', rol: 'vendedor' },
  { clave: 'administracion', nombre: 'Alicia Administración', rol: 'empleado', ver_datos_financieros: true },
  { clave: 'financiero', nombre: 'Fernando Financiero', rol: 'financiero', ver_datos_financieros: true },
  { clave: 'taller', nombre: 'Mario Taller', rol: 'mantenimiento' },
  { clave: 'logistica', nombre: 'Pedro Logística', rol: 'empleado', responsable_logistico: true },
  { clave: 'cliente', nombre: 'Carlos Cliente', rol: 'invitado', invitado: true },
];
const uidDe = (clave: string) => `${PREFIJO}${clave}`;
const emailDe = (clave: string) => `${clave}@${DOMINIO}`;
const usuarioServidor = (clave: string) => {
  const u = USUARIOS.find(x => x.clave === clave)!;
  return { id: uidDe(clave), nombre: u.nombre, role: u.rol, responsable_logistico: !!u.responsable_logistico };
};

function credenciales(): Record<string, string> {
  if (fs.existsSync(FICHERO_CREDENCIALES)) return JSON.parse(fs.readFileSync(FICHERO_CREDENCIALES, 'utf8')).contrasenas || {};
  return {};
}

// ---------- vehículos y tasaciones (todo inventado) ----------

const UB = { burgos: 'Toyota_Burgos', lexusBurgos: 'Lexus_Burgos', aranda: 'Toyota_Aranda de Duero', miranda: 'Toyota_Miranda', valladolid: 'Lexus_Valladolid', taller: 'Dursan', salamanca: 'Salamanca' };

interface CocheDemo { id: string; plate: string; vin: string; marca: string; modelo: string; version: string; color: string; fuel: string; km: number; reg: string; car_type: string; ubicacion: string; estado_venta: string; estado_coche: string; pvp: number; compra: number; reacond: number; extra?: Record<string, any> }

const COCHES: CocheDemo[] = [
  { id: 'v-corolla', plate: '0001DMN', vin: 'JTDKB3FU10DEM0001', marca: 'TOYOTA', modelo: 'COROLLA TOURING SPORTS', version: '140H ACTIVE TECH', color: 'BLANCO', fuel: 'HÍBRIDO', km: 38450, reg: '2022-03-15', car_type: 'COMPRA', ubicacion: UB.salamanca, estado_venta: 'En venta', estado_coche: 'Venta', pvp: 22900, compra: 17500, reacond: 650 },
  { id: 'v-rav4', plate: '0002DMN', vin: 'JTDKB3FU10DEM0002', marca: 'TOYOTA', modelo: 'RAV4', version: '220H ADVANCE', color: 'GRIS PLATA', fuel: 'HÍBRIDO', km: 61200, reg: '2021-06-02', car_type: 'COMPRA', ubicacion: UB.taller, estado_venta: 'Pendiente', estado_coche: 'Pendiente Preparación', pvp: 27500, compra: 21800, reacond: 1200 },
  { id: 'v-yaris', plate: '0003DMN', vin: 'JTDKB3FU10DEM0003', marca: 'TOYOTA', modelo: 'YARIS', version: '120H STYLE', color: 'ROJO', fuel: 'HÍBRIDO', km: 24100, reg: '2023-01-20', car_type: 'COMPRA', ubicacion: UB.burgos, estado_venta: 'Reservado', estado_coche: 'Venta', pvp: 17900, compra: 13900, reacond: 300,
    extra: { is_reserved: true, reservation_date: isoDia(-2), reservation_seller_id: uidDe('comercial') } },
  { id: 'v-ux', plate: '0004DMN', vin: 'JTDKB3FU10DEM0004', marca: 'LEXUS', modelo: 'UX', version: '250H BUSINESS', color: 'NEGRO', fuel: 'HÍBRIDO', km: 45300, reg: '2021-11-10', car_type: 'COMPRA', ubicacion: UB.lexusBurgos, estado_venta: 'Vendido', estado_coche: 'Venta', pvp: 28900, compra: 23400, reacond: 500,
    extra: { status: 'vendido', vendido: true, sale_price: 28500, fecha_venta: isoDia(-6), sale_type: 'Contado', comprador_nombre: 'Elena Ejemplo Ruiz', sociedad_venta: 'AutoBafer' } },
  { id: 'v-yariscross-demo', plate: '0005DMN', vin: 'JTDKB3FU10DEM0005', marca: 'TOYOTA', modelo: 'YARIS CROSS', version: '130H STYLE', color: 'AZUL', fuel: 'HÍBRIDO', km: 6200, reg: '2025-09-01', car_type: 'DEMO', ubicacion: UB.burgos, estado_venta: 'Pendiente', estado_coche: 'Uso', pvp: 26900, compra: 24000, reacond: 0 },
  { id: 'v-aygo', plate: '0006DMN', vin: 'JTDKB3FU10DEM0006', marca: 'TOYOTA', modelo: 'AYGO X', version: '1.0 PLAY', color: 'VERDE', fuel: 'GASOLINA', km: 15800, reg: '2023-05-12', car_type: 'COMPRA_EXTERNA', ubicacion: UB.miranda, estado_venta: 'En venta', estado_coche: 'Venta', pvp: 14500, compra: 11200, reacond: 250 },
  { id: 'v-chr-ayvens', plate: '0007DMN', vin: 'JTDKB3FU10DEM0007', marca: 'TOYOTA', modelo: 'C-HR', version: '140H ADVANCE', color: 'BLANCO PERLA', fuel: 'HÍBRIDO', km: 52000, reg: '2022-02-28', car_type: 'ALD', ubicacion: UB.aranda, estado_venta: 'En venta', estado_coche: 'Venta', pvp: 23900, compra: 0, reacond: 0 },
  { id: 'v-corolla-sedan', plate: '0008DMN', vin: 'JTDKB3FU10DEM0008', marca: 'TOYOTA', modelo: 'COROLLA SEDÁN', version: '140H ACTIVE', color: 'GRIS', fuel: 'HÍBRIDO', km: 33000, reg: '2022-09-09', car_type: 'COMPRA', ubicacion: UB.aranda, estado_venta: 'En venta', estado_coche: 'Venta', pvp: 21500, compra: 16800, reacond: 400 },
  { id: 'v-prius', plate: '0009DMN', vin: 'JTDKB3FU10DEM0009', marca: 'TOYOTA', modelo: 'PRIUS', version: 'PLUG-IN ADVANCE', color: 'GRIS OSCURO', fuel: 'HÍBRIDO ENCHUFABLE', km: 72000, reg: '2020-04-18', car_type: 'COMPRA', ubicacion: UB.aranda, estado_venta: 'En venta', estado_coche: 'Venta', pvp: 19900, compra: 15200, reacond: 800 },
  { id: 'v-nx', plate: '0010DMN', vin: 'JTDKB3FU10DEM0010', marca: 'LEXUS', modelo: 'NX', version: '350H EXECUTIVE', color: 'BLANCO', fuel: 'HÍBRIDO', km: 41000, reg: '2022-07-07', car_type: 'COMPRA', ubicacion: UB.valladolid, estado_venta: 'En venta', estado_coche: 'Venta', pvp: 41900, compra: 35000, reacond: 900 },
  // Dos fichas con la misma matrícula, para enseñar el aviso de matrícula repetida
  { id: 'v-auris-dup-a', plate: '0011DMN', vin: 'JTDKB3FU10DEM0011', marca: 'TOYOTA', modelo: 'AURIS', version: '120T ACTIVE', color: 'AZUL', fuel: 'GASOLINA', km: 88000, reg: '2018-03-03', car_type: 'COMPRA', ubicacion: UB.burgos, estado_venta: 'En venta', estado_coche: 'Venta', pvp: 11900, compra: 8800, reacond: 600 },
  { id: 'v-auris-dup-b', plate: '0011DMN', vin: 'JTDKB3FU10DEM0012', marca: 'TOYOTA', modelo: 'AURIS', version: '120T ACTIVE', color: 'AZUL', fuel: 'GASOLINA', km: 88000, reg: '2018-03-03', car_type: 'COMPRA', ubicacion: UB.burgos, estado_venta: 'Pendiente', estado_coche: 'Nueva Entrada', pvp: 0, compra: 8800, reacond: 0 },
];

interface TasacionDemo { id: string; plate: string; vin: string; brand_model: string; trim: string; km: number; fuel: string; reg: string; color: string; tipo: 'Retoma' | 'Compra'; status: string; creador: string; cliente: [string, string, string]; interes?: string; oferta?: number; vehiculo?: string; dias: number }

const TASACIONES: TasacionDemo[] = [
  { id: 't-auris-pendiente', plate: '0021DMN', vin: 'JTDKB3FU10DEM0021', brand_model: 'TOYOTA AURIS', trim: '140H FEEL', km: 98400, fuel: 'HÍBRIDO', reg: '2017-05-22', color: 'BLANCO', tipo: 'Retoma', status: 'pendiente_tasar', creador: 'comercial', cliente: ['Javier Ejemplo Gómez', '600000011', 'javier.ejemplo@example.com'], interes: 'TOYOTA C-HR', dias: 0 },
  { id: 't-chr-tasado', plate: '0022DMN', vin: 'JTDKB3FU10DEM0022', brand_model: 'TOYOTA C-HR', trim: '125H ADVANCE', km: 71000, fuel: 'HÍBRIDO', reg: '2019-10-01', color: 'GRIS', tipo: 'Retoma', status: 'tasado', creador: 'comercial', cliente: ['María Prueba López', '600000012', 'maria.prueba@example.com'], interes: 'TOYOTA RAV4', oferta: 14500, dias: -3 },
  { id: 't-nx-compra', plate: '0023DMN', vin: 'JTDKB3FU10DEM0023', brand_model: 'LEXUS NX', trim: '300H BUSINESS', km: 95000, fuel: 'HÍBRIDO', reg: '2018-12-12', color: 'NEGRO', tipo: 'Compra', status: 'tasado', creador: 'tasador', cliente: ['Andrés Demo Sanz', '600000013', 'andres.demo@example.com'], oferta: 18900, dias: -5 },
  { id: 't-corolla-comprado', plate: '0001DMN', vin: 'JTDKB3FU10DEM0001', brand_model: 'TOYOTA COROLLA TOURING SPORTS', trim: '140H ACTIVE TECH', km: 38450, fuel: 'HÍBRIDO', reg: '2022-03-15', color: 'BLANCO', tipo: 'Compra', status: 'comprado', creador: 'comercial', cliente: ['Lucía Ficticia Martín', '600000014', 'lucia.ficticia@example.com'], oferta: 17500, vehiculo: 'v-corolla', dias: -20 },
  { id: 't-yaris-cliente', plate: '0024DMN', vin: 'JTDKB3FU10DEM0024', brand_model: 'TOYOTA YARIS', trim: '1.5 ACTIVE', km: 54000, fuel: 'GASOLINA', reg: '2019-02-14', color: 'ROJO', tipo: 'Retoma', status: 'pendiente_tasar', creador: 'cliente', cliente: ['Carlos Cliente', '600000015', 'carlos.cliente@example.com'], interes: 'TOYOTA YARIS CROSS', dias: -1 },
];

const ETIQUETAS_FOTO = ['Frontal', 'Diagonal Delantera Derecha', 'Lateral Derecho', 'Diagonal Trasera Derecha', 'Trasera', 'Diagonal Trasera Izquierda', 'Lateral Izquierdo', 'Diagonal Delantera Izquierda', 'Rueda/Llanta Delantera Izquierda', 'Rueda/Llanta Delantera Derecha', 'Rueda/Llanta Trasera Izquierda', 'Rueda/Llanta Trasera Derecha', 'Cuenta Kilómetros', 'Tapicería', 'Motor', 'Maletero', 'Techo', 'Ficha Técnica', 'Ficha Técnica por detrás', 'Permiso de Circulación Delante', 'Luna / Parabrisas', 'Foto Toshiko'];

// ---------- fotos de demostración (dibujos, no fotos reales) ----------

const slug = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const urlFoto = (nombre: string) => `/api/gemini/view-image?path=${encodeURIComponent(`${CARPETA_FOTOS}/${nombre}.jpg`)}`;

async function imagenDemo(titulo: string, subtitulo: string, color: string): Promise<Buffer> {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">
    <rect width="1200" height="900" fill="#eef1f5"/><rect y="640" width="1200" height="260" fill="#d7dce3"/>
    <g transform="translate(220,300)" fill="${color}" stroke="#1f2937" stroke-width="6">
      <path d="M40 260 L80 160 Q120 80 240 70 L520 70 Q620 75 680 160 L760 200 Q800 210 800 260 L800 300 L40 300 Z"/>
      <path d="M150 160 L220 95 L360 95 L360 160 Z M390 160 L390 95 L520 95 Q580 100 620 160 Z" fill="#cbd5e1"/>
      <circle cx="200" cy="300" r="62" fill="#111827"/><circle cx="640" cy="300" r="62" fill="#111827"/>
      <circle cx="200" cy="300" r="26" fill="#9ca3af"/><circle cx="640" cy="300" r="26" fill="#9ca3af"/>
    </g>
    <text x="600" y="120" font-family="Arial" font-size="54" font-weight="bold" text-anchor="middle" fill="#111827">${esc(titulo)}</text>
    <text x="600" y="185" font-family="Arial" font-size="34" text-anchor="middle" fill="#4b5563">${esc(subtitulo)}</text>
    <text x="600" y="860" font-family="Arial" font-size="28" text-anchor="middle" fill="#b91c1c" font-weight="bold">IMAGEN DE DEMOSTRACIÓN · DATOS FICTICIOS</text>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 70 }).toBuffer();
}

const COLORES: Record<string, string> = { BLANCO: '#f8fafc', 'BLANCO PERLA': '#fdfcf7', GRIS: '#9ca3af', 'GRIS PLATA': '#cbd5e1', 'GRIS OSCURO': '#4b5563', ROJO: '#dc2626', NEGRO: '#1f2937', AZUL: '#2563eb', VERDE: '#16a34a' };

async function subirFoto(nombre: string, titulo: string, subtitulo: string, color: string): Promise<string> {
  if (escribir) {
    const buf = await imagenDemo(titulo, subtitulo, COLORES[color] || '#9ca3af');
    await bucket.file(`${CARPETA_FOTOS}/${nombre}.jpg`).save(buf, { contentType: 'image/jpeg', resumable: false });
  }
  return urlFoto(nombre);
}

async function fotosDe(id: string, modelo: string, color: string, etiquetas: string[]) {
  const fotos = [];
  for (let i = 0; i < etiquetas.length; i++) {
    const url = await subirFoto(`${id}-${slug(etiquetas[i])}`, modelo, etiquetas[i], color);
    fotos.push({ id: i + 1, label: etiquetas[i], url, isValid: true });
  }
  return fotos;
}

// ---------- borrado de los datos de demostración ----------

async function idsDemo(col: string): Promise<string[]> {
  const [porMarca, porId] = await Promise.all([
    db.collection(col).where('demo_manual', '==', true).get(),
    db.collection(col).where(admin.firestore.FieldPath.documentId(), '>=', PREFIJO).where(admin.firestore.FieldPath.documentId(), '<', PREFIJO + '').get(),
  ]);
  return [...new Set([...porMarca.docs, ...porId.docs].map(d => d.id))];
}

async function borrarDocs(col: string, ids: string[]) {
  if (!ids.length) return;
  nota(`Borrar ${ids.length} documento(s) de demostración de «${col}»`);
  if (!escribir && modo !== 'borrar') return;
  for (let i = 0; i < ids.length; i += 400) {
    const lote = db.batch();
    ids.slice(i, i + 400).forEach(id => lote.delete(db.collection(col).doc(id)));
    await lote.commit();
  }
}

async function borrarTodo() {
  console.log('\n1) Datos de demostración anteriores');
  const docsOrdenes = (await db.collection('ordenes_transporte').where('vehiculo_id', '>=', PREFIJO).where('vehiculo_id', '<', PREFIJO + '').get()).docs;
  const ordenes = docsOrdenes.map(d => d.id);
  // Viajes de las órdenes de demostración (solo si no llevan ninguna otra orden)
  const viajesDemo: string[] = [];
  for (const v of new Set(docsOrdenes.map(d => d.get('viaje_id')).filter((x): x is string => !!x))) {
    const s = await db.collection('ordenes_transporte').where('viaje_id', '==', v).get();
    if (s.docs.every(d => ordenes.includes(d.id))) viajesDemo.push(v);
    else nota(`El viaje ${v} lleva órdenes que no son de demostración: no se borra`);
  }
  const deOrdenes = async (col: string) => {
    const ids: string[] = [];
    for (let i = 0; i < ordenes.length; i += 30) {
      const s = await db.collection(col).where('orden_id', 'in', ordenes.slice(i, i + 30)).get();
      ids.push(...s.docs.map(d => d.id));
    }
    return ids;
  };
  await borrarDocs('ordenes_transporte_historial', await deOrdenes('ordenes_transporte_historial'));
  await borrarDocs('ordenes_transporte_comentarios', await deOrdenes('ordenes_transporte_comentarios'));
  await borrarDocs('notificaciones', [...new Set([...(await deOrdenes('notificaciones')), ...(await idsDemo('notificaciones'))])]);
  await borrarDocs('ordenes_transporte', ordenes);
  await borrarDocs('viajes', viajesDemo);
  const polizas = await idsDemo('polizas');
  const asign: string[] = [];
  for (let i = 0; i < polizas.length; i += 30) {
    const s = await db.collection('asignaciones_poliza').where('poliza_id', 'in', polizas.slice(i, i + 30)).get();
    asign.push(...s.docs.map(d => d.id));
  }
  await borrarDocs('asignaciones_poliza', asign);
  await borrarDocs('polizas', polizas);
  await borrarDocs('polizas_financiacion', await idsDemo('polizas_financiacion'));
  for (const col of ['transportistas', 'renting_ofertas', 'vehicles', 'appraisals', 'users']) await borrarDocs(col, await idsDemo(col));

  const cuentas = (await auth.listUsers(1000)).users.filter(u => (u.email || '').endsWith(`@${DOMINIO}`));
  if (cuentas.length) {
    nota(`Borrar ${cuentas.length} cuenta(s) de acceso @${DOMINIO}`);
    if (escribir || modo === 'borrar') await auth.deleteUsers(cuentas.map(u => u.uid));
  }
  const [ficheros] = await bucket.getFiles({ prefix: `${CARPETA_FOTOS}/` });
  if (ficheros.length) {
    nota(`Borrar ${ficheros.length} foto(s) de ${CARPETA_FOTOS}/`);
    if (escribir || modo === 'borrar') await Promise.all(ficheros.map(f => f.delete().catch(() => {})));
  }
}

// ---------- comprobación de matrículas y bastidores inventados ----------

async function comprobarColisiones() {
  console.log('\n0) Comprobando que las matrículas y bastidores inventados no existen en fichas reales');
  const placas = [...new Set([...COCHES.map(c => c.plate), ...TASACIONES.map(t => t.plate)])];
  const vins = [...new Set([...COCHES.map(c => c.vin), ...TASACIONES.map(t => t.vin)])];
  const choques: string[] = [];
  for (const col of ['vehicles', 'appraisals']) {
    for (const [campo, valores] of [['plate', placas], ['vin', vins]] as const) {
      for (let i = 0; i < valores.length; i += 30) {
        const s = await db.collection(col).where(campo, 'in', valores.slice(i, i + 30)).get();
        s.docs.filter(d => !d.id.startsWith(PREFIJO) && d.data().demo_manual !== true).forEach(d => choques.push(`${col}/${d.id} (${campo})`));
      }
    }
  }
  if (choques.length) {
    console.error(`ABORTADO: ${choques.length} ficha(s) real(es) usan una matrícula o bastidor de demostración: ${choques.join(', ')}`);
    process.exit(1);
  }
  console.log('  · Ninguna coincidencia.');
}

// ---------- creación ----------

async function crearUsuarios() {
  console.log(`\n2) Usuarios de prueba (${USUARIOS.length}) con correo @${DOMINIO}`);
  const previas = credenciales();
  const contrasenas: Record<string, string> = {};
  for (const u of USUARIOS) {
    contrasenas[u.clave] = previas[u.clave] || `Demo-${crypto.randomBytes(9).toString('base64url')}`;
    nota(`${u.nombre} · rol ${u.rol}${u.responsable_logistico ? ' · Resp. logística' : ''}${u.ver_datos_financieros ? ' · Ver datos financieros' : ''} · ${emailDe(u.clave)}`);
    if (!escribir) continue;
    await auth.createUser({ uid: uidDe(u.clave), email: emailDe(u.clave), password: contrasenas[u.clave], displayName: u.nombre, emailVerified: true });
    await db.collection('users').doc(uidDe(u.clave)).set({
      username: u.nombre, email: emailDe(u.clave), role: u.rol, phone: '',
      delegacion: 'Toyota_Burgos', receive_reminders: false,
      ver_datos_financieros: !!u.ver_datos_financieros, responsable_logistico: !!u.responsable_logistico,
      ...(u.invitado ? { is_invited: true, invitation_status: 'accepted', expires_at: iso(365) } : {}),
      created_at: Timestamp.fromDate(dia(-30)), updated_at: Timestamp.now(), demo_manual: true,
    });
  }
  if (escribir) {
    fs.writeFileSync(FICHERO_CREDENCIALES, JSON.stringify({
      aviso: 'Contraseñas de los usuarios de prueba del manual (solo baffer-test). No subir a git.',
      usuarios: Object.fromEntries(USUARIOS.map(u => [u.clave, emailDe(u.clave)])), contrasenas,
    }, null, 2));
    nota(`Contraseñas guardadas en ${path.relative(RAIZ, FICHERO_CREDENCIALES)} (excluido de git)`);
  }
}

async function crearCoches() {
  console.log(`\n3) Coches de Compras y Stock (${COCHES.length})`);
  for (const c of COCHES) {
    const id = PREFIJO + c.id;
    nota(`${c.plate} ${c.marca} ${c.modelo} · ${c.car_type} · ${c.estado_venta} · ${c.ubicacion}`);
    const fotos = await fotosDe(id, `${c.marca} ${c.modelo}`, c.color, ['Frontal', 'Diagonal Delantera Derecha', 'Lateral Derecho', 'Trasera', 'Tapicería', 'Cuenta Kilómetros']);
    if (!escribir) continue;
    const iva = Math.round((c.compra + c.reacond) * 0.21);
    const coste = c.compra + c.reacond + iva;
    await db.collection('vehicles').doc(id).set({
      entity_type: 'vehiculo', _collection: 'vehicles', car_type: c.car_type,
      status: 'comprado', bought: true, bought_date: isoDia(-25),
      plate: c.plate, vin: c.vin, brand_model: `${c.marca} ${c.modelo}`, trim_level: c.version,
      km: c.km, fuel: c.fuel, reg_date: c.reg, color: c.color, transmission: 'AUTOMÁTICO', doors: '5', seats: '5',
      ubicacion: c.ubicacion, location: c.ubicacion, estado_coche: c.estado_coche, estado_venta: c.estado_venta,
      sociedad: c.marca === 'LEXUS' ? 'MotorBafer' : 'AutoBafer', concesionario: c.ubicacion, delegacion: 'Toyota_Burgos',
      origen: c.car_type === 'ALD' ? 'Ayvens' : c.car_type === 'DEMO' ? 'Demo' : 'Cliente', tipo_compra: 'Efectiva',
      fecha_entrada: isoDia(-25), fecha_factura: isoDia(-24), fecha_pago: isoDia(-22),
      precio_compra_entrada: c.compra || null, reacond: c.reacond, iva: c.car_type === 'ALD' ? null : iva, tipo_iva: 'IVA',
      precio_coste_final: c.car_type === 'ALD' ? null : coste, margen: c.car_type === 'ALD' || !c.pvp ? null : c.pvp - coste,
      pvp_contado: c.pvp || null, descuento_financiacion: c.pvp ? 1000 : null, precio_financiado: c.pvp ? c.pvp - 1000 : null,
      publish_in_portals: c.estado_venta === 'En venta', portal_status: c.estado_venta === 'En venta' ? 'Visible' : 'No Visible',
      photos: fotos, exposition_photos: c.estado_venta === 'Pendiente' && c.car_type !== 'DEMO' ? [] : fotos, is_reserved: false,
      user_id: uidDe('responsable'), userId: uidDe('responsable'), user_name: 'Roberto Responsable VO',
      created_at: Timestamp.fromDate(dia(-25)), updated_at: Timestamp.now(),
      ...(c.id === 'v-corolla' ? { source_appraisal_id: PREFIJO + 't-corolla-comprado', from_tasacion: true } : {}),
      ...(c.extra || {}), demo_manual: true,
    });
  }
  // Recepción: completada en el Corolla y a medias en el RAV4 (con las mismas reglas que la app)
  nota('Recepción completada en 0001DMN y a medias en 0002DMN');
  if (!escribir) return;
  const fotoKm = await subirFoto(`${PREFIJO}recepcion-km`, 'Recepción', 'Cuentakilómetros', 'GRIS');
  const fotoLlaves = await subirFoto(`${PREFIJO}recepcion-llaves`, 'Recepción', 'Llaves', 'GRIS');
  const fotoLibros = await subirFoto(`${PREFIJO}recepcion-libros`, 'Recepción', 'Libros de documentación', 'GRIS');
  const recepcion = async (id: string, datos: any) => {
    const ref = db.collection('vehicles').doc(PREFIJO + id);
    const cambios = prepararRecepcion((await ref.get()).data(), datos, { id: uidDe('taller'), nombre: 'Mario Taller', role: 'mantenimiento' }, iso(-20, 9));
    await ref.update(cambios);
  };
  await recepcion('v-corolla', { km: 38450, km_foto: fotoKm, llaves: '2 Llaves', llaves_foto: fotoLlaves, libros: 'ok', libros_foto: fotoLibros, ubicacion: UB.salamanca, completar: true });
  await recepcion('v-rav4', { km: 61200, km_foto: fotoKm, llaves: '1 Llave', ubicacion: UB.taller });
}

async function crearTasaciones() {
  console.log(`\n4) Tasaciones (${TASACIONES.length})`);
  for (const t of TASACIONES) {
    const id = PREFIJO + t.id;
    const creador = USUARIOS.find(u => u.clave === t.creador)!;
    nota(`${t.plate} ${t.brand_model} · ${t.tipo} · ${t.status} · creada por ${creador.nombre}`);
    const color = t.color;
    const fotos = await fotosDe(id, t.brand_model, color, t.creador === 'cliente' ? ETIQUETAS_FOTO : ETIQUETAS_FOTO.slice(0, 14));
    if (!escribir) continue;
    const valorada = !!t.oferta;
    await db.collection('appraisals').doc(id).set({
      entity_type: 'tasacion', tipo_tasacion: t.tipo, vehicle_condition: 'Vehiculo Ocasion', status: t.status,
      plate: t.plate, vin: t.vin, brand_model: t.brand_model, trim_level: t.trim, km: t.km, fuel: t.fuel, reg_date: t.reg, color,
      transmission: 'AUTOMÁTICO', doors: '5', seats: '5', source: 'Particular',
      client_name: t.cliente[0], client_phone: t.cliente[1], client_email: t.cliente[2], client_dni: '',
      interested_in: t.interes || '', vn_delivery_date: t.interes ? isoDia(30) : '',
      photos: fotos, damage_photos: [],
      checklist: { mechanical: {}, bodywork: { scratches: true }, bodywork_damages: ['left_rear_door'], observations: '[Lateral Izquierdo]: Arañazo leve en la puerta trasera izquierda.', tires: 70 },
      dotacion: { segunda_llave: true },
      valuation_data: valorada ? { finalOffer: t.oferta, reconditioning: 600, otherExpenses: 150, observations: 'Valoración de demostración.' } : null,
      appraiser_id: valorada ? uidDe('tasador') : null, appraiser_name: valorada ? 'Tomás Tasador' : null,
      userId: uidDe(t.creador), user_id: uidDe(t.creador), user_name: creador.nombre, user_role: creador.rol,
      concesionario: 'Toyota_Burgos', delegacion: 'Toyota_Burgos',
      ...(t.vehiculo ? { bought: true, bought_date: iso(t.dias + 2), vehicle_id: PREFIJO + t.vehiculo } : { bought: false }),
      created_at: iso(t.dias, 11), updated_at: iso(t.dias, 12), demo_manual: true,
    });
  }
}

async function crearLogistica() {
  console.log('\n5) Logística: transportistas, órdenes en cada estado, comentarios y avisos');
  const resp = usuarioServidor('logistica');
  const transp: Record<string, string> = {};
  for (const [clave, nombre, activo] of [['norte', 'Transportes Demo Norte', true], ['castilla', 'Grúas Demo Castilla', true], ['antiguo', 'Transportes Demo Antiguo', false]] as const) {
    nota(`Transportista «${nombre}»${activo ? '' : ' (desactivado)'}`);
    if (!escribir) continue;
    const t = await logistica.crearTransportista(db, { nombre }, resp);
    transp[clave] = t.id;
    await db.collection('transportistas').doc(t.id).update({ demo_manual: true, ...(activo ? {} : { activo: false }) });
  }
  const orden = async (texto: string, coche: string, motivo: string, destino: string, limite: number, por: string, creada: number) => {
    nota(texto);
    if (!escribir) return '';
    const o = await logistica.crearOrden(db, { vehiculo_id: PREFIJO + coche, matricula: COCHES.find(c => c.id === coche)!.plate, motivo, ubicacion_destino: destino, fecha_limite: isoDia(limite) }, usuarioServidor(por), dia(creada, 9));
    return o.id as string;
  };
  // Solicitada (sin transporte), vence en 5 días
  await orden('Orden 0008DMN → Toyota_Burgos · Venta · Solicitado', 'v-corolla-sedan', 'venta', UB.burgos, 5, 'comercial', -1);
  // Solicitada y vencida
  await orden('Orden 0009DMN → Toyota_Miranda · Enseñar · Solicitado y vencida', 'v-prius', 'ensenar', UB.miranda, -1, 'comercial', -4);
  // Asignada, vence en menos de 48 h, con comentario de entrega
  const asignada = await orden('Orden 0006DMN → Toyota_Burgos · Venta · Asignado (< 48 h) con comentario', 'v-aygo', 'venta', UB.burgos, 1, 'comercial', -3);
  // Recibida (el coche queda en el destino)
  const recibida = await orden('Orden 0001DMN Salamanca → Toyota_Burgos · Reubicar · Recibido', 'v-corolla', 'reubicar', UB.burgos, -2, 'responsable', -8);
  // Asignada a un viaje dentro de 3 días (la recepción aún no está disponible)
  const futura = await orden('Orden 0002DMN Dursan → Toyota_Burgos · Venta · Asignado (viaje dentro de 3 días)', 'v-rav4', 'venta', UB.burgos, 4, 'comercial', -1);
  // Cancelada
  const cancelada = await orden('Orden 0010DMN → Lexus_Burgos · Preparar · Cancelado', 'v-nx', 'preparar', UB.lexusBurgos, 3, 'comercial', -6);
  if (!escribir) return;
  // Viaje abierto (hoy) con capacidad, y viaje realizado hace 5 días
  await viajes.asignarTransporte(db, asignada, { nuevo_viaje: { origen: UB.miranda, destino: UB.burgos, fecha: isoDia(0), transportista_id: transp.norte, capacidad: 8 } }, resp, dia(-2, 12));
  await logistica.agregarComentario(db, asignada, { texto: 'Se entrega con la documentación en la guantera.', documentacion: true, llaves: true, llaves_num: 2, ficha_tecnica: true }, usuarioServidor('taller'), dia(0, 8));
  await viajes.asignarTransporte(db, recibida, { transportista_id: transp.castilla, dia_transporte: isoDia(-5) }, resp, dia(-7, 12));
  await viajes.asignarTransporte(db, futura, { nuevo_viaje: { origen: UB.taller, destino: UB.burgos, fecha: isoDia(3), transportista_id: transp.castilla, capacidad: null } }, resp, dia(-1, 12));
  await logistica.agregarComentario(db, recibida, { texto: '', documentacion: true, llaves: true, llaves_num: 2 }, usuarioServidor('taller'), dia(-5, 8));
  await logistica.confirmarRecepcion(db, recibida, { receptor_uid: uidDe('comercial'), fecha_recepcion: iso(-5, 13), observaciones: 'Llega sin incidencias.', km: 38520, llaves: '2 Llaves', libros: 'ok' }, usuarioServidor('comercial'), dia(-5, 13));
  await viajes.cancelarOrden(db, cancelada, { motivo: 'El cliente ya no quiere ver el coche.' }, usuarioServidor('comercial'), dia(-5, 10));
}

async function crearPolizas() {
  console.log('\n6) Pólizas de seguro y de financiación');
  const uid = uidDe('financiero');
  nota('Seguro ZURICH DEMO-0001 asignado a 0005DMN (coche DEMO en Uso)');
  nota('Seguro MAPFRE DEMO-0002 activo sin asignar');
  nota('Seguro ALLIANZ DEMO-0003 cancelado');
  nota('Financiación «PÓLIZA DEMO STOCK» activa sobre 0001DMN y otra cancelada sobre 0006DMN');
  if (!escribir) return;
  const base = { sociedad: 'AutoBafer', prima: 420, franquicia: 300, fecha_inicio: isoDia(-60), fecha_fin: isoDia(305), observaciones: 'Póliza de demostración.' };
  const p1 = await seguros.crearPoliza(db, { ...base, compania: 'ZURICH', numero_poliza: 'DEMO-0001' }, uid);
  const p2 = await seguros.crearPoliza(db, { ...base, compania: 'MAPFRE', numero_poliza: 'DEMO-0002', prima: 380 }, uid);
  const p3 = await seguros.crearPoliza(db, { ...base, compania: 'ALLIANZ', numero_poliza: 'DEMO-0003', prima: 510 }, uid);
  for (const p of [p1, p2, p3]) await db.collection('polizas').doc(p.id).update({ demo_manual: true });
  await seguros.asignarPoliza(db, p1.id, { vehiculo_id: PREFIJO + 'v-yariscross-demo', desde: isoDia(-30), prima: 450 }, uid);
  await seguros.cancelarPoliza(db, p3.id, { fecha: isoDia(-10), motivo: 'Cambio de compañía.' }, uid);
  const f1 = await financiacion.crearPoliza(db, { vehiculo_id: PREFIJO + 'v-corolla', nombre_poliza: 'PÓLIZA DEMO STOCK', contrato: 'DEMO-C-001', factura: 'DEMO-F-001', financiado: 15000, fecha_inicio: isoDia(-20), fecha_fin: isoDia(160), observaciones: 'Demostración.' }, uid);
  const f2 = await financiacion.crearPoliza(db, { vehiculo_id: PREFIJO + 'v-aygo', nombre_poliza: 'PÓLIZA DEMO STOCK', contrato: 'DEMO-C-002', factura: 'DEMO-F-002', financiado: 9000, fecha_inicio: isoDia(-40), fecha_fin: isoDia(140), observaciones: 'Demostración.' }, uid);
  await financiacion.cancelarPoliza(db, f2.id, { fecha: isoDia(-5), motivo: 'Cancelación anticipada' }, uid);
  for (const f of [f1, f2]) await db.collection('polizas_financiacion').doc(f.id).update({ demo_manual: true });
}

async function crearRenting() {
  console.log('\n7) Ofertas de renting de demostración (2)');
  const ofertas = [
    { id: 'r-yariscross', matricula: '0031DMN', bastidor: 'JTDKB3FU10DEM0031', marca: 'TOYOTA', modelo: 'YARIS CROSS', version: '130H ACTIVE TECH', combustible: 'HÍBRIDO', pvp: 27900, precio_final: 25900, km: 9000, anio: 2025 },
    { id: 'r-corolla', matricula: '0032DMN', bastidor: 'JTDKB3FU10DEM0032', marca: 'TOYOTA', modelo: 'COROLLA', version: '140H STYLE', combustible: 'HÍBRIDO', pvp: 29900, precio_final: 27400, km: 12000, anio: 2024 },
  ];
  for (const o of ofertas) {
    nota(`${o.marca} ${o.modelo} ${o.version}`);
    if (!escribir) continue;
    const foto = await subirFoto(PREFIJO + o.id, `${o.marca} ${o.modelo}`, 'Oferta de renting', 'BLANCO');
    // Mismo formato que las ofertas cargadas del fichero de Ayvens (una combinación sin cuota, a propósito)
    const cuotas: { meses: number; km_anio: number; cuota: number }[] = [];
    for (const meses of [12, 24, 36, 48, 60]) {
      for (const km_anio of [10000, 15000, 20000]) {
        if (meses === 60 && km_anio === 20000) continue;
        cuotas.push({ meses, km_anio, cuota: Math.round((o.precio_final / meses) * 0.55 + (km_anio / 1000) * 4 + 120) });
      }
    }
    await db.collection('renting_ofertas').doc(PREFIJO + o.id).set({
      id: PREFIJO + o.id, marca: o.marca, modelo: o.modelo, version: o.version, combustible: o.combustible, caja_cambios: 'AUTOMÁTICO',
      potencia_cv: 130, potencia_kw: 96, cilindrada_cc: 1490, color: 'BLANCO', anio: String(o.anio), fecha_matriculacion: `${o.anio}-03-01`,
      km: o.km, matricula: o.matricula, bastidor: o.bastidor, segmento: 'SUV', codigo_jato: '', enlace: '',
      pvp: o.pvp, precio_final: o.precio_final, cuotas, fotos: [{ label: 'Frontal', url: foto }], estado: 'activo', proveedor: 'Ayvens',
      fichero: 'demo-manual.csv', primera_carga: iso(-10), ultima_carga: iso(-1), retirado_en: null, demo_manual: true,
    });
  }
}

// ---------- ejecución ----------

async function main() {
  console.log(`Base de datos: ${baseDatos} · Modo: ${modo.toUpperCase()}${modo === 'simular' ? ' (no se escribe nada)' : ''}`);
  if (modo !== 'borrar') await comprobarColisiones();
  await borrarTodo();
  if (modo === 'borrar') { console.log('\nHecho: datos de demostración borrados.'); return; }
  await crearUsuarios();
  await crearCoches();
  await crearTasaciones();
  await crearLogistica();
  await crearPolizas();
  await crearRenting();
  console.log(`\n${escribir ? 'Hecho' : 'Simulación terminada'}: ${plan.length} acciones.${escribir ? '' : ' Para ejecutarlo: --ejecutar'}`);
}

main().then(() => process.exit(0)).catch((e) => { console.error('ERROR:', e?.message || e); process.exit(1); });
