import fs from "fs";
import path from "path";
import { initializeApp as initClientApp, getApps } from "firebase/app";
import { getAuth as getClientAuth, signInWithEmailAndPassword } from "firebase/auth";
import {
  getFirestore as getClientFirestore,
  collection,
  getDocs,
  doc,
  updateDoc
} from "firebase/firestore";

const TARGET_DBS = (process.env.TARGET_DBS || "baffer-main,baffer-test").split(",").map(s => s.trim()).filter(Boolean);
const EXECUTE = process.argv.includes("--execute");

async function fixVisibleInDb(clientApp: any, dbName: string) {
  const db = getClientFirestore(clientApp, dbName);
  console.log(`\n======================================================`);
  console.log(`[MIGRATION] Scanning database: ${dbName}`);
  console.log(`[MIGRATION] Mode: ${EXECUTE ? "EXECUTE (WRITING TO FIRESTORE)" : "DRY RUN (NO WRITES)"}`);
  console.log(`======================================================`);

  try {
    const snap = await getDocs(collection(db, "appraisals"));
    console.log(`[MIGRATION] Total documents in ${dbName}/appraisals: ${snap.docs.length}`);

    const toUpdate: Array<{ id: string; plate?: string; currentEstado: string }> = [];

    for (const d of snap.docs) {
      const data = d.data();
      const ev = (data.estado_venta || "").toString().trim();
      if (ev.toLowerCase() === "visible") {
        toUpdate.push({
          id: d.id,
          plate: data.plate || data.brand_model || "S/M",
          currentEstado: ev
        });
      }
    }

    console.log(`[MIGRATION] Found ${toUpdate.length} documents with estado_venta == "Visible" in ${dbName}.`);

    if (toUpdate.length === 0) {
      console.log(`[MIGRATION] No documents need updating in ${dbName}.`);
      return;
    }

    if (!EXECUTE) {
      console.log(`[MIGRATION] DRY RUN complete for ${dbName}. Run with --execute to commit.`);
      return;
    }

    let updatedCount = 0;
    for (const item of toUpdate) {
      try {
        const docRef = doc(db, "appraisals", item.id);
        await updateDoc(docRef, {
          estado_venta: "En venta"
        });
        updatedCount++;
        if (updatedCount % 25 === 0 || updatedCount === toUpdate.length) {
          console.log(`[MIGRATION] [${dbName}] Progress: ${updatedCount} / ${toUpdate.length} updated to "En venta".`);
        }
      } catch (err: any) {
        console.error(`[MIGRATION] [${dbName}] Error updating doc ${item.id} (${item.plate}):`, err.message);
      }
    }

    console.log(`[MIGRATION] Successfully updated ${updatedCount} documents in ${dbName} to estado_venta: "En venta".`);
  } catch (err: any) {
    console.error(`[MIGRATION] Error processing database ${dbName}:`, err.message);
  }
}

async function run() {
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  if (!fs.existsSync(configPath)) {
    throw new Error("firebase-applet-config.json not found");
  }
  const fbConfig = JSON.parse(fs.readFileSync(configPath, "utf8"));
  const appName = "visible-fix-runner";
  const clientApp = getApps().find(a => a.name === appName) || initClientApp(fbConfig, appName);
  const auth = getClientAuth(clientApp);

  const adminEmail = process.env.ADMIN_FALLBACK_EMAIL || "admin@bafer.local";
  const adminPassword = process.env.ADMIN_FALLBACK_PASSWORD;
  if (!adminPassword) {
    throw new Error("Missing ADMIN_FALLBACK_PASSWORD environment variable");
  }

  console.log(`[MIGRATION] Authenticating as ${adminEmail}...`);
  await signInWithEmailAndPassword(auth, adminEmail, adminPassword);
  console.log("[MIGRATION] Authenticated successfully.");

  for (const dbName of TARGET_DBS) {
    await fixVisibleInDb(clientApp, dbName);
  }
}

run()
  .then(() => {
    console.log("\n[MIGRATION] All operations completed.");
    process.exit(0);
  })
  .catch(err => {
    console.error("[MIGRATION] Fatal error:", err);
    process.exit(1);
  });
