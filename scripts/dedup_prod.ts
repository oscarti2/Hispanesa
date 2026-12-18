import fs from "fs";
import path from "path";
import admin from "firebase-admin";
import { getFirestore } from "firebase-admin/firestore";
import { initializeApp as initClientApp } from "firebase/app";
import { getAuth as getClientAuth, signInWithEmailAndPassword } from "firebase/auth";
import { getFirestore as getClientFirestore, collection, getDocs, deleteDoc, doc } from "firebase/firestore";

const TARGET_DB = process.env.TARGET_DB || "baffer-main";
const EXECUTE_DELETE = process.argv.includes("--delete");

console.log(`[DEDUP] Starting deduplication check for database: ${TARGET_DB}`);
console.log(`[DEDUP] Mode: ${EXECUTE_DELETE ? "EXECUTE DELETE" : "DRY RUN (pass --delete to actually remove duplicates)"}`);

async function run() {
  let db: any = null;
  let useAdmin = false;

  // 1. Try Admin SDK
  try {
    const serviceAccountPath = path.join(process.cwd(), 'firebase-service-account.json');
    if (fs.existsSync(serviceAccountPath)) {
      const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
      if (serviceAccount.private_key && serviceAccount.private_key.includes('\r')) {
        serviceAccount.private_key = serviceAccount.private_key.split('\r').join('\n');
      }
      if (!admin.apps.length) {
        admin.initializeApp({
          credential: admin.credential.cert(serviceAccount)
        });
      }
      db = getFirestore(admin.app(), TARGET_DB);
      useAdmin = true;
      console.log("[DEDUP] Connected using Firebase Admin SDK");
    }
  } catch (e: any) {
    console.warn("[DEDUP] Admin SDK init failed, falling back to client SDK:", e.message);
  }

  // 2. Fallback to Client SDK
  if (!db) {
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) {
      throw new Error("No firebase-applet-config.json found!");
    }
    const fbConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const clientApp = initClientApp(fbConfig, "dedup-client-app-" + Date.now());
    const auth = getClientAuth(clientApp);
    try {
      const adminEmail = process.env.ADMIN_FALLBACK_EMAIL || 'admin@bafer.local';
      const adminPassword = process.env.ADMIN_FALLBACK_PASSWORD;
      if (!adminPassword) {
        throw new Error("Missing ADMIN_FALLBACK_PASSWORD environment variable");
      }
      await signInWithEmailAndPassword(auth, adminEmail, adminPassword);
      console.log(`[DEDUP] Authenticated via Client SDK as ${adminEmail}`);
    } catch (authErr: any) {
      console.warn("[DEDUP] Client auth failed:", authErr.message);
    }
    db = getClientFirestore(clientApp, TARGET_DB);
  }

  console.log("[DEDUP] Fetching all appraisals...");
  let docsList: Array<{ id: string; data: any }> = [];

  if (useAdmin) {
    const snapshot = await db.collection("appraisals").get();
    docsList = snapshot.docs.map((d: any) => ({ id: d.id, data: d.data() }));
  } else {
    const snapshot = await getDocs(collection(db, "appraisals"));
    docsList = snapshot.docs.map((d: any) => ({ id: d.id, data: d.data() }));
  }

  console.log(`[DEDUP] Total appraisals loaded: ${docsList.length}`);

  function getTimestampMillis(val: any): number {
    if (!val) return 0;
    if (typeof val === 'number') return val;
    if (val instanceof Date) return val.getTime();
    if (typeof val.toMillis === 'function') return val.toMillis();
    if (val.seconds !== undefined) return val.seconds * 1000;
    if (val._seconds !== undefined) return val._seconds * 1000;
    const d = new Date(val);
    return isNaN(d.getTime()) ? 0 : d.getTime();
  }

  function compareForKeep(a: any, b: any): number {
    // 1. Prefer non-ALD over ALD (never delete manual appraisals in favor of feed imports)
    const aIsAld = a.data.car_type === 'ALD';
    const bIsAld = b.data.car_type === 'ALD';
    if (!aIsAld && bIsAld) return -1; // keep a
    if (aIsAld && !bIsAld) return 1;  // keep b

    // 2. Prefer active (not vendido) over vendido
    const aIsVendido = a.data.status === 'vendido';
    const bIsVendido = b.data.status === 'vendido';
    if (!aIsVendido && bIsVendido) return -1;
    if (aIsVendido && !bIsVendido) return 1;

    // 3. Prefer newer timestamp
    const timeA = getTimestampMillis(a.data.updated_at || a.data.created_at);
    const timeB = getTimestampMillis(b.data.updated_at || b.data.created_at);
    return timeB - timeA; // descending (newest first)
  }

  // Map by Plate and VIN
  const byPlate = new Map<string, Array<{ id: string; data: any }>>();
  const byVin = new Map<string, Array<{ id: string; data: any }>>();

  for (const item of docsList) {
    const plate = item.data.plate ? String(item.data.plate).trim().toUpperCase() : "";
    const vin = item.data.vin ? String(item.data.vin).trim().toUpperCase() : (item.data.car_features?.vin ? String(item.data.car_features.vin).trim().toUpperCase() : "");

    if (plate && plate !== "N/A" && plate !== "SIN MATRICULA" && plate.length >= 4) {
      if (!byPlate.has(plate)) byPlate.set(plate, []);
      byPlate.get(plate)!.push(item);
    }

    if (vin && vin !== "N/A" && vin.length >= 6) {
      if (!byVin.has(vin)) byVin.set(vin, []);
      byVin.get(vin)!.push(item);
    }
  }

  const toDelete = new Set<string>();
  let duplicateGroupsCount = 0;

  // Process Plate duplicates
  for (const [plate, items] of byPlate.entries()) {
    if (items.length > 1) {
      duplicateGroupsCount++;
      console.log(`\n--- [DUPLICATE PLATE] Plate: ${plate} (${items.length} records) ---`);
      
      items.sort(compareForKeep);

      // Keep the first (best), delete the rest
      const keep = items[0];
      const keepDate = new Date(getTimestampMillis(keep.data.updated_at || keep.data.created_at)).toISOString();
      console.log(`  KEEP -> ID: ${keep.id} | Type: ${keep.data.car_type} | Status: ${keep.data.status} | Date: ${keepDate} | Brand/Model: ${keep.data.brand_model}`);
      
      for (let i = 1; i < items.length; i++) {
        const remove = items[i];
        const removeDate = new Date(getTimestampMillis(remove.data.updated_at || remove.data.created_at)).toISOString();
        console.log(`  DELETE -> ID: ${remove.id} | Type: ${remove.data.car_type} | Status: ${remove.data.status} | Date: ${removeDate} | Brand/Model: ${remove.data.brand_model}`);
        toDelete.add(remove.id);
      }
    }
  }

  // Process VIN duplicates
  for (const [vin, items] of byVin.entries()) {
    if (items.length > 1) {
      const remainingItems = items.filter(i => !toDelete.has(i.id));
      if (remainingItems.length > 1) {
        duplicateGroupsCount++;
        console.log(`\n--- [DUPLICATE VIN] VIN: ${vin} (${remainingItems.length} records) ---`);
        
        remainingItems.sort(compareForKeep);

        const keep = remainingItems[0];
        const keepDate = new Date(getTimestampMillis(keep.data.updated_at || keep.data.created_at)).toISOString();
        console.log(`  KEEP -> ID: ${keep.id} | Type: ${keep.data.car_type} | Status: ${keep.data.status} | Date: ${keepDate} | Brand/Model: ${keep.data.brand_model}`);
        
        for (let i = 1; i < remainingItems.length; i++) {
          const remove = remainingItems[i];
          const removeDate = new Date(getTimestampMillis(remove.data.updated_at || remove.data.created_at)).toISOString();
          console.log(`  DELETE -> ID: ${remove.id} | Type: ${remove.data.car_type} | Status: ${remove.data.status} | Date: ${removeDate} | Brand/Model: ${remove.data.brand_model}`);
          toDelete.add(remove.id);
        }
      }
    }
  }

  console.log(`\n======================================================`);
  console.log(`Summary: Found ${duplicateGroupsCount} duplicate groups.`);
  console.log(`Total duplicate documents marked for deletion: ${toDelete.size}`);
  console.log(`======================================================`);

  if (toDelete.size > 0 && EXECUTE_DELETE) {
    console.log(`\n[DEDUP] Executing deletion of ${toDelete.size} documents from ${TARGET_DB}...`);
    let deletedCount = 0;
    for (const docId of toDelete) {
      try {
        if (useAdmin) {
          await db.collection("appraisals").doc(docId).delete();
        } else {
          await deleteDoc(doc(db, "appraisals", docId));
        }
        deletedCount++;
        console.log(`  [OK] Deleted doc: ${docId}`);
      } catch (err: any) {
        console.error(`  [ERROR] Failed to delete doc ${docId}:`, err.message);
      }
    }
    console.log(`\n[DEDUP] Deletion complete. Successfully deleted ${deletedCount} of ${toDelete.size} documents.`);
  } else if (toDelete.size > 0) {
    console.log(`\n[DEDUP] To actually delete these documents, run the script with --delete flag.`);
  } else {
    console.log(`\n[DEDUP] No duplicates found! Database is clean.`);
  }
  
  process.exit(0);
}

run().catch(err => {
  console.error("[DEDUP] Fatal error:", err);
  process.exit(1);
});
