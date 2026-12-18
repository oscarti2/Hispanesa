import React from 'react';
import { describe, it, expect, vi, beforeAll, afterAll, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';
import AppraisalDetailsModal from '../../components/AppraisalDetailsModal';
import { Appraisal } from '../../types';
import { updateDoc, getDoc } from 'firebase/firestore';

const baseAppraisal: Appraisal = {
  id: 'app-maq-exp-1',
  client_name: 'Carlos López',
  client_phone: '611223344',
  client_email: 'carlos@example.com',
  plate: '6232MDP',
  brand_model: 'Toyota Corolla',
  km: 25000,
  fuel: 'Híbrido',
  reg_date: '2023-04-12',
  vin: 'VINCOROLLA123456',
  trim_level: 'Active Plus',
  has_iva: true,
  tested: true,
  tested_by: 'Tasador Demo',
  bought: false,
  checklist: {
    mechanical: {},
    bodywork: {},
    tires: { frontLeft: 4, frontRight: 4, rearLeft: 4, rearRight: 4 },
  },
  photos: [
    { id: 1, label: 'Frontal', url: '/frontal.jpg', isValid: true },
  ],
  valuation_data: { reconditioning: 0, otherExpenses: 0, finalOffer: 18500, observations: '' },
  signatures: { client: null, appraiser: null },
  car_type: 'TASACION',
};

const adminUser = {
  id: 'admin-1',
  username: 'Admin Test',
  role: 'admin' as const,
};

describe('AppraisalDetailsModal: maquetación solo en Stock/Comprados y limpieza de Fotos de Exposición', () => {
  beforeAll(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('oculta toda la parte de maquetación y fotos de stock en una tasación no comprada', () => {
    render(
      <AppraisalDetailsModal
        appraisal={baseAppraisal}
        user={adminUser}
        onClose={() => {}}
        onUpdate={() => {}}
        context="TASACION"
      />
    );

    expect(screen.queryByRole('button', { name: /Maquetadas IA/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Fotos de Maquetación de Stock/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Seleccionar Fotos de Stock/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Fotos de Stock Oficiales/i)).not.toBeInTheDocument();
  });

  it('en Stock oculta la sección duplicada y el texto GCS/subtítulo, y sitúa "Borrar todas" debajo de "Fotos Exposición" sin borrar Fotos Tasación', async () => {
    const stockCar: Appraisal = {
      ...baseAppraisal,
      id: 'stock-1',
      car_type: 'COMPRA',
      bought: true,
      status: 'comprado',
      portal_status: 'Visible',
      maquetadas: [
        { id: 'm1', label: 'DIAGONAL DELANTERA DERECHA (PORTADA)', url: '/m1.jpg', isStockPhoto: true, isPortada: true },
        { id: 'm2', label: 'FRONTAL', url: '/m2.jpg', isStockPhoto: true },
      ],
      exposition_photos: [
        { id: 101, label: 'DIAGONAL DELANTERA DERECHA (PORTADA)', url: '/m1.jpg', isValid: true, isStockPhoto: true, isPortada: true },
        { id: 102, label: 'FRONTAL', url: '/m2.jpg', isValid: true, isStockPhoto: true },
      ],
    };

    render(
      <AppraisalDetailsModal
        appraisal={stockCar}
        user={adminUser}
        onClose={() => {}}
        onUpdate={() => {}}
        context="COMPRA"
      />
    );

    // No debe aparecer la sección duplicada "Fotos de Exposición Asignadas"
    expect(screen.queryByText(/Fotos de Exposición Asignadas/i)).not.toBeInTheDocument();

    // Debe aparecer "Fotos de Stock Oficiales" sin "(Catálogo GCS)" ni el subtítulo descriptivo
    expect(screen.getByText('Fotos de Stock Oficiales')).toBeInTheDocument();
    expect(screen.queryByText(/\(Catálogo GCS\)/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Asigna fotos oficiales de estudio organizadas/i)).not.toBeInTheDocument();

    // El botón "Borrar todas" debe estar visible debajo de "Fotos Exposición" y borrar todas tras confirmar
    const deleteAllBtn = screen.getByRole('button', { name: /^Borrar todas$/i });
    expect(deleteAllBtn).toBeInTheDocument();

    fireEvent.click(deleteAllBtn);

    const confirmBtn = await screen.findByRole('button', { name: /^Confirmar$/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(updateDoc).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          maquetadas: [],
          exposition_photos: [],
          portal_status: 'No Visible',
        })
      );
    });

    // Asegura que updateDoc NO sobreescribe `photos` con vacío
    const lastCallPayload = (updateDoc as any).mock.calls[0][1];
    expect(lastCallPayload.photos).toBeUndefined();

    // Al cambiar a la pestaña "Fotos Tasación", la foto original sigue presente
    fireEvent.click(screen.getByRole('button', { name: /Fotos Tasación/i }));
    const originalImgs = await screen.findAllByAltText('Frontal');
    expect(originalImgs.some((img) => img.getAttribute('src')?.endsWith('/frontal.jpg'))).toBe(true);
  });

  it('hidrata las fotos originales desde appraisals/{source_appraisal_id} cuando un vehículo legado llega con photos vacías', async () => {
    (getDoc as any).mockImplementation(async () => ({
      exists: () => true,
      data: () => ({
        photos: [{ id: 1, label: 'Frontal', url: '/recuperada-tasacion.jpg', isValid: true }],
      }),
    }));

    const legacyBoughtCar: Appraisal = {
      ...baseAppraisal,
      id: 'veh-legacy-1',
      car_type: 'COMPRA',
      entity_type: 'vehiculo',
      bought: true,
      status: 'comprado',
      from_tasacion: true,
      source_appraisal_id: 'app-orig-1',
      photos: [],
      exposition_photos: [
        { id: 101, label: 'DIAGONAL DELANTERA DERECHA (PORTADA)', url: '/maq-1.jpg', isValid: true, isStockPhoto: true, isPortada: true },
      ],
    };

    render(
      <AppraisalDetailsModal
        appraisal={legacyBoughtCar}
        user={adminUser}
        onClose={() => {}}
        onUpdate={() => {}}
        context="COMPRA"
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Fotos Tasación/i }));
    const hydratedImgs = await screen.findAllByAltText('Frontal');
    expect(hydratedImgs.some((img) => img.getAttribute('src')?.endsWith('/recuperada-tasacion.jpg'))).toBe(true);
  });
});
