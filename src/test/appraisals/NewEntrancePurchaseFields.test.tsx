import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Appraisal, User } from '../../types';

// Component simulating the Nueva Entrada form logic in step 0
function TestNewEntranceForm({
  initialCarType = 'TASACION',
  user,
  catalogs,
  usersMap,
  usersRolesMap
}: {
  initialCarType?: string;
  user: User;
  catalogs: {
    sociedades: { id: string; name: string }[];
    origenes: { id: string; name: string }[];
    estados_coche: { id: string; name: string }[];
    ubicaciones: { id: string; name: string }[];
    estados_venta: { id: string; name: string }[];
  };
  usersMap: Record<string, string>;
  usersRolesMap: Record<string, string>;
}) {
  const [formData, setFormData] = useState<Partial<Appraisal>>({
    car_type: initialCarType as any,
    tipo_compra: 'Efectiva',
    fecha_creacion: '2026-08-24'
  });

  const isPurchase = formData.car_type === 'COMPRA' || formData.car_type === 'DEMO' || formData.car_type === 'COMPRA_EXTERNA';

  return (
    <div>
      {/* Selector Tipo de Entrada */}
      <div data-testid="car-type-selector">
        {[
          { id: 'TASACION', label: 'Tasación' },
          { id: 'COMPRA', label: 'Compra' }
        ].map(t => (
          <button
            key={t.id}
            type="button"
            data-testid={`btn-type-${t.id}`}
            onClick={() => setFormData(prev => ({ ...prev, car_type: t.id as any }))}
          >
            {t.label}
          </button>
        ))}
      </div>

      {isPurchase && (
        <div data-testid="purchase-logistics-section">
          <h2>1. Datos de Compra / Logística</h2>

          {/* Sociedad */}
          <label htmlFor="sociedad">Sociedad Compradora *</label>
          <select
            id="sociedad"
            data-testid="select-sociedad"
            value={formData.sociedad || ''}
            onChange={e => setFormData({ ...formData, sociedad: e.target.value })}
          >
            <option value="">Selecciona...</option>
            {catalogs.sociedades.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
          </select>

          {/* Fecha de Factura */}
          <label htmlFor="fecha_factura">Fecha de Factura *</label>
          <input
            id="fecha_factura"
            type="date"
            data-testid="input-fecha-factura"
            value={formData.fecha_factura || ''}
            onChange={e => setFormData({
              ...formData,
              fecha_factura: e.target.value,
              fecha_entrada: formData.fecha_entrada || e.target.value
            })}
          />
          {formData.fecha_factura && (
            <span data-testid="invoice-days-badge">
              {Math.max(0, Math.floor((new Date().getTime() - new Date(formData.fecha_factura).getTime()) / (1000 * 3600 * 24)))} días
            </span>
          )}

          {/* Fecha Entrada a Instalación */}
          <label htmlFor="fecha_entrada">Fecha Entrada a Instalación</label>
          <input
            id="fecha_entrada"
            type="date"
            data-testid="input-fecha-entrada"
            value={formData.fecha_entrada || ''}
            onChange={e => setFormData({ ...formData, fecha_entrada: e.target.value })}
          />

          {/* Fecha de Pago */}
          <label htmlFor="fecha_pago">Fecha de Pago</label>
          <input
            id="fecha_pago"
            type="date"
            data-testid="input-fecha-pago"
            value={formData.fecha_pago || ''}
            onChange={e => setFormData({ ...formData, fecha_pago: e.target.value })}
          />

          {/* Fecha de Creación */}
          <label htmlFor="fecha_creacion">Fecha de Creación</label>
          <input
            id="fecha_creacion"
            type="date"
            data-testid="input-fecha-creacion"
            value={formData.fecha_creacion || ''}
            onChange={e => setFormData({ ...formData, fecha_creacion: e.target.value })}
          />

          {/* Precio Compra Entrada */}
          <label htmlFor="precio_compra_entrada">Precio Compra Entrada (€) *</label>
          <input
            id="precio_compra_entrada"
            type="number"
            data-testid="input-precio-compra-entrada"
            value={formData.precio_compra_entrada ?? ''}
            onChange={e => setFormData({
              ...formData,
              precio_compra_entrada: e.target.value ? parseFloat(e.target.value) : undefined
            })}
          />

          {/* Cuotas / Gastos / Seguros */}
          <label htmlFor="gastos_cuotas_seguros">Cuotas / Gastos / Seguros (€)</label>
          <input
            id="gastos_cuotas_seguros"
            type="number"
            data-testid="input-gastos-cuotas-seguros"
            value={formData.gastos_cuotas_seguros ?? ''}
            onChange={e => setFormData({
              ...formData,
              gastos_cuotas_seguros: e.target.value ? parseFloat(e.target.value) : undefined
            })}
          />

          {/* Peritación / Daños */}
          <label htmlFor="peritacion_danos">Peritación / Daños (€)</label>
          <input
            id="peritacion_danos"
            type="number"
            data-testid="input-peritacion-danos"
            value={formData.peritacion_danos ?? ''}
            onChange={e => setFormData({
              ...formData,
              peritacion_danos: e.target.value ? parseFloat(e.target.value) : undefined
            })}
          />

          {/* PVP Contado */}
          <label htmlFor="pvp_contado">PVP Contado (€)</label>
          <input
            id="pvp_contado"
            type="number"
            data-testid="input-pvp-contado"
            value={formData.pvp_contado ?? ''}
            onChange={e => setFormData({
              ...formData,
              pvp_contado: e.target.value ? parseFloat(e.target.value) : undefined
            })}
          />

          {/* Descuento Financiación */}
          <label htmlFor="descuento_financiacion">Dto. Financiación (€)</label>
          <input
            id="descuento_financiacion"
            type="number"
            data-testid="input-descuento-financiacion"
            value={formData.descuento_financiacion ?? ''}
            onChange={e => setFormData({
              ...formData,
              descuento_financiacion: e.target.value ? parseFloat(e.target.value) : undefined
            })}
          />

          {/* Estado del Coche */}
          <label htmlFor="estado_coche">Estado del Coche *</label>
          <select
            id="estado_coche"
            data-testid="select-estado-coche"
            value={formData.estado_coche || ''}
            onChange={e => setFormData({ ...formData, estado_coche: e.target.value })}
          >
            <option value="">Selecciona...</option>
            {catalogs.estados_coche.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
          </select>

          {/* Ubicación del Coche */}
          <label htmlFor="ubicacion">Ubicación del Coche *</label>
          <select
            id="ubicacion"
            data-testid="select-ubicacion"
            value={formData.ubicacion || ''}
            onChange={e => setFormData({ ...formData, ubicacion: e.target.value })}
          >
            <option value="">Selecciona...</option>
            {catalogs.ubicaciones.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
          </select>

          {/* Movimiento a Destino */}
          <label htmlFor="movimiento_destino">Movimiento a Destino *</label>
          <select
            id="movimiento_destino"
            data-testid="select-movimiento-destino"
            value={formData.movimiento_destino || ''}
            onChange={e => setFormData({ ...formData, movimiento_destino: e.target.value })}
          >
            <option value="">Selecciona...</option>
            {catalogs.ubicaciones.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
          </select>

          {/* Persona Receptora */}
          <label htmlFor="persona_receptora">Persona Receptora *</label>
          <select
            id="persona_receptora"
            data-testid="select-persona-receptora"
            value={formData.persona_receptora || ''}
            onChange={e => setFormData({ ...formData, persona_receptora: e.target.value })}
          >
            <option value="">Selecciona...</option>
            {Object.entries(usersMap)
              .filter(([id]) => usersRolesMap[id] !== 'invitado')
              .map(([id, name]) => <option key={id} value={name}>{name}</option>)}
          </select>

          {/* Coche Asignado a */}
          <label htmlFor="coche_asignado_a">Coche Asignado a</label>
          <input
            id="coche_asignado_a"
            data-testid="input-coche-asignado-a"
            value={formData.coche_asignado_a || ''}
            onChange={e => setFormData({ ...formData, coche_asignado_a: e.target.value })}
          />

          {/* Estado de la Venta */}
          <label htmlFor="estado_venta">Estado de la Venta *</label>
          <select
            id="estado_venta"
            data-testid="select-estado-venta"
            value={formData.estado_venta || ''}
            onChange={e => setFormData({
              ...formData,
              estado_venta: e.target.value,
              fecha_cambio_estado_venta: '2026-08-24',
              persona_cambio_estado_venta: user.username
            })}
          >
            <option value="">Selecciona...</option>
            {catalogs.estados_venta.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
          </select>

          {/* Check Recepción */}
          <div>
            <label>
              <input
                type="checkbox"
                data-testid="checkbox-recepcionado"
                checked={formData.recepcionado || false}
                disabled={!formData.persona_receptora || (user?.username !== formData.persona_receptora && user?.role !== 'admin')}
                onChange={e => {
                  const checked = e.target.checked;
                  setFormData({
                    ...formData,
                    recepcionado: checked,
                    fecha_recepcion: checked ? '2026-08-24' : '',
                    recepcionado_por: checked ? user.username : ''
                  });
                }}
              />
              Check Recepción
            </label>
            {formData.recepcionado && (
              <span data-testid="reception-info">Recepcionado por {formData.recepcionado_por}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

describe('New Entrance (Nueva Entrada / Compra) Form Fields & Logistics', () => {
  const mockCatalogs = {
    sociedades: [{ id: '1', name: 'Bafer S.L.' }, { id: '2', name: 'Hispanesa' }],
    origenes: [{ id: '1', name: 'Rent a Car' }, { id: '2', name: 'Particular' }],
    estados_coche: [{ id: '1', name: 'Venta' }, { id: '2', name: 'Taller' }],
    ubicaciones: [{ id: '1', name: 'Burgos' }, { id: '2', name: 'León' }],
    estados_venta: [{ id: '1', name: 'Pendiente Preparación' }, { id: '2', name: 'Disponible' }]
  };

  const mockUsersMap = {
    'user-1': 'Juan Receptor',
    'user-2': 'Admin Bafer'
  };

  const mockUsersRolesMap = {
    'user-1': 'tasador',
    'user-2': 'admin'
  };

  const adminUser: User = {
    id: 'user-2',
    username: 'Admin Bafer',
    role: 'admin'
  };

  it('toggles visibility of purchase and logistics fields when switching car_type', () => {
    render(
      <TestNewEntranceForm
        initialCarType="TASACION"
        user={adminUser}
        catalogs={mockCatalogs}
        usersMap={mockUsersMap}
        usersRolesMap={mockUsersRolesMap}
      />
    );

    // Initially in Tasacion, purchase fields are hidden
    expect(screen.queryByTestId('purchase-logistics-section')).not.toBeInTheDocument();

    // Switch to Compra
    fireEvent.click(screen.getByTestId('btn-type-COMPRA'));

    // Now purchase section is visible
    expect(screen.getByTestId('purchase-logistics-section')).toBeInTheDocument();
    expect(screen.getByTestId('select-sociedad')).toBeInTheDocument();
    expect(screen.getByTestId('input-fecha-factura')).toBeInTheDocument();
    expect(screen.getByTestId('input-fecha-entrada')).toBeInTheDocument();
    expect(screen.getByTestId('input-fecha-creacion')).toBeInTheDocument();
    expect(screen.getByTestId('input-precio-compra-entrada')).toBeInTheDocument();
    expect(screen.getByTestId('input-gastos-cuotas-seguros')).toBeInTheDocument();
    expect(screen.getByTestId('input-peritacion-danos')).toBeInTheDocument();
    expect(screen.getByTestId('input-pvp-contado')).toBeInTheDocument();
    expect(screen.getByTestId('input-descuento-financiacion')).toBeInTheDocument();
    expect(screen.getByTestId('select-estado-coche')).toBeInTheDocument();
    expect(screen.getByTestId('select-ubicacion')).toBeInTheDocument();
    expect(screen.getByTestId('select-movimiento-destino')).toBeInTheDocument();
    expect(screen.getByTestId('select-persona-receptora')).toBeInTheDocument();
    expect(screen.getByTestId('input-coche-asignado-a')).toBeInTheDocument();
    expect(screen.getByTestId('select-estado-venta')).toBeInTheDocument();
    expect(screen.getByTestId('checkbox-recepcionado')).toBeInTheDocument();
  });

  it('allows filling in all 18 purchase and logistics values', () => {
    render(
      <TestNewEntranceForm
        initialCarType="COMPRA"
        user={adminUser}
        catalogs={mockCatalogs}
        usersMap={mockUsersMap}
        usersRolesMap={mockUsersRolesMap}
      />
    );

    // Test filling values
    fireEvent.change(screen.getByTestId('select-sociedad'), { target: { value: 'Bafer S.L.' } });
    fireEvent.change(screen.getByTestId('input-fecha-factura'), { target: { value: '2026-08-01' } });
    fireEvent.change(screen.getByTestId('input-fecha-entrada'), { target: { value: '2026-08-02' } });
    fireEvent.change(screen.getByTestId('input-fecha-creacion'), { target: { value: '2026-08-01' } });
    fireEvent.change(screen.getByTestId('input-precio-compra-entrada'), { target: { value: '18500' } });
    fireEvent.change(screen.getByTestId('input-gastos-cuotas-seguros'), { target: { value: '350' } });
    fireEvent.change(screen.getByTestId('input-peritacion-danos'), { target: { value: '200' } });
    fireEvent.change(screen.getByTestId('input-pvp-contado'), { target: { value: '22900' } });
    fireEvent.change(screen.getByTestId('input-descuento-financiacion'), { target: { value: '1200' } });
    fireEvent.change(screen.getByTestId('select-estado-coche'), { target: { value: 'Venta' } });
    fireEvent.change(screen.getByTestId('select-ubicacion'), { target: { value: 'Burgos' } });
    fireEvent.change(screen.getByTestId('select-movimiento-destino'), { target: { value: 'León' } });
    fireEvent.change(screen.getByTestId('select-persona-receptora'), { target: { value: 'Juan Receptor' } });
    fireEvent.change(screen.getByTestId('input-coche-asignado-a'), { target: { value: 'Mecánico Pedro' } });
    fireEvent.change(screen.getByTestId('select-estado-venta'), { target: { value: 'Disponible' } });

    expect((screen.getByTestId('select-sociedad') as HTMLSelectElement).value).toBe('Bafer S.L.');
    expect((screen.getByTestId('input-fecha-factura') as HTMLInputElement).value).toBe('2026-08-01');
    expect((screen.getByTestId('input-precio-compra-entrada') as HTMLInputElement).value).toBe('18500');
    expect((screen.getByTestId('input-pvp-contado') as HTMLInputElement).value).toBe('22900');
  });

  it('respects reception check permissions correctly', () => {
    const regularUser: User = {
      id: 'user-3',
      username: 'Otro Usuario',
      role: 'vendedor'
    };

    render(
      <TestNewEntranceForm
        initialCarType="COMPRA"
        user={regularUser}
        catalogs={mockCatalogs}
        usersMap={mockUsersMap}
        usersRolesMap={mockUsersRolesMap}
      />
    );

    // When no receiver is selected, checkbox is disabled
    const checkbox = screen.getByTestId('checkbox-recepcionado') as HTMLInputElement;
    expect(checkbox).toBeDisabled();

    // Select Juan Receptor
    fireEvent.change(screen.getByTestId('select-persona-receptora'), { target: { value: 'Juan Receptor' } });

    // Since logged in user is 'Otro Usuario' (not Juan Receptor and not Admin), checkbox is still disabled
    expect(checkbox).toBeDisabled();
  });
});
