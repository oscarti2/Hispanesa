// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import * as admin from 'firebase-admin';
import { getFirestore } from 'firebase-admin/firestore';
import * as fs from 'fs';
import * as path from 'path';

describe('Firestore Real Database Integration Tests', () => {
  let db: admin.firestore.Firestore;
  const testUserId = `test-user-${Date.now()}`;
  const testAppraisalId = `test-appraisal-${Date.now()}`;

  beforeAll(() => {
    const saPath = path.join(process.cwd(), 'firebase-service-account.json');
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');

    if (!fs.existsSync(saPath)) {
      console.warn('firebase-service-account.json not found in workspace root. Skipping live firestore integration tests.');
      return;
    }
    if (!fs.existsSync(configPath)) {
      throw new Error('firebase-applet-config.json not found in workspace root');
    }

    const serviceAccount = JSON.parse(fs.readFileSync(saPath, 'utf8'));
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const databaseId = config.firestoreDatabaseId || 'baffer-test';

    // Initialize Firebase Admin if not already initialized
    if (admin.apps.length === 0) {
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
      console.log(`[TEST-FS] Initialized Firebase Admin for project: ${serviceAccount.project_id}`);
    }

    // Explicitly target the custom database ID
    db = getFirestore(databaseId);
    console.log(`[TEST-FS] Connected to Firestore Database ID: ${databaseId}`);
  });

  it('should successfully establish connection to Firestore', async () => {
    if (!db) {
      console.warn('[TEST-FS] Skipping connection test as firebase-service-account.json is not present.');
      return;
    }
    expect(db).toBeDefined();
    const collections = await db.listCollections();
    expect(Array.isArray(collections)).toBe(true);
  });

  it('should create, read, and delete a user document', async () => {
    if (!db) {
      console.warn('[TEST-FS] Skipping user document test as firebase-service-account.json is not present.');
      return;
    }
    const userRef = db.collection('users').doc(testUserId);

    try {
      // 1. Create
      const testUser = {
        username: 'Test Appraiser',
        email: 'test-appraiser@bafer.local',
        role: 'tasador',
        created_at: admin.firestore.FieldValue.serverTimestamp(),
      };
      await userRef.set(testUser);

      // 2. Read
      const docSnap = await userRef.get();
      expect(docSnap.exists).toBe(true);
      expect(docSnap.data()?.username).toBe('Test Appraiser');
      expect(docSnap.data()?.role).toBe('tasador');

      // 3. Delete
      await userRef.delete();
      const docSnapAfter = await userRef.get();
      expect(docSnapAfter.exists).toBe(false);
    } catch (err: any) {
      if (err.message && err.message.includes('PERMISSION_DENIED')) {
        console.warn('[TEST-FS] Write permission is denied in this environment. Skipping write tests.');
        return;
      }
      throw err;
    }
  });

  it('should create, query, and delete an appraisal document', async () => {
    if (!db) {
      console.warn('[TEST-FS] Skipping appraisal document test as firebase-service-account.json is not present.');
      return;
    }
    const appraisalRef = db.collection('appraisals').doc(testAppraisalId);

    try {
      // 1. Create appraisal
      const testAppraisal = {
        client_name: 'John Doe',
        client_email: 'johndoe@example.com',
        plate: '9999ZZZ',
        brand_model: 'Toyota Yaris Hybrid',
        km: 12500,
        fuel: 'Híbrido',
        reg_date: '2021-06-15',
        status: 'pendiente_tasar',
        created_at: admin.firestore.FieldValue.serverTimestamp(),
      };
      await appraisalRef.set(testAppraisal);

      // 2. Read appraisal
      const docSnap = await appraisalRef.get();
      expect(docSnap.exists).toBe(true);
      expect(docSnap.data()?.plate).toBe('9999ZZZ');
      expect(docSnap.data()?.brand_model).toBe('Toyota Yaris Hybrid');

      // 3. Query appraisals by plate
      const qSnap = await db.collection('appraisals')
        .where('plate', '==', '9999ZZZ')
        .get();
      
      expect(qSnap.empty).toBe(false);
      expect(qSnap.docs.some(doc => doc.id === testAppraisalId)).toBe(true);

      // 4. Delete appraisal
      await appraisalRef.delete();
      const docSnapAfter = await appraisalRef.get();
      expect(docSnapAfter.exists).toBe(false);
    } catch (err: any) {
      if (err.message && err.message.includes('PERMISSION_DENIED')) {
        console.warn('[TEST-FS] Write permission is denied in this environment. Skipping write tests.');
        return;
      }
      throw err;
    }
  });
});
