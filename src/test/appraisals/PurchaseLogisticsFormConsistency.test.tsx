import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import PurchaseLogisticsForm from '../../components/PurchaseLogisticsForm';

describe('PurchaseLogisticsForm View vs Edit Field Consistency', () => {
  const mockCatalogs = {
    sociedades: [{ id: 'GrupoBafer', name: 'GrupoBafer' }],
    origenes: [{ id: 'Demo', name: 'Demo' }],
    estados_coche: [{ id: 'Venta', name: 'Venta' }],
    ubicaciones: [{ id: 'Madrid', name: 'Madrid' }],
    estados_venta: [{ id: 'En venta', name: 'En venta' }]
  };

  const sampleFormData = {
    sociedad: 'GrupoBafer',
    origen: 'Demo',
    tipo_compra: 'Compra Directa',
    created_at: '2026-09-12',
    fecha_entrada_instalacion: '2026-09-02',
    fecha_factura_compra: '2026-09-04',
    fecha_pago: '2026-09-04',
    dias_stock: 5,
    dias_vencimiento: 1804,
    estado_coche: 'Venta',
    ubicacion: 'Madrid',
    movimiento_destino: 'Lexus Leon',
    persona_receptora: 'Juan Pérez',
    asignado_a: 'Carlos Vendedor',
    check_recepcion: true,
    // Secciones 3 y 4: Datos de Venta y Datos Financieros
    precio_compra_entrada: 12000,
    peritacion_danos: 500,
    gastos_cuotas_seguros: 300,
    reacond: 150,
    imp_vales: 75,
    pvp_contado: 16500,
    descuento_financiacion: 1000,
    dto_easy_complet: 200,
    iva: 21,
    estado_venta: 'En venta'
  };

  it('renders all 10 financial fields in Edit mode (isEditing = true)', () => {
    render(
      <PurchaseLogisticsForm
        formData={sampleFormData}
        setFormData={vi.fn()}
        catalogs={mockCatalogs}
        isEditing={true}
        showFinancials={true}
      />
    );

    // Verify financial fields exist in edit mode
    expect(screen.getByText(/Precio Compra Sin IVA \(€\)/i)).toBeInTheDocument();
    expect(screen.getByText(/^Peritación \(€\)$/i)).toBeInTheDocument();
    expect(screen.getByText(/^Cuotas \(€\)$/i)).toBeInTheDocument();
    expect(screen.getByText(/^Reacondicionamiento \(€\)$/i)).toBeInTheDocument();
    expect(screen.getByText(/^Vales \(€\)$/i)).toBeInTheDocument();
    expect(screen.getByText(/PVP Contado \(€\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Dto\. Financiación \(€\)/i)).toBeInTheDocument();
    expect(screen.queryByText(/Dto Easy Complet/i)).not.toBeInTheDocument();
    expect(screen.getByText(/^IVA \(€\)$/i)).toBeInTheDocument();
    expect(screen.getByText(/Estado de la Venta/i)).toBeInTheDocument();
    expect(screen.getByText(/PVP Financiado \(€\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Margen \(€\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Garantía Calculada/i)).toBeInTheDocument();
  });

  it('renders all 10 financial fields in View mode (isEditing = false) without missing any field', () => {
    render(
      <PurchaseLogisticsForm
        formData={sampleFormData}
        setFormData={vi.fn()}
        catalogs={mockCatalogs}
        isEditing={false}
        showFinancials={true}
      />
    );

    // Verify financial fields are also visible when viewing (not editing)
    expect(screen.getByText(/Precio Compra Sin IVA \(€\)/i)).toBeInTheDocument();
    expect(screen.getByText(/^Peritación \(€\)$/i)).toBeInTheDocument();
    expect(screen.getByText(/^Cuotas \(€\)$/i)).toBeInTheDocument();
    expect(screen.getByText(/^Reacondicionamiento \(€\)$/i)).toBeInTheDocument();
    expect(screen.getByText(/^Vales \(€\)$/i)).toBeInTheDocument();
    expect(screen.getByText(/PVP Contado \(€\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Dto\. Financiación \(€\)/i)).toBeInTheDocument();
    expect(screen.queryByText(/Dto Easy Complet/i)).not.toBeInTheDocument();
    expect(screen.getByText(/^IVA \(€\)$/i)).toBeInTheDocument();
    expect(screen.getByText(/Estado de la Venta/i)).toBeInTheDocument();
    expect(screen.getByText(/PVP Financiado \(€\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Margen \(€\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Garantía Calculada/i)).toBeInTheDocument();

    // Verify values rendered in view mode
    expect(screen.getByText('12.000 €')).toBeInTheDocument();
    expect(screen.getByText('500 €')).toBeInTheDocument();
    expect(screen.getByText('300 €')).toBeInTheDocument();
    expect(screen.getByText('150 €')).toBeInTheDocument();
    expect(screen.getByText('75 €')).toBeInTheDocument();
    expect(screen.getByText('16.500 €')).toBeInTheDocument();
    expect(screen.getByText('1.000 €')).toBeInTheDocument();
    expect(screen.getByText('21 €')).toBeInTheDocument();
  });
});
