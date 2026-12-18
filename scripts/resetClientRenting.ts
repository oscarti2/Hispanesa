import { initializeApp as initClientApp } from 'firebase/app';
import { getAuth as getClientAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { getFirestore as getClientFirestore, doc as clientDoc, setDoc as clientSetDoc } from 'firebase/firestore';
import * as fs from 'fs';
import * as path from 'path';

async function run() {
  const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
  const fbConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const clientApp = initClientApp(fbConfig, "server-client-app-reset");
  const clientAuthInstance = getClientAuth(clientApp);
  const cDb = getClientFirestore(clientApp, "baffer-test");

  const adminEmail = process.env.ADMIN_FALLBACK_EMAIL || 'admin@bafer.local';
  const adminPassword = process.env.ADMIN_FALLBACK_PASSWORD;
  if (!adminPassword) {
    throw new Error("Missing ADMIN_FALLBACK_PASSWORD environment variable");
  }

  console.log("Authenticating...");
  await signInWithEmailAndPassword(clientAuthInstance, adminEmail, adminPassword);
  console.log("Authenticated.");

  await clientSetDoc(clientDoc(cDb, 'settings', 'renting_sync_status'), {
    isSyncing: false,
    total: 0,
    current: 0,
    phase: 'Completado (Reseteado manualmente)',
    updatedAt: new Date().toISOString()
  }, { merge: true });

  console.log("Done resetting status.");
  process.exit(0);
}

run().catch(console.error);
