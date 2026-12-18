import { describe, it, expect } from 'vitest';
import { hasPermission, DEFAULT_ROLE_PERMISSIONS } from '../../lib/permissions';
import { Appraisal } from '../../types';
import * as XLSX from 'xlsx';

describe('Renting Feature Tests', () => {
  describe('Permissions for view_renting', () => {
    it('admin should have view_renting permission', () => {
      expect(hasPermission(null, 'admin', 'view_renting')).toBe(true);
      expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'admin', 'view_renting')).toBe(true);
    });

    it('tasador should have view_renting permission by default', () => {
      expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'tasador', 'view_renting')).toBe(true);
    });

    it('invitado should not have view_renting permission by default', () => {
      expect(hasPermission(DEFAULT_ROLE_PERMISSIONS as any, 'invitado', 'view_renting')).toBe(false);
    });
  });

  describe('Renting XLSX and CSV Parsing', () => {
    it('successfully generates and parses XLSX spreadsheet data', () => {
      const data = [
        { Matricula: '1234ABC', Marca: 'Toyota', Modelo: 'Yaris', Km: 25000, Precio: 14500, Bastidor: 'VN123456789' },
        { Matricula: '5678DEF', Marca: 'Lexus', Modelo: 'UX250h', Km: 18000, Precio: 26000, Bastidor: 'VN987654321' }
      ];
      const worksheet = XLSX.utils.json_to_sheet(data);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'RentingVehicles');
      const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' });

      // Read back using XLSX.read
      const readWb = XLSX.read(excelBuffer, { type: 'buffer' });
      const readSheet = readWb.Sheets[readWb.SheetNames[0]];
      const rows: any[] = XLSX.utils.sheet_to_json(readSheet);

      expect(rows.length).toBe(2);
      expect(rows[0].Matricula).toBe('1234ABC');
      expect(rows[0].Marca).toBe('Toyota');
      expect(rows[1].Modelo).toBe('UX250h');
    });
  });

  describe('Renting Car Type Appraisal Type', () => {
    it('supports RENTING car_type on Appraisal object', () => {
      const rentingItem: Appraisal = {
        id: 'renting-123',
        client_name: 'Vehículo Renting',
        client_phone: 'S/D',
        client_email: 'apraiviabafer@gmail.com',
        plate: '9999XYZ',
        brand_model: 'Toyota Yaris Hybrid',
        km: 12000,
        fuel: 'Híbrido',
        reg_date: '2023-01-10',
        vin: 'VN9999999999',
        trim_level: 'Active',
        has_iva: true,
        tested: false,
        tested_by: '',
        bought: true,
        car_type: 'RENTING',
        status: 'comprado',
        source: '',
        valuation_data: { reconditioning: 0, otherExpenses: 0, finalOffer: 15000, observations: '' },
        checklist: { mechanical: {}, bodywork: {}, observations: '', tires: { frontLeft: 100, frontRight: 100, rearLeft: 100, rearRight: 100 } },
        photos: [],
        signatures: { client: null, appraiser: null }
      };

      expect(rentingItem.car_type).toBe('RENTING');
      expect(rentingItem.source).toBe('');
      expect(rentingItem.bought).toBe(true);
    });
  });
});
