// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Firestore Security Rules Hardening', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  it('blocks self-privilege escalation in users/{userId} and restricts create/delete to admins', () => {
    const usersBlock = rules.match(/match \/users\/\{userId\}\s*\{[\s\S]*?\n\s*\}/)?.[0] || '';
    expect(usersBlock).toContain('allow create: if isAdmin();');
    expect(usersBlock).toContain('allow delete: if isAdmin();');
    expect(usersBlock).toContain('affectedKeys().hasAny([');
    expect(usersBlock).toContain("'role'");
    expect(usersBlock).toContain("'base_role'");
    expect(usersBlock).toContain("'ver_datos_financieros'");
  });

  it('denies all client access to legacy auth_credentials and settings/admin_fallback', () => {
    expect(rules).toMatch(/match \/auth_credentials\/\{docId\}\s*\{\s*allow read, write: if false;\s*\}/);
    const settingsBlock = rules.match(/match \/settings\/\{settingId\}\s*\{[\s\S]*?\n\s*\}/)?.[0] || '';
    expect(settingsBlock).toContain("settingId != 'admin_fallback'");
    expect(settingsBlock).toContain('!isSensitiveSetting(settingId)');
    expect(settingsBlock).toContain("settingId != 'role_permissions'");
    expect(settingsBlock).toContain("settingId != 'appraisal_alerts'");
    expect(rules).toContain("'renting_config'");
    expect(rules).toContain("'walcu_integration'");
    expect(rules).toContain("'ald_config'");
  });

  it('protects appraisals ownership and valuation fields on create/update', () => {
    const appraisalsBlock = rules.match(/match \/appraisals\/\{appraisalId\}\s*\{[\s\S]*?\n\s*\}/)?.[0] || '';
    expect(appraisalsBlock).toContain("request.resource.data.get('user_id', request.resource.data.get('userId', '')) == request.auth.uid");
    expect(appraisalsBlock).toContain("'valuation_data'");
    expect(appraisalsBlock).toContain("'final_offer'");
    expect(appraisalsBlock).toContain("'precio_compra_entrada'");
    expect(appraisalsBlock).toContain("getEffectiveRuleRole() != 'invitado'");
  });

  it('restricts carfax_reports, sent_leads, and maquetacion_executions beyond bare isSignedIn()', () => {
    const carfaxBlock = rules.match(/match \/carfax_reports\/\{reportId\}\s*\{[\s\S]*?\n\s*\}/)?.[0] || '';
    expect(carfaxBlock).toContain('isStaff()');
    expect(carfaxBlock).not.toMatch(/allow read:\s*if isSignedIn\(\);/);

    const leadsBlock = rules.match(/match \/sent_leads\/\{leadId\}\s*\{[\s\S]*?\n\s*\}/)?.[0] || '';
    expect(leadsBlock).toContain("allow read: if isSignedIn() && (isStaff() || getEffectiveRuleRole() == 'empleado');");
    expect(leadsBlock).toContain("getEffectiveRuleRole() != 'invitado'");

    const maqBlock = rules.match(/match \/maquetacion_executions\/\{executionId\}\s*\{[\s\S]*?\n\s*\}/)?.[0] || '';
    expect(maqBlock).toContain("getEffectiveRuleRole() != 'invitado'");
  });
});
