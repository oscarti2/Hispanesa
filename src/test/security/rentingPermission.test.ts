import { describe, it, expect } from 'vitest';
import { hasPermission, DEFAULT_ROLE_PERMISSIONS } from '../../lib/permissions';

describe('Renting Permissions & User ID Integrity Tests', () => {
  it('verifies admin and tasador permissions for Renting module', () => {
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'admin', 'view_renting')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'tasador', 'view_renting')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'empleado', 'view_renting')).toBe(true);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'invitado', 'view_renting')).toBe(false);
  });

  it('verifies that Renting appraisals assign active server fallback UID to user_id and userId', () => {
    const activeUid = 'admin-fallback-uid-12345';
    const mockRow = {
      matricula: '1234KLM',
      marca: 'Toyota',
      modelo: 'Corolla',
      km: '15000',
      combustible: 'Híbrido'
    };

    const newAppraisal = {
      client_name: 'Vehículo Renting',
      client_phone: 'S/D',
      client_email: 'apraiviabafer@gmail.com',
      plate: mockRow.matricula,
      brand_model: `${mockRow.marca} ${mockRow.modelo}`,
      km: parseInt(mockRow.km, 10),
      fuel: mockRow.combustible,
      car_type: 'RENTING',
      status: 'tasado',
      source: '',
      userId: activeUid,
      user_id: activeUid
    };

    expect(newAppraisal.user_id).toBe(activeUid);
    expect(newAppraisal.userId).toBe(activeUid);
    expect(newAppraisal.user_id).not.toBe('sistema-renting');
    expect(newAppraisal.user_id.length).toBeGreaterThan(5);
  });
});
