/**
 * Pasa a viajes las órdenes de transporte que ya tenían transporte asignado antes de que existieran
 * los viajes: a cada una se le crea un viaje de un solo coche (V-AAAA-NNNN) con su origen, destino,
 * día y transportista, y se anota en su historial. Las solicitadas y las canceladas no se tocan.
 *
 * Por defecto solo simula (no escribe). Uso:
 *   npx tsx scripts/logistica/migrar-viajes.ts                 → simula en la base configurada
 *   npx tsx scripts/logistica/migrar-viajes.ts --ejecutar      → escribe
 * En «baffer-main» además hace falta --produccion (lo lanza quien despliega, después de desplegar).
 * Se puede repetir: las órdenes que ya tienen viaje se saltan.
 */
import admin from 'firebase-admin';
import { getFirestore } from 'firebase-admin/firestore';
import * as fs from 'fs';
import * as path from 'path';
import { COLECCION_ORDENES_TRANSPORTE, COLECCION_HISTORIAL_ORDENES, diaEnEspana, msDeFecha } from '../../src/lib/logistica';
import { COLECCION_CONTADORES, COLECCION_VIAJES, idContadorViajes, numeroViaje } from '../../src/lib/viajes';

const RAIZ = process.cwd();
const ejecutar = process.argv.includes('--ejecutar');
const produccion = process.argv.includes('--produccion');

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
const baseDatos: string = process.env.FIRESTORE_DATABASE_ID || env.FIRESTORE_DATABASE_ID || config.firestoreDatabaseId;

if (baseDatos === 'baffer-main' && !produccion) {
  console.error('ABORTADO: la base configurada es «baffer-main». Para producción hay que añadir --produccion.');
  process.exit(1);
}

admin.initializeApp({ projectId: config.projectId });
const db = getFirestore(admin.app(), baseDatos);

async function main() {
  console.log(`Base: ${baseDatos} · ${ejecutar ? 'EJECUTAR' : 'simulación (no escribe)'}`);
  const snaps = await Promise.all(['asignado', 'recibido'].map((e) => db.collection(COLECCION_ORDENES_TRANSPORTE).where('estado', '==', e).get()));
  const ordenes = snaps.flatMap((s) => s.docs)
    .filter((d) => !d.data().viaje_id && d.data().transportista_id && d.data().dia_transporte)
    .sort((a, b) => (msDeFecha(a.data().fecha_asignacion) ?? 0) - (msDeFecha(b.data().fecha_asignacion) ?? 0));
  console.log(`Órdenes asignadas o recibidas sin viaje: ${ordenes.length}`);
  const ahora = new Date();
  const anio = Number(diaEnEspana(ahora.getTime()).slice(0, 4));
  for (const doc of ordenes) {
    const o = doc.data();
    if (!ejecutar) {
      console.log(`  · ${o.matricula} (${o.estado}): ${o.ubicacion_origen || 'sin ubicación'} → ${o.ubicacion_destino}, ${o.transportista_nombre}`);
      continue;
    }
    const numero = await db.runTransaction(async (tx) => {
      const actual = await tx.get(doc.ref);
      if (actual.data()?.viaje_id) return null; // ya migrada
      const cRef = db.collection(COLECCION_CONTADORES).doc(idContadorViajes(anio));
      const c = await tx.get(cRef);
      const secuencia = (c.exists ? Number(c.data()?.ultimo || 0) : 0) + 1;
      const num = numeroViaje(anio, secuencia);
      const vRef = db.collection(COLECCION_VIAJES).doc();
      tx.set(cRef, { ultimo: secuencia, actualizado_en: ahora });
      tx.set(vRef, {
        numero: num,
        origen: o.ubicacion_origen || 'SIN UBICACIÓN',
        destino: o.ubicacion_destino,
        fecha: o.dia_transporte,
        transportista_id: o.transportista_id,
        transportista_nombre: o.transportista_nombre || '',
        capacidad: null,
        anulado: false,
        creado_por_uid: o.asignado_por_uid || 'migracion',
        creado_por_nombre: o.asignado_por_nombre || 'Migración a viajes',
        creado_en: ahora,
      });
      tx.update(doc.ref, { viaje_id: vRef.id, viaje_numero: num });
      tx.set(db.collection(COLECCION_HISTORIAL_ORDENES).doc(), {
        orden_id: doc.id, uid: 'migracion', nombre: 'Migración a viajes', fecha: ahora, accion: 'viaje_cambiado',
        cambios: [{ campo: 'viaje_numero', anterior: null, nuevo: num }],
      });
      return num;
    });
    console.log(`  ✓ ${o.matricula} → ${numero ?? '(ya tenía viaje)'}`);
  }
  console.log('Hecho.');
}

main().catch((e) => { console.error(e); process.exit(1); });
