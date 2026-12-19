import fs from 'fs';
import path from 'path';
import admin from 'firebase-admin';
import { BASE_DATOS_HISPANESA } from '../../config/entornoHispanesa';
import { getFirestore } from 'firebase-admin/firestore';
import { initializeApp as initClientApp, getApps } from 'firebase/app';
import { getAuth as getClientAuth } from 'firebase/auth';
import {
  getFirestore as getClientFirestore,
  doc as clientDoc,
  updateDoc as clientUpdateDoc,
  collection as clientCollection,
  getDocs as clientGetDocs,
  query as clientQuery,
  where as clientWhere,
  serverTimestamp as clientServerTimestamp,
} from 'firebase/firestore';

export interface PortalBackfillDeps {
  getUseAdminSdk: () => boolean;
  esPermisoDenegado: (err: any) => boolean;
  signInFallbackAdmin: (clientAuth: any, allowCreate?: boolean) => Promise<any>;
}

const configuredBackfillDbs = new WeakSet<object>();
function getAdminFirestoreRest(targetDbId: string) {
  const db: any = getFirestore(admin.apps.length ? admin.app() : admin.initializeApp(), targetDbId);
  if (db && typeof db === 'object' && !configuredBackfillDbs.has(db)) {
    configuredBackfillDbs.add(db);
    if (typeof db.settings === 'function') {
      try {
        db.settings({ preferRest: true });
      } catch {
        // Already configured
      }
    }
  }
  return db;
}

export function createPortalBackfillJobs(deps: PortalBackfillDeps) {
  const { esPermisoDenegado, signInFallbackAdmin } = deps;

async function backfillReservedPortalStatusForDb(targetDbId: string): Promise<{ dbId: string; updated: number; error?: string }> {
  console.log(`[Migration] Checking for appraisals with portal_status == 'Reservado' in database: ${targetDbId}...`);
  let updatedCount = 0;

  // 1. Try with Admin SDK if active
  if (deps.getUseAdminSdk()) {
    try {
      const adminDb = getAdminFirestoreRest(targetDbId);
      const seenIds = new Set<string>();
      for (const colName of ["vehicles", "appraisals"] as const) {
        let snap: any = { docs: [] };
        try {
          const colRef = adminDb.collection(colName);
          if (colRef && typeof colRef.where === 'function') {
            snap = await colRef.where("portal_status", "==", "Reservado").get();
          }
        } catch (colErr: any) {
          if (colName === "appraisals") throw colErr;
          continue;
        }
        console.log(`[Migration] Found ${snap.docs.length} ${colName} with portal_status == 'Reservado' in ${targetDbId} (Admin SDK)`);
        for (const docSnap of snap.docs) {
          const key = `${colName}:${docSnap.id}`;
          if (seenIds.has(key)) continue;
          seenIds.add(key);
          await docSnap.ref.update({
            portal_status: "No Visible",
            estado_venta: "Reservado",
            is_reserved: true,
            updated_at: new Date()
          });
          updatedCount++;
        }
      }
      return { dbId: targetDbId, updated: updatedCount };
    } catch (adminErr: any) {
      if (esPermisoDenegado(adminErr)) {
        console.warn(`[Migration] Admin SDK permission denied for ${targetDbId}.`);
        if (!process.env.ADMIN_FALLBACK_PASSWORD) {
          return { dbId: targetDbId, updated: 0, error: adminErr.message };
        }
      } else {
        console.error(`[Migration] Error in Admin SDK for ${targetDbId}:`, adminErr);
        return { dbId: targetDbId, updated: updatedCount, error: adminErr.message };
      }
    }
  }

  // 2. Client SDK fallback
  try {
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) {
      return { dbId: targetDbId, updated: 0, error: "No firebase-applet-config.json found" };
    }
    const fbConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const appName = `client-backfill-${targetDbId}`;
    const clientApp = getApps().find(a => a.name === appName) || initClientApp(fbConfig, appName);
    const clientAuth = getClientAuth(clientApp);
    if (!clientAuth.currentUser) {
      await signInFallbackAdmin(clientAuth, true);
    }
    const cDb = getClientFirestore(clientApp, targetDbId);
    const q = clientQuery(clientCollection(cDb, 'vehicles'), clientWhere('portal_status', '==', 'Reservado'));
    const snap = await clientGetDocs(q);
    console.log(`[Migration] Found ${snap.docs.length} vehicles with portal_status == 'Reservado' in ${targetDbId} (Client SDK)`);
    for (const d of snap.docs) {
      await clientUpdateDoc(clientDoc(cDb, 'vehicles', d.id), {
        portal_status: 'No Visible',
        estado_venta: 'Reservado',
        is_reserved: true,
        updated_at: clientServerTimestamp()
      });
      updatedCount++;
    }
    return { dbId: targetDbId, updated: updatedCount };
  } catch (err: any) {
    console.error(`[Migration] Failed client SDK backfill for ${targetDbId}:`, err);
    return { dbId: targetDbId, updated: updatedCount, error: err.message };
  }
}

async function backfillReservedPortalStatus(targetDbs?: string[]) {
  const dbsToBackfill = targetDbs && targetDbs.length > 0
    ? targetDbs
    : [BASE_DATOS_HISPANESA];
  const results = [];
  for (const dbId of dbsToBackfill) {
    const res = await backfillReservedPortalStatusForDb(dbId);
    results.push(res);
  }
  return results;
}

async function backfillSoldVehiclesPortalStatusForDb(targetDbId: string): Promise<{ dbId: string; updated: number; error?: string }> {
  console.log(`[Migration] Checking for sold appraisals in database: ${targetDbId}...`);
  let updatedCount = 0;

  // 1. Try with Admin SDK if active
  if (deps.getUseAdminSdk()) {
    try {
      const adminDb = getAdminFirestoreRest(targetDbId);
      for (const colName of ["vehicles", "appraisals"] as const) {
        let snap: any = { docs: [] };
        try {
          const colRef = adminDb.collection(colName);
          if (colRef && typeof colRef.get === 'function') {
            snap = await colRef.get();
          }
        } catch (colErr: any) {
          if (colName === "appraisals") throw colErr;
          continue;
        }
        for (const docSnap of snap.docs) {
          const data = docSnap.data() || {};
          const status = String(data.status || '').trim().toLowerCase();
          const estadoVenta = String(data.estado_venta || '').trim().toLowerCase();
          const isSold = status === 'vendido' || estadoVenta === 'vendido' || data.vendido === true;
          if (!isSold) continue;

          const rawPortalStatus = String(data.portal_status || '').trim();
          const rawEstadoPortales = String(data.estado_portales || '').trim();
          const publishInPortals = data.publish_in_portals;

          if (rawPortalStatus !== 'No Visible' || rawEstadoPortales !== 'No Visible' || publishInPortals === true) {
            await docSnap.ref.update({
              portal_status: "No Visible",
              estado_portales: "No Visible",
              publish_in_portals: false,
              updated_at: new Date()
            });
            updatedCount++;
          }
        }
      }
      return { dbId: targetDbId, updated: updatedCount };
    } catch (adminErr: any) {
      if (esPermisoDenegado(adminErr)) {
        console.warn(`[Migration] Admin SDK permission denied for ${targetDbId}.`);
        if (!process.env.ADMIN_FALLBACK_PASSWORD) {
          return { dbId: targetDbId, updated: 0, error: adminErr.message };
        }
      } else {
        console.error(`[Migration] Error in Admin SDK for ${targetDbId}:`, adminErr);
        return { dbId: targetDbId, updated: updatedCount, error: adminErr.message };
      }
    }
  }

  // 2. Client SDK fallback
  try {
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) {
      return { dbId: targetDbId, updated: 0, error: "No firebase-applet-config.json found" };
    }
    const fbConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const appName = `client-backfill-sold-${targetDbId}`;
    const clientApp = getApps().find(a => a.name === appName) || initClientApp(fbConfig, appName);
    const clientAuth = getClientAuth(clientApp);
    if (!clientAuth.currentUser) {
      await signInFallbackAdmin(clientAuth, true);
    }
    const cDb = getClientFirestore(clientApp, targetDbId);
    const snap = await clientGetDocs(clientCollection(cDb, 'vehicles'));
    for (const d of snap.docs) {
      const data = d.data() || {};
      const status = String(data.status || '').trim().toLowerCase();
      const estadoVenta = String(data.estado_venta || '').trim().toLowerCase();
      const isSold = status === 'vendido' || estadoVenta === 'vendido' || data.vendido === true;
      if (!isSold) continue;

      const rawPortalStatus = String(data.portal_status || '').trim();
      const rawEstadoPortales = String(data.estado_portales || '').trim();
      const publishInPortals = data.publish_in_portals;

      if (rawPortalStatus !== 'No Visible' || rawEstadoPortales !== 'No Visible' || publishInPortals === true) {
        await clientUpdateDoc(clientDoc(cDb, 'vehicles', d.id), {
          portal_status: 'No Visible',
          estado_portales: 'No Visible',
          publish_in_portals: false,
          updated_at: clientServerTimestamp()
        });
        updatedCount++;
      }
    }
    return { dbId: targetDbId, updated: updatedCount };
  } catch (err: any) {
    console.error(`[Migration] Failed client SDK sold backfill for ${targetDbId}:`, err);
    return { dbId: targetDbId, updated: updatedCount, error: err.message };
  }
}

async function backfillSoldVehiclesPortalStatus(targetDbs?: string[]) {
  const dbsToBackfill = targetDbs && targetDbs.length > 0
    ? targetDbs
    : [BASE_DATOS_HISPANESA];
  const results = [];
  for (const dbId of dbsToBackfill) {
    const res = await backfillSoldVehiclesPortalStatusForDb(dbId);
    results.push(res);
  }
  return results;
}

  return {
    backfillReservedPortalStatusForDb,
    backfillReservedPortalStatus,
    backfillSoldVehiclesPortalStatusForDb,
    backfillSoldVehiclesPortalStatus,
  };
}
