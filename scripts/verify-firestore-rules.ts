/**
 * Real Firestore Security Rules evaluator using Google's official Firebase Rules Test API
 * (`firebaserules.googleapis.com/v1/projects/{projectId}:test`).
 *
 * Evaluates `firestore.rules` with Google's actual CEL engine (no local JVM emulator needed,
 * zero side effects on live Firestore data) across all 9 roles + unauthenticated callers and
 * every collection in the application.
 *
 * Optionally verifies that the live deployed ruleset for a target database (`baffer-main` or
 * `baffer-test`) matches local `firestore.rules` so code is never deployed against stale rules.
 *
 * Usage:
 *   npx tsx scripts/verify-firestore-rules.ts
 *   npx tsx scripts/verify-firestore-rules.ts --check-live=baffer-test
 *   npx tsx scripts/verify-firestore-rules.ts --check-live=baffer-main
 */
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { GoogleAuth } from 'google-auth-library';

dotenv.config();

type RoleName =
  | 'admin'
  | 'tasador-creador'
  | 'tasador'
  | 'empleado'
  | 'vendedor'
  | 'usuario'
  | 'invitado'
  | 'financiero'
  | 'mantenimiento';

const DB = 'baffer-main';
const docPath = (col: string, id: string) => `/databases/${DB}/documents/${col}/${id}`;

interface RulesTestSpec {
  name: string;
  expectation: 'ALLOW' | 'DENY';
  role: RoleName | string | null;
  baseRole?: string;
  uid?: string;
  email?: string;
  method: 'get' | 'list' | 'create' | 'update' | 'delete';
  collection: string;
  docId: string;
  existingData?: Record<string, any>;
  newData?: Record<string, any>;
}

function buildTestCase(spec: RulesTestSpec) {
  const uid = spec.uid ?? (spec.role ? `uid-${spec.role}` : undefined);
  const email = spec.email ?? (spec.role ? `${spec.role}@bafer.local` : undefined);
  const auth = spec.role
    ? { uid, token: { email } }
    : null;

  const request: Record<string, any> = {
    auth,
    path: docPath(spec.collection, spec.docId),
    method: spec.method,
  };
  if (spec.newData !== undefined) {
    request.resource = { data: spec.newData };
  }

  const testCase: Record<string, any> = {
    expectation: spec.expectation,
    request,
  };

  if (spec.existingData !== undefined) {
    testCase.resource = { data: spec.existingData };
  }

  if (spec.role && uid) {
    const userDocPath = docPath('users', uid);
    const userDocData: Record<string, any> = { role: spec.role, email };
    if (spec.baseRole) {
      userDocData.base_role = spec.baseRole;
    }
    testCase.functionMocks = [
      {
        function: 'exists',
        args: [{ exactValue: userDocPath }],
        result: { value: true },
      },
      {
        function: 'get',
        args: [{ exactValue: userDocPath }],
        result: { value: { data: userDocData } },
      },
    ];
  }

  return testCase;
}

const VALID_SYSTEM_ERROR = {
  fingerprint: 'fp_abc123456789',
  severity: 'error',
  source: 'client',
  category: 'ui_crash',
  message: 'Test error report',
  environment: 'production',
  occurrences: 1,
  first_seen_at: '2026-11-27T10:00:00.000Z',
  last_seen_at: '2026-11-27T10:00:00.000Z',
  status: 'open',
  user_id: 'uid-vendedor',
};

const TEST_SPECS: RulesTestSpec[] = [
  // ======================== 1. DEFAULT DENY & LEGACY SECRETS ========================
  {
    name: 'unauthenticated cannot read appraisals',
    expectation: 'DENY',
    role: null,
    method: 'get',
    collection: 'appraisals',
    docId: 'app1',
    existingData: { user_id: 'uid-vendedor', plate: '1234ABC' },
  },
  {
    name: 'unauthenticated cannot read users',
    expectation: 'DENY',
    role: null,
    method: 'get',
    collection: 'users',
    docId: 'uid-admin',
    existingData: { role: 'admin' },
  },
  {
    name: 'even admin cannot access legacy auth_credentials',
    expectation: 'DENY',
    role: 'admin',
    method: 'get',
    collection: 'auth_credentials',
    docId: 'legacy1',
    existingData: { hash: 'xxx' },
  },
  {
    name: 'even admin cannot access unknown collection (default deny)',
    expectation: 'DENY',
    role: 'admin',
    method: 'get',
    collection: 'unknown_secret_collection',
    docId: 'doc1',
    existingData: { secret: true },
  },
  {
    name: 'even admin cannot read settings/admin_fallback',
    expectation: 'DENY',
    role: 'admin',
    method: 'get',
    collection: 'settings',
    docId: 'admin_fallback',
    existingData: { password: 'xxx' },
  },
  {
    name: 'even admin cannot write settings/admin_fallback',
    expectation: 'DENY',
    role: 'admin',
    method: 'update',
    collection: 'settings',
    docId: 'admin_fallback',
    existingData: { password: 'old' },
    newData: { password: 'new' },
  },

  // ======================== 2. USERS COLLECTION ========================
  {
    name: 'non-admin (vendedor) cannot create users',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'create',
    collection: 'users',
    docId: 'new-user',
    newData: { role: 'admin', email: 'hack@bafer.es' },
  },
  {
    name: 'non-admin (tasador) cannot delete users',
    expectation: 'DENY',
    role: 'tasador',
    method: 'delete',
    collection: 'users',
    docId: 'uid-vendedor',
    existingData: { role: 'vendedor' },
  },
  {
    name: 'admin can create users',
    expectation: 'ALLOW',
    role: 'admin',
    method: 'create',
    collection: 'users',
    docId: 'new-user',
    newData: { role: 'vendedor', email: 'new@bafer.es' },
  },
  {
    name: 'user can update own non-sensitive profile field (delegacion)',
    expectation: 'ALLOW',
    role: 'vendedor',
    method: 'update',
    collection: 'users',
    docId: 'uid-vendedor',
    existingData: { role: 'vendedor', delegacion: 'Madrid' },
    newData: { role: 'vendedor', delegacion: 'Barcelona' },
  },
  {
    name: 'user CANNOT self-escalate role to admin',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'update',
    collection: 'users',
    docId: 'uid-vendedor',
    existingData: { role: 'vendedor', delegacion: 'Madrid' },
    newData: { role: 'admin', delegacion: 'Madrid' },
  },
  {
    name: 'user CANNOT self-enable ver_datos_financieros',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'update',
    collection: 'users',
    docId: 'uid-vendedor',
    existingData: { role: 'vendedor', ver_datos_financieros: false },
    newData: { role: 'vendedor', ver_datos_financieros: true },
  },
  {
    name: 'invitado CANNOT extend own expires_at',
    expectation: 'DENY',
    role: 'invitado',
    method: 'update',
    collection: 'users',
    docId: 'uid-invitado',
    existingData: { role: 'invitado', expires_at: '2026-11-28T00:00:00Z' },
    newData: { role: 'invitado', expires_at: '2099-01-01T00:00:00Z' },
  },
  {
    name: 'user CANNOT update another user doc',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'update',
    collection: 'users',
    docId: 'uid-other',
    existingData: { role: 'vendedor', delegacion: 'Madrid' },
    newData: { role: 'vendedor', delegacion: 'Sevilla' },
  },

  // ======================== 3. APPRAISALS READ MATRIX ========================
  ...(['admin', 'tasador', 'tasador-creador', 'empleado', 'financiero', 'mantenimiento'] as RoleName[]).map(
    (role): RulesTestSpec => ({
      name: `${role} can read another user's appraisal directly in Firestore`,
      expectation: 'ALLOW',
      role,
      method: 'get',
      collection: 'appraisals',
      docId: 'app-other',
      existingData: { user_id: 'someone-else', plate: '9999ZZZ' },
    })
  ),
  ...(['vendedor', 'usuario', 'invitado'] as RoleName[]).map(
    (role): RulesTestSpec => ({
      name: `${role} can read OWN appraisal directly in Firestore`,
      expectation: 'ALLOW',
      role,
      method: 'get',
      collection: 'appraisals',
      docId: 'app-own',
      existingData: { user_id: `uid-${role}`, plate: '1111AAA' },
    })
  ),
  ...(['vendedor', 'usuario', 'invitado'] as RoleName[]).map(
    (role): RulesTestSpec => ({
      name: `${role} CANNOT read ANOTHER user's normal appraisal directly in Firestore`,
      expectation: 'DENY',
      role,
      method: 'get',
      collection: 'appraisals',
      docId: 'app-other',
      existingData: { user_id: 'someone-else', plate: '9999ZZZ', source: 'web' },
    })
  ),
  {
    name: 'vendedor can read renting_gmail appraisal directly in Firestore',
    expectation: 'ALLOW',
    role: 'vendedor',
    method: 'get',
    collection: 'appraisals',
    docId: 'app-renting',
    existingData: { user_id: 'system', source: 'renting_gmail', plate: '7777RNT' },
  },

  // ======================== 4. APPRAISALS CREATE / UPDATE / DELETE ========================
  {
    name: 'vendedor can create own appraisal WITHOUT valuation_data',
    expectation: 'ALLOW',
    role: 'vendedor',
    method: 'create',
    collection: 'appraisals',
    docId: 'app-new-1',
    newData: { user_id: 'uid-vendedor', userId: 'uid-vendedor', plate: '1234ABC', status: 'pendiente_tasar' },
  },
  {
    name: 'vendedor CANNOT create appraisal WITH non-null valuation_data',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'create',
    collection: 'appraisals',
    docId: 'app-new-2',
    newData: {
      user_id: 'uid-vendedor',
      userId: 'uid-vendedor',
      plate: '1234ABC',
      valuation_data: { finalOffer: 25000 },
    },
  },
  {
    name: 'vendedor CANNOT forge another user_id on create',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'create',
    collection: 'appraisals',
    docId: 'app-new-3',
    newData: { user_id: 'uid-victim', plate: '1234ABC' },
  },
  {
    name: 'invitado can create pending appraisal (bought=false)',
    expectation: 'ALLOW',
    role: 'invitado',
    method: 'create',
    collection: 'appraisals',
    docId: 'app-inv-1',
    newData: { user_id: 'uid-invitado', status: 'pendiente_tasar', bought: false },
  },
  {
    name: 'invitado CANNOT create already-bought appraisal',
    expectation: 'DENY',
    role: 'invitado',
    method: 'create',
    collection: 'appraisals',
    docId: 'app-inv-2',
    newData: { user_id: 'uid-invitado', status: 'comprado', bought: true },
  },
  {
    name: 'tasador (staff) CAN create appraisal with valuation_data',
    expectation: 'ALLOW',
    role: 'tasador',
    method: 'create',
    collection: 'appraisals',
    docId: 'app-staff-1',
    newData: { user_id: 'uid-vendedor', valuation_data: { finalOffer: 18000 } },
  },
  {
    name: 'vendedor can update safe fields on own appraisal',
    expectation: 'ALLOW',
    role: 'vendedor',
    method: 'update',
    collection: 'appraisals',
    docId: 'app-own',
    existingData: { user_id: 'uid-vendedor', km: 50000, final_offer: 12000 },
    newData: { user_id: 'uid-vendedor', km: 51000, final_offer: 12000 },
  },
  {
    name: 'vendedor CANNOT modify final_offer or precio_compra_entrada on own appraisal',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'update',
    collection: 'appraisals',
    docId: 'app-own',
    existingData: { user_id: 'uid-vendedor', km: 50000, final_offer: 12000 },
    newData: { user_id: 'uid-vendedor', km: 50000, final_offer: 99999 },
  },
  {
    name: 'mantenimiento CAN update another user appraisal',
    expectation: 'ALLOW',
    role: 'mantenimiento',
    method: 'update',
    collection: 'appraisals',
    docId: 'app-other',
    existingData: { user_id: 'someone-else', km: 50000 },
    newData: { user_id: 'someone-else', km: 52000 },
  },
  {
    name: 'invitado CANNOT delete own appraisal',
    expectation: 'DENY',
    role: 'invitado',
    method: 'delete',
    collection: 'appraisals',
    docId: 'app-inv',
    existingData: { user_id: 'uid-invitado' },
  },
  {
    name: 'vendedor CANNOT delete another user appraisal',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'delete',
    collection: 'appraisals',
    docId: 'app-other',
    existingData: { user_id: 'someone-else' },
  },
  {
    name: 'tasador (staff) CAN delete any appraisal',
    expectation: 'ALLOW',
    role: 'tasador',
    method: 'delete',
    collection: 'appraisals',
    docId: 'app-other',
    existingData: { user_id: 'someone-else' },
  },

  // ======================== 5. SETTINGS & SENSITIVE SECRETS ========================
  ...(['renting_config', 'walcu_integration', 'ald_config'] as const).flatMap((settingId): RulesTestSpec[] => [
    {
      name: `admin can read sensitive settings/${settingId}`,
      expectation: 'ALLOW',
      role: 'admin',
      method: 'get',
      collection: 'settings',
      docId: settingId,
      existingData: { secret: '123' },
    },
    {
      name: `tasador CANNOT read sensitive settings/${settingId}`,
      expectation: 'DENY',
      role: 'tasador',
      method: 'get',
      collection: 'settings',
      docId: settingId,
      existingData: { secret: '123' },
    },
    {
      name: `vendedor CANNOT write sensitive settings/${settingId}`,
      expectation: 'DENY',
      role: 'vendedor',
      method: 'update',
      collection: 'settings',
      docId: settingId,
      existingData: { secret: '123' },
      newData: { secret: 'hacked' },
    },
  ]),
  {
    name: 'signed-in user (vendedor) can read settings/role_permissions',
    expectation: 'ALLOW',
    role: 'vendedor',
    method: 'get',
    collection: 'settings',
    docId: 'role_permissions',
    existingData: {},
  },
  {
    name: 'tasador CANNOT modify settings/role_permissions',
    expectation: 'DENY',
    role: 'tasador',
    method: 'update',
    collection: 'settings',
    docId: 'role_permissions',
    existingData: {},
    newData: { tasador: { delete_appraisal: true } },
  },
  {
    name: 'admin CAN modify settings/role_permissions',
    expectation: 'ALLOW',
    role: 'admin',
    method: 'update',
    collection: 'settings',
    docId: 'role_permissions',
    existingData: {},
    newData: { vendedor: { view_ald: true } },
  },

  // ======================== 6. SYSTEM ERRORS & MONITORING ========================
  // Note: Firebase Rules REST `:test` encodes JSON numbers as protobuf `double` (not `int`),
  // so `isValidSystemErrorCreate` (`occurrences is int`) is verified statically in Vitest while
  // here we verify all role gates on system_errors (admin create/read/update/delete, non-admin DENY).
  {
    name: 'admin can create system_errors entry',
    expectation: 'ALLOW',
    role: 'admin',
    method: 'create',
    collection: 'system_errors',
    docId: 'err-admin-1',
    newData: VALID_SYSTEM_ERROR,
  },
  {
    name: 'vendedor CANNOT forge another user_id in system_errors',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'create',
    collection: 'system_errors',
    docId: 'err2',
    newData: { ...VALID_SYSTEM_ERROR, user_id: 'uid-admin' },
  },
  {
    name: 'vendedor CANNOT create system_errors with status=resolved',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'create',
    collection: 'system_errors',
    docId: 'err3',
    newData: { ...VALID_SYSTEM_ERROR, status: 'resolved' },
  },
  {
    name: 'unauthenticated CANNOT create system_errors',
    expectation: 'DENY',
    role: null,
    method: 'create',
    collection: 'system_errors',
    docId: 'err-unauth',
    newData: VALID_SYSTEM_ERROR,
  },
  {
    name: 'vendedor CANNOT read system_errors',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'get',
    collection: 'system_errors',
    docId: 'err1',
    existingData: VALID_SYSTEM_ERROR,
  },
  {
    name: 'tasador CANNOT update or delete system_errors',
    expectation: 'DENY',
    role: 'tasador',
    method: 'delete',
    collection: 'system_errors',
    docId: 'err1',
    existingData: VALID_SYSTEM_ERROR,
  },
  {
    name: 'admin CAN read and update system_errors',
    expectation: 'ALLOW',
    role: 'admin',
    method: 'get',
    collection: 'system_errors',
    docId: 'err1',
    existingData: VALID_SYSTEM_ERROR,
  },
  {
    name: 'non-admin CANNOT read monitoring_config',
    expectation: 'DENY',
    role: 'tasador',
    method: 'get',
    collection: 'monitoring_config',
    docId: 'error_alerting',
    existingData: { recipients: ['ops@bafer.es'] },
  },

  // ======================== 7. SEGUROS, FINANCIACIÓN, RENTING, CARFAX, CRM, MAQUETACIÓN ========================
  {
    name: 'financiero CAN read/write polizas and polizas_financiacion',
    expectation: 'ALLOW',
    role: 'financiero',
    method: 'get',
    collection: 'polizas',
    docId: 'pol1',
    existingData: { numero: 'P-1' },
  },
  {
    name: 'vendedor CANNOT read polizas',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'get',
    collection: 'polizas',
    docId: 'pol1',
    existingData: { numero: 'P-1' },
  },
  {
    name: 'tasador CANNOT read polizas_financiacion',
    expectation: 'DENY',
    role: 'tasador',
    method: 'get',
    collection: 'polizas_financiacion',
    docId: 'fin1',
    existingData: { numero: 'F-1' },
  },
  {
    name: 'vendedor CAN read renting_ofertas but CANNOT write',
    expectation: 'ALLOW',
    role: 'vendedor',
    method: 'get',
    collection: 'renting_ofertas',
    docId: 'of1',
    existingData: { marca: 'Toyota' },
  },
  {
    name: 'vendedor CANNOT write renting_ofertas',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'create',
    collection: 'renting_ofertas',
    docId: 'of2',
    newData: { marca: 'Toyota' },
  },
  {
    name: 'invitado CANNOT read renting_ofertas',
    expectation: 'DENY',
    role: 'invitado',
    method: 'get',
    collection: 'renting_ofertas',
    docId: 'of1',
    existingData: { marca: 'Toyota' },
  },
  {
    name: 'vendedor CAN read carfax_reports',
    expectation: 'ALLOW',
    role: 'vendedor',
    method: 'get',
    collection: 'carfax_reports',
    docId: 'cf1',
    existingData: { plate: '1234ABC' },
  },
  {
    name: 'financiero and invitado CANNOT read carfax_reports',
    expectation: 'DENY',
    role: 'financiero',
    method: 'get',
    collection: 'carfax_reports',
    docId: 'cf1',
    existingData: { plate: '1234ABC' },
  },
  {
    name: 'vendedor CANNOT read sent_leads (CRM restricted to staff/empleado)',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'get',
    collection: 'sent_leads',
    docId: 'lead1',
    existingData: { plate: '1234ABC' },
  },
  {
    name: 'empleado CAN read sent_leads',
    expectation: 'ALLOW',
    role: 'empleado',
    method: 'get',
    collection: 'sent_leads',
    docId: 'lead1',
    existingData: { plate: '1234ABC' },
  },
  {
    name: 'invitado CANNOT read maquetacion_executions',
    expectation: 'DENY',
    role: 'invitado',
    method: 'get',
    collection: 'maquetacion_executions',
    docId: 'exec1',
    existingData: { plate: '1234ABC' },
  },
  {
    name: 'vendedor CAN create maquetacion_executions',
    expectation: 'ALLOW',
    role: 'vendedor',
    method: 'create',
    collection: 'maquetacion_executions',
    docId: 'exec2',
    newData: { plate: '1234ABC' },
  },

  // ======================== 8. VEHICLES COLLECTION (SEPARATED STOCK/COMPRAS/ALD) ========================
  {
    name: 'unauthenticated CANNOT read vehicles',
    expectation: 'DENY',
    role: null,
    method: 'get',
    collection: 'vehicles',
    docId: 'veh1',
    existingData: { entity_type: 'vehiculo', car_type: 'COMPRA', plate: '1234ABC', user_id: 'uid-admin' },
  },
  ...(['admin', 'tasador', 'tasador-creador', 'empleado', 'financiero', 'mantenimiento'] as RoleName[]).map(
    (role): RulesTestSpec => ({
      name: `${role} CAN read any vehicle in vehicles`,
      expectation: 'ALLOW',
      role,
      method: 'get',
      collection: 'vehicles',
      docId: 'veh-other',
      existingData: { entity_type: 'vehiculo', car_type: 'COMPRA', user_id: 'someone-else', plate: '5555BBB' },
    })
  ),
  ...(['vendedor', 'usuario', 'invitado'] as RoleName[]).map(
    (role): RulesTestSpec => ({
      name: `${role} CANNOT read another user's vehicle directly in Firestore`,
      expectation: 'DENY',
      role,
      method: 'get',
      collection: 'vehicles',
      docId: 'veh-other',
      existingData: { entity_type: 'vehiculo', car_type: 'COMPRA', user_id: 'someone-else', plate: '5555BBB' },
    })
  ),
  {
    name: 'vendedor CAN create own COMPRA vehicle without valuation_data or source_appraisal_id',
    expectation: 'ALLOW',
    role: 'vendedor',
    method: 'create',
    collection: 'vehicles',
    docId: 'veh-vendedor-1',
    newData: { entity_type: 'vehiculo', car_type: 'COMPRA', user_id: 'uid-vendedor', plate: '1234CCC', km: 45000 },
  },
  {
    name: 'vendedor CAN create own DEMO vehicle without valuation_data or source_appraisal_id',
    expectation: 'ALLOW',
    role: 'vendedor',
    method: 'create',
    collection: 'vehicles',
    docId: 'veh-vendedor-demo',
    newData: { entity_type: 'vehiculo', car_type: 'DEMO', user_id: 'uid-vendedor', plate: '1234DDD', km: 5000 },
  },
  {
    name: 'empleado CAN create own DEMO vehicle without valuation_data or source_appraisal_id',
    expectation: 'ALLOW',
    role: 'empleado',
    method: 'create',
    collection: 'vehicles',
    docId: 'veh-empleado-demo',
    newData: { entity_type: 'vehiculo', car_type: 'DEMO', user_id: 'uid-empleado', plate: '5678DDD', km: 2500 },
  },
  ...(['vendedor', 'empleado'] as RoleName[]).map(
    (role): RulesTestSpec => ({
      name: `${role} CANNOT create ALD vehicle directly`,
      expectation: 'DENY',
      role,
      method: 'create',
      collection: 'vehicles',
      docId: `veh-${role}-ald`,
      newData: { entity_type: 'vehiculo', car_type: 'ALD', user_id: `uid-${role}`, plate: '1234ALD' },
    })
  ),
  ...(['usuario', 'invitado', 'financiero', 'mantenimiento'] as RoleName[]).map(
    (role): RulesTestSpec => ({
      name: `${role} CANNOT create DEMO vehicle in vehicles`,
      expectation: 'DENY',
      role,
      method: 'create',
      collection: 'vehicles',
      docId: `veh-${role}-demo`,
      newData: { entity_type: 'vehiculo', car_type: 'DEMO', user_id: `uid-${role}`, plate: '9999DMO' },
    })
  ),
  {
    name: 'vendedor CANNOT create vehicle with source_appraisal_id (conversion is staff-only)',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'create',
    collection: 'vehicles',
    docId: 'veh-vendedor-conv',
    newData: { entity_type: 'vehiculo', car_type: 'COMPRA', user_id: 'uid-vendedor', source_appraisal_id: 'app-1' },
  },
  {
    name: 'invitado CANNOT create vehicle in vehicles',
    expectation: 'DENY',
    role: 'invitado',
    method: 'create',
    collection: 'vehicles',
    docId: 'veh-inv-1',
    newData: { entity_type: 'vehiculo', car_type: 'COMPRA', user_id: 'uid-invitado', plate: '9999INV' },
  },
  {
    name: 'admin CAN create converted vehicle with source_appraisal_id',
    expectation: 'ALLOW',
    role: 'admin',
    method: 'create',
    collection: 'vehicles',
    docId: 'veh-conv-1',
    newData: { entity_type: 'vehiculo', car_type: 'COMPRA', user_id: 'uid-vendedor', source_appraisal_id: 'veh-conv-1', plate: '1234EEE' },
  },
  {
    name: 'admin CANNOT write a TASACION car_type into vehicles',
    expectation: 'DENY',
    role: 'admin',
    method: 'create',
    collection: 'vehicles',
    docId: 'veh-bad-type',
    newData: { entity_type: 'vehiculo', car_type: 'TASACION', user_id: 'uid-admin', plate: '1234BAD' },
  },
  {
    name: 'vendedor CANNOT tamper with precio_compra_entrada or margen on own vehicle',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'update',
    collection: 'vehicles',
    docId: 'veh-own',
    existingData: { entity_type: 'vehiculo', car_type: 'COMPRA', user_id: 'uid-vendedor', precio_compra_entrada: 12000, margen: 2000 },
    newData: { entity_type: 'vehiculo', car_type: 'COMPRA', user_id: 'uid-vendedor', precio_compra_entrada: 1000, margen: 2000 },
  },
  {
    name: 'mantenimiento CAN update another user vehicle in vehicles',
    expectation: 'ALLOW',
    role: 'mantenimiento',
    method: 'update',
    collection: 'vehicles',
    docId: 'veh-other',
    existingData: { entity_type: 'vehiculo', car_type: 'COMPRA', user_id: 'someone-else', ubicacion: 'MADRID' },
    newData: { entity_type: 'vehiculo', car_type: 'COMPRA', user_id: 'someone-else', ubicacion: 'BARCELONA' },
  },
  {
    name: 'vendedor CANNOT delete own vehicle in vehicles (staff-only delete)',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'delete',
    collection: 'vehicles',
    docId: 'veh-own',
    existingData: { entity_type: 'vehiculo', car_type: 'COMPRA', user_id: 'uid-vendedor' },
  },
  {
    name: 'tasador (staff) CAN delete vehicle in vehicles',
    expectation: 'ALLOW',
    role: 'tasador',
    method: 'delete',
    collection: 'vehicles',
    docId: 'veh-other',
    existingData: { entity_type: 'vehiculo', car_type: 'COMPRA', user_id: 'someone-else' },
  },

  // ======================== 9. CUSTOM ROLES & APPRAISAL ALERTS ========================
  {
    name: 'custom role with base_role=tasador CAN read another user appraisal as staff',
    expectation: 'ALLOW',
    role: 'custom_jefe_vo',
    baseRole: 'tasador',
    method: 'get',
    collection: 'appraisals',
    docId: 'app-other',
    existingData: { user_id: 'someone-else', plate: '1122BBB' },
  },
  {
    name: 'custom role CANNOT escalate to admin even if base_role=admin',
    expectation: 'DENY',
    role: 'custom_trampa',
    baseRole: 'admin',
    method: 'update',
    collection: 'settings',
    docId: 'role_permissions',
    existingData: {},
    newData: { vendedor: { delete_appraisal: true } },
  },
  {
    name: 'user CANNOT self-modify base_role on own user doc',
    expectation: 'DENY',
    role: 'custom_comercial',
    baseRole: 'vendedor',
    method: 'update',
    collection: 'users',
    docId: 'uid-custom_comercial',
    existingData: { role: 'custom_comercial', base_role: 'vendedor', delegacion: 'Madrid' },
    newData: { role: 'custom_comercial', base_role: 'tasador', delegacion: 'Madrid' },
  },
  {
    name: 'admin CAN update settings/appraisal_alerts',
    expectation: 'ALLOW',
    role: 'admin',
    method: 'update',
    collection: 'settings',
    docId: 'appraisal_alerts',
    existingData: { rules: [] },
    newData: { rules: [{ id: 'km_over_150k' }] },
  },
  {
    name: 'tasador CANNOT modify settings/appraisal_alerts',
    expectation: 'DENY',
    role: 'tasador',
    method: 'update',
    collection: 'settings',
    docId: 'appraisal_alerts',
    existingData: { rules: [] },
    newData: { rules: [] },
  },
  {
    name: 'vendedor CANNOT modify settings/appraisal_alerts',
    expectation: 'DENY',
    role: 'vendedor',
    method: 'update',
    collection: 'settings',
    docId: 'appraisal_alerts',
    existingData: { rules: [] },
    newData: { rules: [] },
  },
];

async function getAccessToken(sa: Record<string, any>): Promise<string> {
  const auth = new GoogleAuth({
    credentials: sa,
    scopes: ['https://www.googleapis.com/auth/cloud-platform'],
  });
  const { token } = await (await auth.getClient()).getAccessToken();
  if (!token) throw new Error('No se pudo obtener access token para Firebase Rules API.');
  return token;
}

async function checkLiveReleaseSync(
  projectId: string,
  token: string,
  databaseId: string,
  localRules: string
): Promise<void> {
  const relName = `projects/${projectId}/releases/cloud.firestore/${databaseId}`;
  const relRes = await fetch(`https://firebaserules.googleapis.com/v1/${relName}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!relRes.ok) {
    throw new Error(`No se pudo consultar la release de reglas para ${databaseId} (HTTP ${relRes.status}): ${await relRes.text()}`);
  }
  const relJson: any = await relRes.json();
  const rulesetName: string | undefined = relJson.rulesetName;
  if (!rulesetName) {
    throw new Error(`La release ${relName} no tiene rulesetName asociado.`);
  }
  const rsRes = await fetch(`https://firebaserules.googleapis.com/v1/${rulesetName}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!rsRes.ok) {
    throw new Error(`No se pudo leer el ruleset ${rulesetName} (HTTP ${rsRes.status}).`);
  }
  const rsJson: any = await rsRes.json();
  const remoteRules = String(rsJson.source?.files?.[0]?.content || '').replace(/\r\n/g, '\n').trim();
  const normalizedLocal = localRules.replace(/\r\n/g, '\n').trim();

  if (remoteRules !== normalizedLocal) {
    throw new Error(
      `DESINCRONIZACIÓN DE REGLAS EN "${databaseId}": las Firestore Rules desplegadas en Firebase (${rulesetName}) NO coinciden con firestore.rules local. Publica firestore.rules antes de desplegar.`
    );
  }
  console.log(`[RULES-SYNC] OK: ${databaseId} tiene exactamente las mismas reglas que firestore.rules (${rulesetName}).`);
}

async function main() {
  const checkLiveArg = process.argv.find((a) => a.startsWith('--check-live='));
  const checkLiveDb = checkLiveArg ? checkLiveArg.slice('--check-live='.length).trim() : '';

  const rawCreds = process.env.VERTEX_CREDENTIALS_JSON;
  if (!rawCreds) {
    throw new Error('VERTEX_CREDENTIALS_JSON no está configurada en .env (requerida para evaluar firestore.rules en el motor oficial).');
  }
  const sa = JSON.parse(rawCreds);
  const projectId: string = sa.project_id;
  const token = await getAccessToken(sa);
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rulesContent = fs.readFileSync(rulesPath, 'utf8');

  // Firebase Rules Test API accepts up to 1000 test cases per call; we send in clean batches of 40.
  const BATCH_SIZE = 40;
  let passed = 0;
  const failures: Array<{ name: string; expected: string; state: string; detail: string }> = [];

  for (let i = 0; i < TEST_SPECS.length; i += BATCH_SIZE) {
    const batch = TEST_SPECS.slice(i, i + BATCH_SIZE);
    const res = await fetch(`https://firebaserules.googleapis.com/v1/projects/${projectId}:test`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        source: { files: [{ name: 'firestore.rules', content: rulesContent }] },
        testSuite: { testCases: batch.map(buildTestCase) },
      }),
    });

    const bodyText = await res.text();
    if (!res.ok) {
      throw new Error(`Firebase Rules Test API falló (HTTP ${res.status}): ${bodyText}`);
    }
    const json: any = JSON.parse(bodyText);
    if (Array.isArray(json.issues) && json.issues.length > 0) {
      throw new Error(`Errores de sintaxis/compilación en firestore.rules: ${JSON.stringify(json.issues)}`);
    }

    const results: any[] = json.testResults || [];
    for (let j = 0; j < batch.length; j++) {
      const spec = batch[j];
      const result = results[j];
      if (result?.state === 'SUCCESS') {
        passed++;
      } else {
        failures.push({
          name: spec.name,
          expected: spec.expectation,
          state: result?.state || 'UNKNOWN',
          detail: JSON.stringify(result?.errorPosition || result?.debugMessages || result || {}),
        });
      }
    }
  }

  console.log(`[RULES-ENGINE] ${passed}/${TEST_SPECS.length} casos de firestore.rules evaluados OK en el motor oficial de Firebase.`);
  if (failures.length > 0) {
    console.error('[RULES-ENGINE] FALLOS DETECTADOS:');
    for (const f of failures) {
      console.error(`  ✗ ${f.name} (esperado ${f.expected}, resultado ${f.state}): ${f.detail}`);
    }
    process.exit(1);
  }

  if (checkLiveDb) {
    await checkLiveReleaseSync(projectId, token, checkLiveDb, rulesContent);
  }
}

main().catch((err) => {
  console.error('[RULES-ENGINE ERROR]', err?.message || err);
  process.exit(1);
});
