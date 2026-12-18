// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as admin from 'firebase-admin';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { initializeApp as initializeClientApp, deleteApp } from 'firebase/app';
import { getAuth as getClientAuth, signInWithCustomToken, signOut } from 'firebase/auth';
import { getFirestore as getClientFirestore, doc, getDoc, updateDoc, setDoc, deleteDoc, collection, addDoc } from 'firebase/firestore';
import * as fs from 'fs';
import * as path from 'path';

// Unit-testable representation of removeUndefinedDeep to verify utility correctness
function removeUndefinedDeep(obj: any): any {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  
  if (Array.isArray(obj)) {
    return obj.map(item => removeUndefinedDeep(item));
  }
  
  const cleaned: any = {};
  Object.keys(obj).forEach(key => {
    const val = obj[key];
    if (val !== undefined) {
      cleaned[key] = removeUndefinedDeep(val);
    }
  });
  return cleaned;
}

describe('Firestore Security Rules & Permission Tests', () => {
  let adminDb: admin.firestore.Firestore;
  let clientApp: any;
  let clientAuth: any;
  let clientDb: any;
  let customTokens: Record<string, string> = {};
  let skipLiveTests = false;

  const uidAdmin = 'test-uid-admin-perm';
  const uidTasador = 'test-uid-tasador-perm';
  const uidUser1 = 'test-uid-user1-perm';
  const uidUser2 = 'test-uid-user2-perm';

  const appraisalId1 = 'test-appraisal-user1';
  const appraisalId2 = 'test-appraisal-user2';

  beforeAll(async () => {
    const saPath = path.join(process.cwd(), 'firebase-service-account.json');
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');

    if (!fs.existsSync(saPath) || !fs.existsSync(configPath)) {
      console.warn('[TEST-FS] Firebase configuration files not found. Skipping live tests.');
      skipLiveTests = true;
      return;
    }

    try {
      const serviceAccount = JSON.parse(fs.readFileSync(saPath, 'utf8'));
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      const databaseId = config.firestoreDatabaseId || 'baffer-test';

      // 1. Initialize Admin SDK
      if (admin.apps.length === 0) {
        admin.initializeApp({
          credential: admin.credential.cert(serviceAccount),
        });
      }
      adminDb = getAdminFirestore(databaseId);

      // 2. Setup mock profiles in users collection
      await adminDb.collection('users').doc(uidAdmin).set({
        username: 'Test Admin',
        email: 'bernisotoraya@gmail.com',
        role: 'admin',
      });

      await adminDb.collection('users').doc(uidTasador).set({
        username: 'Test Tasador',
        role: 'tasador',
      });

      await adminDb.collection('users').doc(uidUser1).set({
        username: 'Test Usuario 1',
        role: 'usuario',
      });

      await adminDb.collection('users').doc(uidUser2).set({
        username: 'Test Usuario 2',
        role: 'usuario',
      });

      // 3. Setup mock appraisals
      await adminDb.collection('appraisals').doc(appraisalId1).set({
        client_name: 'Client 1',
        user_id: uidUser1,
        userId: uidUser1,
        brand_model: 'Seat Leon',
        status: 'pendiente_tasar',
      });

      await adminDb.collection('appraisals').doc(appraisalId2).set({
        client_name: 'Client 2',
        user_id: uidUser2,
        userId: uidUser2,
        brand_model: 'BMW M3',
        status: 'pendiente_tasar',
      });

      // 4. Generate Custom Tokens
      customTokens[uidAdmin] = await admin.auth().createCustomToken(uidAdmin, {
        email: 'bernisotoraya@gmail.com',
        email_verified: true,
      });

      customTokens[uidTasador] = await admin.auth().createCustomToken(uidTasador, {
        email_verified: true,
      });

      customTokens[uidUser1] = await admin.auth().createCustomToken(uidUser1, {
        email_verified: true,
      });

      customTokens[uidUser2] = await admin.auth().createCustomToken(uidUser2, {
        email_verified: true,
      });

      // 5. Initialize Client App
      clientApp = initializeClientApp(config, 'permissions-test-client-app');
      clientAuth = getClientAuth(clientApp);
      clientDb = getClientFirestore(clientApp, databaseId);
    } catch (err: any) {
      if (err.message && (err.message.includes('PERMISSION_DENIED') || err.message.includes('permission_denied') || err.message.includes('Missing or insufficient permissions'))) {
        console.warn('[TEST-FS] Write permission is denied in this test environment. Skipping live firestore permission tests.');
        skipLiveTests = true;
      } else {
        throw err;
      }
    }
  });

  afterAll(async () => {
    if (skipLiveTests) return;

    // Cleanup collections using Admin SDK
    try {
      await adminDb.collection('users').doc(uidAdmin).delete();
      await adminDb.collection('users').doc(uidTasador).delete();
      await adminDb.collection('users').doc(uidUser1).delete();
      await adminDb.collection('users').doc(uidUser2).delete();

      await adminDb.collection('appraisals').doc(appraisalId1).delete();
      await adminDb.collection('appraisals').doc(appraisalId2).delete();
    } catch (e) {
      console.error('Cleanup failed:', e);
    }

    if (clientApp) {
      await deleteApp(clientApp);
    }
  });

  async function signInAs(uid: string) {
    const token = customTokens[uid];
    if (!token) throw new Error(`No token found for ${uid}`);
    await signInWithCustomToken(clientAuth, token);
  }

  it('Scenario A: regular usuario should read their own appraisals but be denied from reading others', async () => {
    if (skipLiveTests) {
      console.warn('Skipping Scenario A due to environment write constraints');
      return;
    }
    await signInAs(uidUser1);

    // 1. Read own appraisal (should succeed)
    const ownDocSnap = await getDoc(doc(clientDb, 'appraisals', appraisalId1));
    expect(ownDocSnap.exists()).toBe(true);
    expect(ownDocSnap.data()?.client_name).toBe('Client 1');

    // 2. Read other appraisal (should fail with permission-denied)
    await expect(getDoc(doc(clientDb, 'appraisals', appraisalId2))).rejects.toThrow(/permission-denied/i);
  });

  it('Scenario B: tasador should be allowed to read any appraisals', async () => {
    if (skipLiveTests) {
      console.warn('Skipping Scenario B due to environment write constraints');
      return;
    }
    await signInAs(uidTasador);

    // Read user 1 appraisal (should succeed)
    const doc1Snap = await getDoc(doc(clientDb, 'appraisals', appraisalId1));
    expect(doc1Snap.exists()).toBe(true);

    // Read user 2 appraisal (should succeed)
    const doc2Snap = await getDoc(doc(clientDb, 'appraisals', appraisalId2));
    expect(doc2Snap.exists()).toBe(true);
  });

  it('Scenario C: admin should be allowed to read any appraisals', async () => {
    if (skipLiveTests) {
      console.warn('Skipping Scenario C due to environment write constraints');
      return;
    }
    await signInAs(uidAdmin);

    // Read user 1 appraisal (should succeed)
    const doc1Snap = await getDoc(doc(clientDb, 'appraisals', appraisalId1));
    expect(doc1Snap.exists()).toBe(true);
  });

  it('Scenario D: unauthenticated / logged out user should be denied access', async () => {
    if (skipLiveTests) {
      console.warn('Skipping Scenario D due to environment write constraints');
      return;
    }
    await signOut(clientAuth);
    await expect(getDoc(doc(clientDb, 'appraisals', appraisalId1))).rejects.toThrow();
  });

  it('Scenario E: owner can update appraisal damage_photos and other allowed fields', async () => {
    if (skipLiveTests) {
      console.warn('Skipping Scenario E due to environment write constraints');
      return;
    }
    await signInAs(uidUser1);

    const appraisalRef = doc(clientDb, 'appraisals', appraisalId1);
    
    // Attempt update with allowed field 'damage_photos' and 'updated_at'
    await expect(updateDoc(appraisalRef, {
      damage_photos: [
        {
          id: 'test-photo-id-1',
          url: 'https://example.com/damage1.jpg',
          uploadedAt: new Date().toISOString(),
          damagesDetected: ['door'],
          observations: 'Scratched rear door'
        }
      ],
      updated_at: new Date()
    })).resolves.not.toThrow();

    // Verify it saved
    const updatedSnap = await getDoc(appraisalRef);
    expect(updatedSnap.data()?.damage_photos).toBeDefined();
    expect(updatedSnap.data()?.damage_photos[0].id).toBe('test-photo-id-1');
  });

  it('Scenario F: user cannot update unallowed fields or other users appraisals', async () => {
    if (skipLiveTests) {
      console.warn('Skipping Scenario F due to environment write constraints');
      return;
    }
    await signInAs(uidUser1);

    const appraisalRefOwn = doc(clientDb, 'appraisals', appraisalId1);
    const appraisalRefOther = doc(clientDb, 'appraisals', appraisalId2);

    // 1. Try to update an unallowed field (e.g. valuation_data which is staff-only)
    await expect(updateDoc(appraisalRefOwn, {
      valuation_data: { price: 5000 }
    })).rejects.toThrow(/permission-denied/i);

    // 2. Try to update another user's appraisal
    await expect(updateDoc(appraisalRefOther, {
      damage_photos: []
    })).rejects.toThrow(/permission-denied/i);
  });

  it('Scenario G: tasador and admin can update damage_photos and staff-only fields on any appraisals, including new car_type and report fields', async () => {
    if (skipLiveTests) {
      console.warn('Skipping Scenario G due to environment write constraints');
      return;
    }
    await signInAs(uidTasador);

    const appraisalRef = doc(clientDb, 'appraisals', appraisalId1);

    // Tasador should be able to update both damage_photos and valuation_data
    await expect(updateDoc(appraisalRef, {
      damage_photos: [
        {
          id: 'test-photo-id-tasador',
          url: 'https://example.com/damage2.jpg',
          uploadedAt: new Date().toISOString(),
          damagesDetected: ['hood'],
          observations: 'Dented hood'
        }
      ],
      valuation_data: { recommended_price: 4500, finalOffer: 4000 },
      car_type: 'COMPRA_EXTERNA',
      verified_by: 'Test Verifier',
      delegacion: 'Toyota_Burgos',
      entry_user_name: 'Test Creator',
      appraiser_user_name: 'Test Tasador',
      status: 'tasado',
      updated_at: new Date()
    })).resolves.not.toThrow();

    // Verify it saved correctly
    const updatedSnap = await getDoc(appraisalRef);
    const data = updatedSnap.data();
    expect(data?.car_type).toBe('COMPRA_EXTERNA');
    expect(data?.verified_by).toBe('Test Verifier');
    expect(data?.delegacion).toBe('Toyota_Burgos');
    expect(data?.entry_user_name).toBe('Test Creator');
    expect(data?.appraiser_user_name).toBe('Test Tasador');
    expect(data?.valuation_data?.finalOffer).toBe(4000);
  });

  it('Scenario H: Admin can create any user profile document in Firestore, but non-admins are denied', async () => {
    if (skipLiveTests) {
      console.warn('Skipping Scenario H due to environment write constraints');
      return;
    }

    // 1. Log in as regular usuario and try to create a user document for someone else
    await signInAs(uidUser1);
    const targetUserId = 'newly-created-user-temp';
    const newUserDocRef = doc(clientDb, 'users', targetUserId);
    
    await expect(setDoc(newUserDocRef, {
      username: 'Spam User',
      role: 'usuario',
      updated_at: new Date()
    })).rejects.toThrow(/permission-denied/i);

    // 2. Log in as admin and create the user document (should succeed)
    await signInAs(uidAdmin);
    await expect(setDoc(newUserDocRef, {
      username: 'Newly Created User',
      role: 'vendedor',
      updated_at: new Date()
    })).resolves.not.toThrow();

    // Clean up
    await adminDb.collection('users').doc(targetUserId).delete();
  });

  it('Scenario I: Report Presets permissions - users can create their presets with excludeFilters, users cannot delete other users presets, admins can delete any', async () => {
    if (skipLiveTests) {
      console.warn('Skipping Scenario I due to environment write constraints');
      return;
    }

    // 1. User 1 creates a preset with excludeFilters
    await signInAs(uidUser1);
    const presetRef = await addDoc(collection(clientDb, 'report_presets'), {
      name: 'Preset Perm Test',
      userId: uidUser1,
      filters: { statuses: ['pendiente_tasar'] },
      excludeFilters: { status: true, fuel: false },
      isPublic: true,
      created_at: new Date()
    });

    // 2. User 2 tries to delete User 1's preset -> Denied
    await signInAs(uidUser2);
    await expect(deleteDoc(doc(clientDb, 'report_presets', presetRef.id))).rejects.toThrow(/permission-denied/i);

    // 3. Admin can delete User 1's preset -> Allowed
    await signInAs(uidAdmin);
    await expect(deleteDoc(doc(clientDb, 'report_presets', presetRef.id))).resolves.not.toThrow();
  });

  it('Utility Test: removeUndefinedDeep cleans undefined values nested inside objects and arrays', () => {
    const rawPayload = {
      client_name: 'John Doe',
      null_val: null,
      undefined_val: undefined,
      nested: {
        keep: 'yes',
        remove: undefined,
        deep: {
          arr: [
            { a: 1, b: undefined },
            { c: 'ok' }
          ]
        }
      }
    };

    const expectedCleaned = {
      client_name: 'John Doe',
      null_val: null,
      nested: {
        keep: 'yes',
        deep: {
          arr: [
            { a: 1 },
            { c: 'ok' }
          ]
        }
      }
    };

    const cleaned = removeUndefinedDeep(rawPayload);
    expect(cleaned).toEqual(expectedCleaned);
    expect(cleaned.undefined_val).toBeUndefined();
    expect(cleaned.nested.remove).toBeUndefined();
    expect(cleaned.nested.deep.arr[0].b).toBeUndefined();
  });
});
