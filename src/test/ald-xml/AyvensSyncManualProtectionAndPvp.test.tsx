import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import PurchaseLogisticsForm from '../../components/PurchaseLogisticsForm';

describe('Ayvens / Kaavan Sync manual modification protection logic', () => {
  function getVehicleManuallyModifiedFields(docData: any): Set<string> {
    const modified = new Set<string>();
    if (!docData) return modified;

    const addFieldWithAliases = (field: string) => {
      if (!field) return;
      const clean = field.trim();
      modified.add(clean);
      if (clean === 'pvp_contado' || clean === 'sale_price' || clean === 'price') {
        modified.add('pvp_contado');
        modified.add('sale_price');
        modified.add('price');
        modified.add('finalOffer');
      }
      if (clean === 'ubicacion' || clean === 'location') {
        modified.add('ubicacion');
        modified.add('location');
      }
      if (clean === 'km' || clean === 'kilometros') {
        modified.add('km');
        modified.add('kilometros');
      }
      if (clean === 'fuel' || clean === 'combustible') {
        modified.add('fuel');
        modified.add('combustible');
      }
      if (clean === 'plate' || clean === 'matricula') {
        modified.add('plate');
        modified.add('matricula');
      }
      if (clean === 'status' || clean === 'estado') {
        modified.add('status');
        modified.add('estado');
      }
      if (clean === 'precio_compra' || clean === 'precio_compra_entrada') {
        modified.add('precio_compra');
        modified.add('precio_compra_entrada');
      }
      if (clean === 'trim_level' || clean === 'version') {
        modified.add('trim_level');
        modified.add('version');
      }
    };

    if (Array.isArray(docData.manually_modified_fields)) {
      docData.manually_modified_fields.forEach((f: any) => {
        if (typeof f === 'string') addFieldWithAliases(f);
      });
    }

    if (Array.isArray(docData.vehicle_history)) {
      docData.vehicle_history.forEach((entry: any) => {
        if (!entry) return;
        const userName = String(entry.user_name || '').toLowerCase();
        const userId = String(entry.user_id || '').toLowerCase();
        const isSystem = userName.includes('sistema ald') || 
                         userName.includes('sincronización de stock') || 
                         userName.includes('sincronizacion de stock') || 
                         userName.includes('cron') || 
                         userName.includes('sistema') ||
                         userId === 'system' || 
                         userId === 'cron' || 
                         userId === 'admin-system-uid';
        if (!isSystem && entry.changes && typeof entry.changes === 'object') {
          Object.keys(entry.changes).forEach(k => addFieldWithAliases(k));
        }
      });
    }

    return modified;
  }

  function applySyncUpdate(existingDocData: any, incomingFeedData: any) {
    const manuallyModified = getVehicleManuallyModifiedFields(existingDocData);
    const updatePayload: any = {};

    const syncDirectFields = [
      'brand_model', 'plate', 'vin', 'km', 'fuel',
      'year', 'reg_date', 'color', 'doors', 'transmission', 'cv', 'engine_cc',
      'carroceria', 'location', 'interior', 'pvp_contado', 'sale_price', 'precio_financiado'
    ];

    syncDirectFields.forEach(field => {
      if (manuallyModified.has(field)) {
        if (existingDocData[field] !== undefined) {
          updatePayload[field] = existingDocData[field];
        }
      } else {
        const newVal = incomingFeedData[field];
        if (newVal !== undefined && newVal !== null && newVal !== '') {
          updatePayload[field] = newVal;
        } else if (existingDocData[field] !== undefined) {
          updatePayload[field] = existingDocData[field];
        }
      }
    });

    return updatePayload;
  }

  it('preserves human manually modified fields (e.g., km, plate) and does NOT overwrite them with feed values', () => {
    const existingDocData = {
      plate: '0047LYN',
      km: 90000,
      color: 'Blanco',
      vehicle_history: [
        {
          date: '2026-03-01T10:00:00.000Z',
          user_name: 'Juan Perez',
          user_id: 'user-123',
          changes: {
            km: { old: 85000, new: 90000 }
          }
        }
      ]
    };

    const incomingFeedData = {
      plate: '0047LYN',
      km: 105178, // Changed in feed
      color: 'Gris Artense', // Changed in feed
      pvp_contado: 14590,
      sale_price: 14590
    };

    const result = applySyncUpdate(existingDocData, incomingFeedData);

    // km was manually modified by Juan Perez -> MUST NOT be overwritten!
    expect(result.km).toBe(90000);

    // color was NOT manually modified -> MUST be updated from feed!
    expect(result.color).toBe('Gris Artense');

    // price was NOT manually modified -> MUST be updated from feed!
    expect(result.pvp_contado).toBe(14590);
  });

  it('updates fields from feed if previous updates were only from system/cron sync', () => {
    const existingDocData = {
      plate: '0047LYN',
      km: 100000,
      pvp_contado: 15990,
      vehicle_history: [
        {
          date: '2026-03-01T10:00:00.000Z',
          user_name: 'Sistema ALD',
          user_id: 'system',
          changes: {
            km: { old: 95000, new: 100000 }
          }
        }
      ]
    };

    const incomingFeedData = {
      plate: '0047LYN',
      km: 105178,
      pvp_contado: 14590,
      sale_price: 14590
    };

    const result = applySyncUpdate(existingDocData, incomingFeedData);

    // Both km and pvp_contado were not human-edited -> MUST be updated!
    expect(result.km).toBe(105178);
    expect(result.pvp_contado).toBe(14590);
  });

  it('preserves fields explicitly listed in manually_modified_fields', () => {
    const existingDocData = {
      plate: '0047LYN',
      color: 'Azul Personalizado',
      pvp_contado: 13900,
      manually_modified_fields: ['color', 'pvp_contado']
    };

    const incomingFeedData = {
      plate: '0047LYN',
      color: 'Blanco Banquise',
      km: 105178,
      pvp_contado: 14590
    };

    const result = applySyncUpdate(existingDocData, incomingFeedData);

    expect(result.color).toBe('Azul Personalizado');
    expect(result.pvp_contado).toBe(13900);
    expect(result.km).toBe(105178);
  });
});

describe('PurchaseLogisticsForm PVP Contado display with fallbacks', () => {
  it('displays price from valuation_data.finalOffer when pvp_contado and sale_price are missing', () => {
    const mockFormData = {
      client_name: 'Ayvens',
      car_type: 'ALD',
      plate: '0047LYN',
      valuation_data: {
        finalOffer: 14590
      }
    } as any;

    render(
      <PurchaseLogisticsForm
        formData={mockFormData}
        setFormData={vi.fn()}
        isEditing={false}
        usersMap={{}}
        usersRolesMap={{}}
        catalogs={{ concesionarios: [], orígenes: [], estadosCoche: [] } as any}
      />
    );

    // The text 14.590 € should be rendered
    expect(screen.getAllByText('14.590 €').length).toBeGreaterThan(0);
  });

  it('displays price from car_features.price when pvp_contado and valuation_data are missing', () => {
    const mockFormData = {
      client_name: 'Ayvens',
      plate: '0047LYN',
      car_features: {
        price: 14590
      }
    } as any;

    render(
      <PurchaseLogisticsForm
        formData={mockFormData}
        setFormData={vi.fn()}
        isEditing={false}
        usersMap={{}}
        usersRolesMap={{}}
        catalogs={{ concesionarios: [], orígenes: [], estadosCoche: [] } as any}
      />
    );

    expect(screen.getAllByText('14.590 €').length).toBeGreaterThan(0);
  });
});
