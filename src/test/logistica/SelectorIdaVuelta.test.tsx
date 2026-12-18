// Viaje nuevo de ida y vuelta al asignar una orden: fecha de vuelta y en qué tramo va la orden.
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React, { useState } from 'react';

vi.mock('../../lib/firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'r1', getIdToken: vi.fn().mockResolvedValue('fake-token') } },
}));

import SelectorViaje, { aAsignacion, eleccionInicial, type EleccionViaje } from '../../components/logistica/SelectorViaje';

const orden = { ubicacion_origen: 'M45', ubicacion_destino: 'CAMPA BURGOS', fecha_solicitud: '2026-12-10T10:00:00.000Z' };

function respuestas() {
  globalThis.fetch = vi.fn(async (url: string) => ({
    ok: true, status: 200,
    json: async () => (url.includes('/transportistas') ? [{ id: 't1', nombre: 'Trans Uno', activo: true }]
      : url.includes('/ubicaciones') ? ['CAMPA BURGOS', 'M45'] : []),
  })) as any;
}

function Prueba({ onValor }: { onValor: (e: EleccionViaje) => void }) {
  const [valor, setValor] = useState<EleccionViaje>(eleccionInicial(orden));
  return <SelectorViaje orden={orden} valor={valor} onChange={(e) => { setValor(e); onValor(e); }} />;
}

describe('Selector de viaje: ida y vuelta', () => {
  it('pide la fecha de vuelta y la envía; no la acepta antes de la ida', () => {
    const base = { ...(eleccionInicial(orden) as Extract<EleccionViaje, { modo: 'nuevo' }>), fecha: '2026-12-14', transportista_id: 't1' };
    expect(aAsignacion({ ...base, ida_vuelta: true, fecha_vuelta: '' })).toBe('Indica la fecha de vuelta.');
    expect(aAsignacion({ ...base, ida_vuelta: true, fecha_vuelta: '2026-12-13' })).toBe('La fecha de vuelta no puede ser anterior a la de ida.');
    expect(aAsignacion({ ...base, ida_vuelta: true, fecha_vuelta: '2026-12-16' })).toMatchObject({ nuevo_viaje: { ida_vuelta: true, fecha_vuelta: '2026-12-16' } });
    expect(aAsignacion(base)).not.toHaveProperty('nuevo_viaje.ida_vuelta');
  });

  it('al marcar «Ida y vuelta» explica los dos tramos y en cuál va la orden', async () => {
    respuestas();
    let ultimo: EleccionViaje | null = null;
    render(<Prueba onValor={(e) => { ultimo = e; }} />);
    fireEvent.click(await screen.findByLabelText('Ida y vuelta'));
    // Origen y destino de la orden: la orden va en la ida
    expect(screen.getByTestId('tramo-orden').textContent).toContain('Esta orden va en la ida');
    fireEvent.change(screen.getByLabelText('Fecha de vuelta'), { target: { value: '2026-12-16' } });
    expect(ultimo).toMatchObject({ ida_vuelta: true, fecha_vuelta: '2026-12-16' });
    // Si el viaje sale del destino de la orden, la orden va en la vuelta
    fireEvent.change(screen.getByLabelText('Origen del viaje'), { target: { value: 'CAMPA BURGOS' } });
    fireEvent.change(screen.getByLabelText('Destino del viaje'), { target: { value: 'M45' } });
    expect(screen.getByTestId('tramo-orden').textContent).toContain('Esta orden va en la vuelta');
    expect(screen.queryByTestId('avisos-viaje')).toBeNull();
  });
});
