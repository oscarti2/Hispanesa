import admin from 'firebase-admin';
import { getFirestore } from 'firebase-admin/firestore';
import * as fs from 'fs';
import * as path from 'path';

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

  await db.collection('settings').doc('renting_sync_status').set({
    isSyncing: false,
    total: 0,
    current: 0,
    phase: 'Completado (Reseteado manualmente)',
    updatedAt: new Date().toISOString()
  }, { merge: true });

  console.log('Renting sync status reset successfully.');
}

run().then(() => {
  process.exit(0);
}).catch(err => {
  console.error(err);
  process.exit(1);
});
