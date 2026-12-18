import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  formatStockCardTitle,
  getVehicleVersion,
  getVehicleColor,
  getVehicleYear,
  getVehicleKm,
  getVehicleStockPrice,
} from '../../utils/vehicleFilters';
import {
  APPRAISAL_LIST_SELECT_FIELDS,
  parseAppraisalsPageQuery,
  queryAppraisalsPage,
} from '../../server/appraisalsRepository';
import { stripFinancialFieldsIfUnauthorized, CAMPOS_FINANCIEROS } from '../../lib/permissions';

vi.mock('../../services/catalogService', () => ({ getCatalogItems: vi.fn(async () => []) }));
vi.mock('../../services/warrantyService', () => ({
  calculateWarrantyMonths: () => ({ months: 12, label: '12 Meses', isSpecialBrand: false }),
  getWarrantyConfig: vi.fn(async () => ({})),
  DEFAULT_WARRANTY_CONFIG: {},
}));
vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'u-1', email: 'v@bafer.com', getIdToken: vi.fn(async () => 'tok') } },
}));
vi.mock('firebase/firestore', () => ({
  doc: vi.fn(),
  onSnapshot: vi.fn(() => () => {}),
}));
vi.mock('../../services/geminiService', () => ({
  validateVehiclePhoto: vi.fn(),
  classifyPhotos: vi.fn(),
  uploadPhotoToGCS: vi.fn(),
  deletePhotoFromGCS: vi.fn(async () => undefined),
  analyzeImageForDamages: vi.fn(),
}));

import PurchaseLogisticsForm from '../../components/PurchaseLogisticsForm';
import PhotoModule from '../../components/PhotoModule';
import DamagePhotosModule from '../../components/DamagePhotosModule';
import * as geminiService from '../../services/geminiService';

const sampleStock = [
  {
    id: 'v-1',
    entity_type: 'vehiculo',
    car_type: 'COMPRA',
    status: 'comprado',
    bought: true,
    plate: '8330NVJ',
    brand_model: 'TOYOTA COROLLA CROSS',
    brand: 'TOYOTA',
    model: 'COROLLA CROSS',
    trim_level: '200H STYLE',
    color: 'Blanco Perlado',
    km: 10,
    pvp_contado: 36990,
    reg_date: '2026-02-10',
    estado_coche: 'EXPOSICIÓN',
    estado_venta: 'Pendiente',
    concesionario: 'TOYOTA BURGOS',
    sociedad: 'GRUPO BAFER',
    tipo_iva: 'IVA (21%)',
    iva: 5200,
    precio_compra_entrada: 29000,
    margen: 2790,
  },
  {
    id: 'v-2',
    entity_type: 'vehiculo',
    car_type: 'COMPRA',
    status: 'comprado',
    bought: true,
    plate: '1122KLM',
    brand_model: 'TOYOTA YARIS',
    brand: 'TOYOTA',
    model: 'YARIS',
    trim_level: '120H ACTIVE TECH',
    car_features: { color: 'AZUL' },
    km: 48000,
    pvp_contado: 18500,
    reg_date: '2021-06-15',
    estado_coche: 'TALLER',
    estado_venta: 'En venta',
    concesionario: 'TOYOTA BURGOS',
    sociedad: 'GRUPO BAFER',
    tipo_iva: 'REBU',
    iva: 0,
    precio_compra_entrada: 14500,
    margen: 4000,
  },
  {
    id: 'v-3',
    entity_type: 'vehiculo',
    car_type: 'COMPRA',
    status: 'comprado',
    bought: true,
    plate: '9988MNP',
    brand_model: 'LEXUS UX 250H',
    brand: 'LEXUS',
    model: 'UX 250H',
    trim_level: 'F SPORT',
    color: 'BLANCO PERLADO',
    km: 22000,
    pvp_contado: 31900,
    reg_date: '2023-11-05',
    estado_coche: 'EXPOSICIÓN',
    estado_venta: 'En venta',
    concesionario: 'LEXUS BURGOS',
    sociedad: 'GRUPO BAFER',
    tipo_iva: 'IVA (21%)',
    iva: 4600,
    precio_compra_entrada: 24500,
    margen: 2800,
  },
];

describe('Cambio 1: Filtros comerciales de Stock (kms, precio, año, versión, color, estado coche)', () => {
  it('parseAppraisalsPageQuery parsea rangos numéricos, versiones y colores', () => {
    const q = parseAppraisalsPageQuery({
      tab: 'ald',
      versions: '["200H STYLE"]',
      colors: '["Blanco Perlado"]',
      excludeColor: '1',
      kmMin: '1000',
      kmMax: '50000',
      priceMin: '15000',
      priceMax: '35000',
      yearMin: '2021',
      yearMax: '2025',
    });
    expect(q.versions).toEqual(['200H STYLE']);
    expect(q.colors).toEqual(['Blanco Perlado']);
    expect(q.excludeColor).toBe(true);
    expect(q.kmMin).toBe(1000);
    expect(q.kmMax).toBe(50000);
    expect(q.priceMin).toBe(15000);
    expect(q.priceMax).toBe(35000);
    expect(q.yearMin).toBe(2021);
    expect(q.yearMax).toBe(2025);
  });

  it('queryAppraisalsPage filtra por kms, precio, año, versión, color y devuelve filterOptions.versions y filterOptions.colors', () => {
    const adminUser = { uid: 'admin-1', role: 'admin' };

    const byPriceAndKm = queryAppraisalsPage(sampleStock, adminUser, null, {
      tab: 'ald',
      page: 1,
      pageSize: 10,
      priceMax: 33000,
      kmMax: 30000,
    });
    expect(byPriceAndKm.appraisals.map((a) => a.id)).toEqual(['v-3']);

    const byYear = queryAppraisalsPage(sampleStock, adminUser, null, {
      tab: 'ald',
      page: 1,
      pageSize: 10,
      yearMin: 2022,
      yearMax: 2026,
    });
    expect(byYear.appraisals.map((a) => a.id)).toEqual(['v-1', 'v-3']);

    const byVersionAndBrand = queryAppraisalsPage(sampleStock, adminUser, null, {
      tab: 'ald',
      page: 1,
      pageSize: 10,
      brands: ['TOYOTA'],
      models: ['COROLLA CROSS'],
      versions: ['200H STYLE'],
    });
    expect(byVersionAndBrand.appraisals.map((a) => a.id)).toEqual(['v-1']);
    expect((byVersionAndBrand.filterOptions.versions || []).map((v) => v.value)).toEqual(['200H STYLE']);

    // Color filter (case-insensitive deduplicated options + include/exclude)
    const byColor = queryAppraisalsPage(sampleStock, adminUser, null, {
      tab: 'ald',
      page: 1,
      pageSize: 10,
      colors: ['Blanco Perlado'],
    });
    expect(byColor.appraisals.map((a) => a.id)).toEqual(['v-1', 'v-3']);
    expect((byColor.filterOptions.colors || []).map((c) => c.value)).toEqual(['AZUL', 'Blanco Perlado']);

    const excludeBlue = queryAppraisalsPage(sampleStock, adminUser, null, {
      tab: 'ald',
      page: 1,
      pageSize: 10,
      colors: ['azul'],
      excludeColor: true,
    });
    expect(excludeBlue.appraisals.map((a) => a.id)).toEqual(['v-1', 'v-3']);
  });

  it('helpers extraen año, kms, precio, versión y color con resiliencia', () => {
    expect(getVehicleVersion({ trim_level: '200H STYLE' })).toBe('200H STYLE');
    expect(getVehicleColor({ color: '  Blanco  Perlado ' })).toBe('Blanco Perlado');
    expect(getVehicleColor({ car_features: { color: 'Rojo' } })).toBe('Rojo');
    expect(getVehicleColor({})).toBe('');
    expect(getVehicleYear({ reg_date: '2024-03-10' })).toBe(2024);
    expect(getVehicleYear({ year: 2022 })).toBe(2022);
    expect(getVehicleKm({ km: 15000 })).toBe(15000);
    expect(getVehicleStockPrice({ pvp_contado: 25900 })).toBe(25900);
  });
});

describe('Cambio 2: Título con versión y Tipo de IVA visible en tarjeta de Stock', () => {
  it('formatStockCardTitle añade " - versión" sin duplicar marca/modelo ni dejar guion vacío', () => {
    expect(formatStockCardTitle({ brand_model: 'TOYOTA COROLLA CROSS', trim_level: '200H STYLE' }))
      .toBe('TOYOTA COROLLA CROSS - 200H STYLE');
    expect(formatStockCardTitle({ brand_model: 'TOYOTA COROLLA CROSS 200H STYLE', trim_level: '200H STYLE' }))
      .toBe('TOYOTA COROLLA CROSS 200H STYLE');
    expect(formatStockCardTitle({ brand_model: 'TOYOTA COROLLA CROSS', trim_level: '' }))
      .toBe('TOYOTA COROLLA CROSS');
    expect(formatStockCardTitle({ brand_model: 'AUDI Q2', version: 'Advanced 30 TDI' }))
      .toBe('AUDI Q2 - Advanced 30 TDI');

    // Deduplicación de prefijos redundantes de marca/modelo en trim_level
    expect(formatStockCardTitle({ brand_model: 'TOYOTA YARIS', trim_level: 'YARIS 120H ACTIVE PLUS' }))
      .toBe('TOYOTA YARIS - 120H ACTIVE PLUS');
    expect(formatStockCardTitle({ brand_model: 'TOYOTA COROLLA', trim_level: 'COROLLA 1.9D 75CV' }))
      .toBe('TOYOTA COROLLA - 1.9D 75CV');
    expect(formatStockCardTitle({ brand_model: 'TOYOTA C-HR', trim_level: 'C-HR 125H ADVANCE' }))
      .toBe('TOYOTA C-HR - 125H ADVANCE');
    expect(formatStockCardTitle({ brand_model: 'TOYOTA YARIS CROSS', trim_level: 'YARIS CROSS ACTIVE TECH' }))
      .toBe('TOYOTA YARIS CROSS - ACTIVE TECH');
    expect(formatStockCardTitle({ brand_model: 'VOLVO XC 40', trim_level: 'XC40 D3 INSCRIPTION' }))
      .toBe('VOLVO XC 40 - D3 INSCRIPTION');
    expect(formatStockCardTitle({ brand_model: 'LEXUS NX 300H', trim_level: 'NX300H EXECUTIVE 4WD' }))
      .toBe('LEXUS NX 300H - EXECUTIVE 4WD');
    expect(formatStockCardTitle({ brand_model: 'HYUNDAI TUCSON', trim_level: 'HYUNDAI TUCSON TUCSON TGDI 1.6 4X4' }))
      .toBe('HYUNDAI TUCSON - TGDI 1.6 4X4');
    expect(formatStockCardTitle({ brand_model: 'TOYOTA COROLLA', trim_level: 'TOYOTA COROLLA' }))
      .toBe('TOYOTA COROLLA');
    // No recorta coincidencias parciales dentro de una palabra (420 != 420D)
    expect(formatStockCardTitle({ brand_model: 'BMW 420', trim_level: '420D CABRIO' }))
      .toBe('BMW 420 - 420D CABRIO');
  });

  it('proyecta tipo_iva en el listado y NO lo oculta al vendedor, manteniendo ocultos iva (€) y costes', () => {
    expect(APPRAISAL_LIST_SELECT_FIELDS).toContain('tipo_iva');
    expect(CAMPOS_FINANCIEROS).not.toContain('tipo_iva');
    expect(CAMPOS_FINANCIEROS).toContain('iva');

    const page = queryAppraisalsPage(sampleStock, { uid: 'v-1', role: 'vendedor' }, null, {
      tab: 'ald',
      page: 1,
      pageSize: 10,
    });
    expect(page.appraisals[0].tipo_iva).toBe('IVA (21%)');

    const sanitized = stripFinancialFieldsIfUnauthorized(sampleStock[0], {
      role: 'vendedor',
      ver_datos_financieros: false,
    });
    expect(sanitized.tipo_iva).toBe('IVA (21%)');
    expect(sanitized.iva).toBeUndefined();
    expect(sanitized.precio_compra_entrada).toBeUndefined();
    expect(sanitized.margen).toBeUndefined();
  });
});

describe('Cambio 3: Tipo de IVA solo lectura dentro de Datos de Venta', () => {
  const catalogs = { sociedades: [], origenes: [], estados_coche: [], ubicaciones: [], estados_venta: [] };
  const vendedor: any = { id: 'vend-1', username: 'vendedor', role: 'vendedor', ver_datos_financieros: false };
  const coche: any = {
    pvp_contado: 36990,
    descuento_financiacion: 2000,
    tipo_iva: 'REBU',
    precio_compra_entrada: 29000,
    margen: 4500,
  };

  it('muestra Tipo de IVA en Datos de Venta en modo lectura y edición sin permitir editarlo al vendedor', () => {
    const { rerender } = render(
      <PurchaseLogisticsForm formData={coche} catalogs={catalogs} user={vendedor} isEditing={false} />
    );
    const readBox = screen.getByTestId('datos-venta-tipo-iva');
    expect(readBox.textContent).toBe('REBU');
    expect(readBox.tagName).toBe('DIV');

    rerender(
      <PurchaseLogisticsForm
        formData={coche}
        setFormData={vi.fn()}
        catalogs={catalogs}
        user={vendedor}
        isEditing={true}
      />
    );
    const editReadOnlyBox = screen.getByTestId('datos-venta-tipo-iva');
    expect(editReadOnlyBox.textContent).toBe('REBU');
    expect(editReadOnlyBox.tagName).toBe('DIV');
    // El selector editable de Tipo IVA sigue oculto para el vendedor sin datos financieros
    expect(screen.queryByRole('combobox', { name: /Tipo IVA/i })).toBeNull();
  });
});

describe('Cambio 4: Pop-up de confirmación al borrar fotos (PhotoModule y DamagePhotosModule)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('PhotoModule pide confirmación antes de borrar y respeta Cancelar / Eliminar foto', async () => {
    const setPhotos = vi.fn();
    render(
      <PhotoModule
        appraisalId="appr-1"
        photos={[
          { id: 1, label: 'Frontal', url: 'https://storage.example/frontal.jpg', isValid: true },
        ]}
        setPhotos={setPhotos}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Eliminar foto Frontal/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/¿Eliminar foto\?/i)).toBeInTheDocument();
    expect(setPhotos).not.toHaveBeenCalled();

    // Cancelar NO borra
    fireEvent.click(screen.getByRole('button', { name: /^Cancelar$/i }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(setPhotos).not.toHaveBeenCalled();
    expect(geminiService.deletePhotoFromGCS).not.toHaveBeenCalled();

    // Confirmar SÍ borra
    fireEvent.click(screen.getByRole('button', { name: /Eliminar foto Frontal/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Eliminar foto$/i }));
    await waitFor(() => {
      expect(geminiService.deletePhotoFromGCS).toHaveBeenCalledWith('https://storage.example/frontal.jpg', 'appr-1');
      expect(setPhotos).toHaveBeenCalled();
    });
  });

  it('DamagePhotosModule pide confirmación antes de borrar una foto de daño', async () => {
    const onPhotosChanged = vi.fn();
    render(
      <DamagePhotosModule
        appraisalId="appr-1"
        damagePhotos={[
          { id: 'dmg-1', url: 'https://storage.example/dmg1.jpg', damagesDetected: ['bumper_front'], uploadedAt: '2026-12-01T00:00:00Z' },
        ]}
        checklist={{ bodywork_damages: [], observations: '' } as any}
        onPhotosChanged={onPhotosChanged}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Eliminar Foto de Daño/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText(/¿Eliminar foto de daño\?/i)).toBeInTheDocument();
    expect(onPhotosChanged).not.toHaveBeenCalled();

    // Cancelar NO borra
    fireEvent.click(screen.getByRole('button', { name: /^Cancelar$/i }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onPhotosChanged).not.toHaveBeenCalled();

    // Confirmar SÍ borra
    fireEvent.click(screen.getByRole('button', { name: /Eliminar Foto de Daño/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Eliminar foto$/i }));
    await waitFor(() => {
      expect(onPhotosChanged).toHaveBeenCalledWith([], expect.any(Object));
    });
  });
});
