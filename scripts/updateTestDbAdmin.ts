import admin from 'firebase-admin';
import { getFirestore } from 'firebase-admin/firestore';
import * as fs from 'fs';
import * as path from 'path';

function normalizeDealership(name: string): string {
  if (!name || typeof name !== 'string') return name;
  const clean = name.trim().replace(/\s+/g, ' ');
  if (!clean) return '';

  return clean
    .split(' ')
    .map(word => {
      const lower = word.toLowerCase();
      if (lower === 'ald') return 'ALD';
      if (lower === 'sl' || lower === 's.l.' || lower === 's.l') return 'S.L.';
      if (lower === 'sa' || lower === 's.a.' || lower === 's.a') return 'S.A.';
      if (lower === 'de' || lower === 'del' || lower === 'la' || lower === 'las' || lower === 'los' || lower === 'en' || lower === 'y') {
        return lower;
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

async function run() {
  const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
  let projectId = 'ai-studio-applet-webapp-cdd3a';
  if (fs.existsSync(configPath)) {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (config.projectId) projectId = config.projectId;
  }

  if (!admin.apps.length) {
    admin.initializeApp({ projectId });
  }

  const databaseId = 'baffer-test';
  console.log(`Connecting to Firestore admin with projectId: ${projectId}, databaseId: ${databaseId}...`);
  const db = getFirestore(admin.app(), databaseId);

  const snapshot = await db.collection('appraisals').get();
  console.log(`Fetched ${snapshot.docs.length} appraisals from ${databaseId}.`);

  let updatedCount = 0;

  for (const doc of snapshot.docs) {
    const data = doc.data();
    const isStockVehicle =
      data.car_type === 'ALD' ||
      data.car_type === 'COMPRA' ||
      data.car_type === 'DEMO' ||
      data.car_type === 'COMPRA_EXTERNA' ||
      data.bought === true ||
      data.status === 'comprado';

    const updates: any = {};

    // 1. If it's a stock car or bought car, ensure it is visible and status is 'comprado'
    if (isStockVehicle) {
      if (data.status !== 'comprado') {
        updates.status = 'comprado';
      }
      if (data.bought !== true) {
        updates.bought = true;
      }
      if (!data.estado_venta || data.estado_venta.toLowerCase() === 'pendiente' || data.estado_venta === 'Tasado' || data.estado_venta === 'tasado' || data.estado_venta === 'Visible' || data.estado_venta === 'visible') {
        updates.estado_venta = 'En venta';
      }
      if (!data.portal_status || data.portal_status.toLowerCase() === 'pendiente') {
        updates.portal_status = 'Visible';
      }
    }

    // 2. Dealership normalization
    if (data.car_features?.store) {
      const norm = normalizeDealership(data.car_features.store);
      if (norm !== data.car_features.store) {
        updates['car_features.store'] = norm;
      }
    }

    if (data.concesionario) {
      const norm = normalizeDealership(data.concesionario);
      if (norm !== data.concesionario) {
        updates.concesionario = norm;
      }
    }

    if (data.location) {
      const norm = normalizeDealership(data.location);
      if (norm !== data.location) {
        updates.location = norm;
      }
    }

    if (data.car_features?.concesionario) {
      const norm = normalizeDealership(data.car_features.concesionario);
      if (norm !== data.car_features.concesionario) {
        updates['car_features.concesionario'] = norm;
      }
    }

    if (Object.keys(updates).length > 0) {
      console.log(`Updating doc ${doc.id} (${data.brand_model || data.plate}):`, updates);
      await doc.ref.update(updates);
      updatedCount++;
    }
  }

  console.log(`Updated ${updatedCount} appraisal documents.`);
}

run().then(() => {
  console.log('Admin migration script completed successfully.');
  process.exit(0);
}).catch(err => {
  console.error('Error during admin migration:', err);
  process.exit(1);
});
