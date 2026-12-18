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

const TARGET_DB = process.env.TARGET_DB || "baffer-main";
const EXECUTE = process.argv.includes("--execute");

function normalizeDealership(name: string): string {
  if (!name || typeof name !== "string") return name;
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean) return "";

  return clean
    .split(" ")
    .map(word => {
      const lower = word.toLowerCase();
      if (lower === "ald") return "ALD";
      if (lower === "sl" || lower === "s.l." || lower === "s.l") return "S.L.";
      if (lower === "sa" || lower === "s.a." || lower === "s.a") return "S.A.";
      if (
        lower === "de" ||
        lower === "del" ||
        lower === "la" ||
        lower === "las" ||
        lower === "los" ||
        lower === "en" ||
        lower === "y"
      ) {
        return lower;
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

async function run() {
  console.log(`[BACKFILL] Target database: ${TARGET_DB}`);
  console.log(`[BACKFILL] Mode: ${EXECUTE ? "EXECUTE (WRITING CHANGES)" : "DRY RUN (NO WRITES)"}`);

  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  if (!fs.existsSync(configPath)) {
    throw new Error("firebase-applet-config.json not found");
  }
  const fbConfig = JSON.parse(fs.readFileSync(configPath, "utf8"));
  const appName = "backfill-prod-runner";
  const clientApp = getApps().find(a => a.name === appName) || initClientApp(fbConfig, appName);
  const auth = getClientAuth(clientApp);

  const adminEmail = process.env.ADMIN_FALLBACK_EMAIL || "admin@bafer.local";
  const adminPassword = process.env.ADMIN_FALLBACK_PASSWORD;
  if (!adminPassword) {
    throw new Error("Missing ADMIN_FALLBACK_PASSWORD environment variable");
  }

  console.log(`[BACKFILL] Authenticating as ${adminEmail}...`);
  await signInWithEmailAndPassword(auth, adminEmail, adminPassword);
  console.log("[BACKFILL] Authenticated successfully.");

  const db = getClientFirestore(clientApp, TARGET_DB);
  console.log(`[BACKFILL] Fetching all appraisals from ${TARGET_DB}...`);
  const snapshot = await getDocs(collection(db, "appraisals"));
  console.log(`[BACKFILL] Fetched ${snapshot.docs.length} appraisals.`);

  let updatedCount = 0;
  let dealershipUpdates = 0;
  let stockUpdates = 0;

  const toUpdate: Array<{ id: string; updates: Record<string, any>; brand_model: string }> = [];

  for (const d of snapshot.docs) {
    const data = d.data();
    const isStockVehicle =
      data.car_type === "ALD" ||
      data.car_type === "COMPRA" ||
      data.car_type === "DEMO" ||
      data.car_type === "COMPRA_EXTERNA" ||
      data.bought === true ||
      data.status === "comprado";

    const updates: Record<string, any> = {};

    // 1. Stock / Purchased consistency
    if (isStockVehicle) {
      if (data.status !== "comprado") updates.status = "comprado";
      if (data.bought !== true) updates.bought = true;
      if (
        !data.estado_venta ||
        data.estado_venta.toLowerCase() === "pendiente" ||
        data.estado_venta === "Tasado" ||
        data.estado_venta === "tasado" ||
        data.estado_venta === "Visible" ||
        data.estado_venta === "visible"
      ) {
        updates.estado_venta = "En venta";
      }
      if (!data.portal_status || data.portal_status.toLowerCase() === "pendiente") {
        updates.portal_status = "Visible";
      }
    }

    // 2. Dealership normalization
    if (data.car_features?.store) {
      const norm = normalizeDealership(data.car_features.store);
      if (norm !== data.car_features.store) updates["car_features.store"] = norm;
    }
    if (data.concesionario) {
      const norm = normalizeDealership(data.concesionario);
      if (norm !== data.concesionario) updates.concesionario = norm;
    }
    if (data.location) {
      const norm = normalizeDealership(data.location);
      if (norm !== data.location) updates.location = norm;
    }
    if (data.car_features?.concesionario) {
      const norm = normalizeDealership(data.car_features.concesionario);
      if (norm !== data.car_features.concesionario) updates["car_features.concesionario"] = norm;
    }

    if (Object.keys(updates).length > 0) {
      if (updates.status || updates.bought || updates.estado_venta || updates.portal_status) {
        stockUpdates++;
      }
      if (
        updates["car_features.store"] ||
        updates.concesionario ||
        updates.location ||
        updates["car_features.concesionario"]
      ) {
        dealershipUpdates++;
      }
      toUpdate.push({ id: d.id, updates, brand_model: data.brand_model || "Desconocido" });
    }
  }

  console.log(`\n======================================================`);
  console.log(`[BACKFILL] Total documents requiring updates: ${toUpdate.length}`);
  console.log(`  - Concesionarios a normalizar: ${dealershipUpdates}`);
  console.log(`  - Vehículos de stock a alinear: ${stockUpdates}`);
  console.log(`======================================================\n`);

  if (!EXECUTE) {
    console.log("[BACKFILL] DRY RUN completado. No se han modificado datos.");
    console.log("[BACKFILL] Para aplicar los cambios en producción ejecuta el script con el flag --execute");
    return;
  }

  console.log(`[BACKFILL] Aplicando cambios a ${toUpdate.length} documentos en ${TARGET_DB}...`);
  for (const item of toUpdate) {
    try {
      const docRef = doc(db, "appraisals", item.id);
      await updateDoc(docRef, item.updates);
      updatedCount++;
      if (updatedCount % 50 === 0 || updatedCount === toUpdate.length) {
        console.log(`[BACKFILL] Progreso: ${updatedCount} / ${toUpdate.length} documentos actualizados.`);
      }
    } catch (err: any) {
      console.error(`[BACKFILL] Error actualizando doc ${item.id} (${item.brand_model}):`, err.message);
    }
  }

  console.log(`\n[BACKFILL] Finalizado. Se actualizaron con éxito ${updatedCount} de ${toUpdate.length} documentos.`);
}

run()
  .then(() => process.exit(0))
  .catch(err => {
    console.error("[BACKFILL] Error fatal:", err);
    process.exit(1);
  });
