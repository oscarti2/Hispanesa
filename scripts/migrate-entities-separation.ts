/**
 * Migración idempotente de separación física de entidades en Firestore:
 *   - `appraisals`      -> Tasaciones puras (las compradas conservan `vehicle_id` enlazado)
 *   - `vehicles`        -> Vehículos de Compras, Stock propio, Demos, Vendidos y Ayvens/ALD (mismo doc.id!)
 *   - `renting_ofertas` -> Única fuente de Renting (elimina duplicados legacy `car_type == 'RENTING'` de `appraisals`)
 *
 * Modos de ejecución:
 *   npx tsx scripts/migrate-entities-separation.ts --env=test --dry-run
 *   npx tsx scripts/migrate-entities-separation.ts --env=test --apply
 *   npx tsx scripts/migrate-entities-separation.ts --env=test --verify
 *
 * IMPORTANTE: Requiere `--confirm-prod` adicional para `--apply` sobre `--env=prod` (`baffer-main`).
 */
import dotenv from 'dotenv';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import {
  buildCleanAppraisalDoc,
  buildVehicleDocFromAppraisal,
  classifyLegacyDoc,
  COLLECTION_APPRAISALS,
  COLLECTION_RENTING,
  COLLECTION_VEHICLES,
} from '../src/lib/entityModel';

dotenv.config();

function getDb(dbId: string): Firestore {
  const raw = process.env.VERTEX_CREDENTIALS_JSON;
  if (!raw) throw new Error('VERTEX_CREDENTIALS_JSON no está definida en .env');
  const creds = JSON.parse(raw);
  const appName = `migrate-entities-${dbId}`;
  const app = getApps().find((a) => a.name === appName) || initializeApp({ credential: cert(creds), projectId: creds.project_id }, appName);
  return getFirestore(app, dbId);
}

async function commitInBatches(
  db: Firestore,
  ops: Array<(batch: FirebaseFirestore.WriteBatch) => void>,
  label: string
) {
  const CHUNK = 200; // cada item puede hacer hasta 2 ops (400 < límite de 500 ops/batch de Firestore)
  let done = 0;
  for (let i = 0; i < ops.length; i += CHUNK) {
    const slice = ops.slice(i, i + CHUNK);
    const batch = db.batch();
    for (const op of slice) op(batch);
    await batch.commit();
    done += slice.length;
    console.log(`[${label}] ${done}/${ops.length} operaciones confirmadas...`);
  }
}

async function runPlanOrApply(db: Firestore, dbId: string, apply: boolean) {
  console.log(`\n=== ${apply ? 'APPLY' : 'DRY-RUN'} SEPARACIÓN DE ENTIDADES EN "${dbId}" ===`);

  const [appraisalsSnap, vehiclesSnap, rentingSnap] = await Promise.all([
    db.collection(COLLECTION_APPRAISALS).get(),
    db.collection(COLLECTION_VEHICLES).get(),
    db.collection(COLLECTION_RENTING).get(),
  ]);

  console.log(
    `Estado inicial -> appraisals: ${appraisalsSnap.size} | vehicles: ${vehiclesSnap.size} | renting_ofertas: ${rentingSnap.size}`
  );

  const counts = {
    alreadyMigratedTasacion: 0,
    tasacion: 0,
    vehiculo: 0,
    both: 0,
    renting: 0,
  };

  const existingVehicleIds = new Set(vehiclesSnap.docs.map((d) => d.id));
  const ops: Array<(batch: FirebaseFirestore.WriteBatch) => void> = [];

  for (const docSnap of appraisalsSnap.docs) {
    const data = docSnap.data() || {};
    const id = docSnap.id;

    // Si ya está migrado como tasación limpia (y si es comprada ya existe en `vehicles`), saltar idempotentemente
    if (
      data.entity_type === 'tasacion' &&
      data.car_type === 'TASACION' &&
      (!data.bought || (data.vehicle_id && existingVehicleIds.has(data.vehicle_id)))
    ) {
      counts.alreadyMigratedTasacion++;
      continue;
    }

    const kind = classifyLegacyDoc(id, data);

    if (kind === 'renting') {
      counts.renting++;
      ops.push((batch) => {
        batch.delete(db.collection(COLLECTION_APPRAISALS).doc(id));
      });
      continue;
    }

    if (kind === 'vehiculo') {
      counts.vehiculo++;
      const cleanVehicle = { ...data, entity_type: 'vehiculo' };
      delete (cleanVehicle as any)._collection;
      delete (cleanVehicle as any)._isSummary;
      if (!['COMPRA', 'DEMO', 'COMPRA_EXTERNA', 'ALD'].includes(String(cleanVehicle.car_type || '').toUpperCase())) {
        cleanVehicle.car_type = 'COMPRA';
      }
      const isSold =
        String(cleanVehicle.status || '').toLowerCase() === 'vendido' ||
        String(cleanVehicle.estado_venta || '').toLowerCase() === 'vendido' ||
        cleanVehicle.vendido === true;
      cleanVehicle.status = isSold ? 'vendido' : 'comprado';
      cleanVehicle.bought = true;

      ops.push((batch) => {
        batch.set(db.collection(COLLECTION_VEHICLES).doc(id), cleanVehicle, { merge: true });
        batch.delete(db.collection(COLLECTION_APPRAISALS).doc(id));
      });
      continue;
    }

    if (kind === 'both') {
      counts.both++;
      const vehicleDoc = buildVehicleDocFromAppraisal(id, data);
      const cleanAppraisal = buildCleanAppraisalDoc(id, data, id);
      ops.push((batch) => {
        batch.set(db.collection(COLLECTION_VEHICLES).doc(id), vehicleDoc, { merge: true });
        batch.set(db.collection(COLLECTION_APPRAISALS).doc(id), cleanAppraisal, { merge: false });
      });
      continue;
    }

    // Pure tasación
    counts.tasacion++;
    const cleanAppraisal = buildCleanAppraisalDoc(id, data, null);
    ops.push((batch) => {
      batch.set(db.collection(COLLECTION_APPRAISALS).doc(id), cleanAppraisal, { merge: true });
    });
  }

  console.log('Resumen de clasificación:', JSON.stringify(counts, null, 2));
  console.log(`Total operaciones de escritura/borrado planificadas: ${ops.length}`);

  if (counts.renting > 0 && rentingSnap.size === 0) {
    throw new Error(
      `ABORTADO: hay ${counts.renting} docs de renting en appraisals pero renting_ofertas está vacía. Ejecuta una sincronización de renting antes de migrar.`
    );
  }

  if (!apply) {
    console.log('[DRY-RUN] Ningún documento fue modificado. Usa --apply para ejecutar.');
    return;
  }

  await commitInBatches(db, ops, `MIGRATE:${dbId}`);
  console.log(`[APPLY] Migración completada en "${dbId}".`);
}

async function runVerify(db: Firestore, dbId: string) {
  console.log(`\n=== VERIFY INTEGRIDAD EN "${dbId}" ===`);
  const [appraisalsSnap, vehiclesSnap, rentingSnap, polizasSnap, asignacionesSnap, financiacionSnap] = await Promise.all([
    db.collection(COLLECTION_APPRAISALS).get(),
    db.collection(COLLECTION_VEHICLES).get(),
    db.collection(COLLECTION_RENTING).get(),
    db.collection('polizas').get(),
    db.collection('asignaciones_poliza').get(),
    db.collection('polizas_financiacion').get(),
  ]);

  const vehicleIds = new Set(vehiclesSnap.docs.map((d) => d.id));
  const appraisalIds = new Set(appraisalsSnap.docs.map((d) => d.id));

  let strayRentingInAppraisals = 0;
  let strayAldInAppraisals = 0;
  let missingEntityInAppraisals = 0;
  let brokenBoughtLink = 0;
  let boughtAppraisalsCount = 0;

  for (const doc of appraisalsSnap.docs) {
    const d = doc.data() || {};
    if (d.car_type === 'RENTING' || d.source === 'renting_gmail') strayRentingInAppraisals++;
    if (d.car_type === 'ALD') strayAldInAppraisals++;
    if (d.entity_type !== 'tasacion') missingEntityInAppraisals++;
    if (d.bought === true || d.vehicle_id) {
      boughtAppraisalsCount++;
      if (!d.vehicle_id || !vehicleIds.has(d.vehicle_id)) brokenBoughtLink++;
    }
  }

  let badTypeInVehicles = 0;
  let missingEntityInVehicles = 0;
  let ayvensInVehicles = 0;
  let ownInVehicles = 0;
  let soldInVehicles = 0;

  for (const doc of vehiclesSnap.docs) {
    const d = doc.data() || {};
    if (d.entity_type !== 'vehiculo') missingEntityInVehicles++;
    if (d.car_type === 'TASACION' || d.car_type === 'RENTING') badTypeInVehicles++;
    if (d.car_type === 'ALD') ayvensInVehicles++;
    else ownInVehicles++;
    if (d.status === 'vendido' || d.vendido === true || String(d.estado_venta || '').toLowerCase() === 'vendido') {
      soldInVehicles++;
    }
  }

  const checkFk = (snap: FirebaseFirestore.QuerySnapshot, getId: (d: any) => string | undefined) => {
    let total = 0;
    let resolvedInVehicles = 0;
    let unresolvedIds: string[] = [];
    for (const doc of snap.docs) {
      const vid = getId(doc.data());
      if (!vid) continue;
      total++;
      if (vehicleIds.has(vid)) resolvedInVehicles++;
      else unresolvedIds.push(vid);
    }
    return { total, resolvedInVehicles, unresolvedIds };
  };

  const fkPolizas = checkFk(polizasSnap, (d) => d?.vehiculo_actual?.vehiculo_id);
  const fkAsignaciones = checkFk(asignacionesSnap, (d) => d?.vehiculo_id);
  const fkFinanciacion = checkFk(financiacionSnap, (d) => d?.vehiculo_id);

  console.log(JSON.stringify({
    dbId,
    collections: {
      appraisals: appraisalsSnap.size,
      boughtAppraisalsLinkedToVehicles: boughtAppraisalsCount,
      vehicles: vehiclesSnap.size,
      vehiclesOwn: ownInVehicles,
      vehiclesAyvens: ayvensInVehicles,
      vehiclesSold: soldInVehicles,
      renting_ofertas: rentingSnap.size,
    },
    invariants: {
      strayRentingInAppraisals,
      strayAldInAppraisals,
      missingEntityInAppraisals,
      brokenBoughtLink,
      badTypeInVehicles,
      missingEntityInVehicles,
    },
    foreignKeys: {
      polizas: fkPolizas,
      asignaciones_poliza: fkAsignaciones,
      polizas_financiacion: fkFinanciacion,
    },
    overlapSameIdCount: [...appraisalIds].filter((id) => vehicleIds.has(id)).length,
  }, null, 2));

  const errors: string[] = [];
  if (strayRentingInAppraisals > 0) errors.push(`Quedan ${strayRentingInAppraisals} RENTING en appraisals`);
  if (strayAldInAppraisals > 0) errors.push(`Quedan ${strayAldInAppraisals} ALD en appraisals`);
  if (missingEntityInAppraisals > 0) errors.push(`${missingEntityInAppraisals} appraisals sin entity_type='tasacion'`);
  if (brokenBoughtLink > 0) errors.push(`${brokenBoughtLink} tasaciones compradas sin enlace válido en vehicles`);
  if (badTypeInVehicles > 0) errors.push(`${badTypeInVehicles} vehicles con car_type TASACION/RENTING`);
  if (missingEntityInVehicles > 0) errors.push(`${missingEntityInVehicles} vehicles sin entity_type='vehiculo'`);

  if (errors.length > 0) {
    console.error('[VERIFY FAILED]:', errors);
    process.exit(1);
  }
  console.log(`[VERIFY OK] Todas las invariantes de separación cumplen 100% en "${dbId}".`);
}

async function main() {
  const args = process.argv.slice(2);
  const envArg = args.find((a) => a.startsWith('--env='))?.slice('--env='.length) || 'test';
  const dbId = envArg === 'prod' ? 'baffer-main' : 'baffer-test';
  const apply = args.includes('--apply');
  const verifyOnly = args.includes('--verify');
  const confirmProd = args.includes('--confirm-prod');

  if (envArg === 'prod' && apply && !confirmProd) {
    throw new Error('Para ejecutar --apply en producción (`baffer-main`) debes añadir explícitamente --confirm-prod.');
  }

  const db = getDb(dbId);
  if (verifyOnly) {
    await runVerify(db, dbId);
    return;
  }

  await runPlanOrApply(db, dbId, apply);
  if (apply) {
    await runVerify(db, dbId);
  }
}

main().catch((err) => {
  console.error('[MIGRATE ERROR]', err?.message || err);
  process.exit(1);
});
