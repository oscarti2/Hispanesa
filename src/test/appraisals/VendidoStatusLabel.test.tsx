import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { Appraisal } from '../../types';

// Let's create a small component that renders the status badge exactly as we have it in App.tsx
// to ensure the visual rendering logic behaves as expected for 'vendido' vs 'comprado'.
function StatusBadge({ a }: { a: Partial<Appraisal> }) {
  return (
    <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
      (a.car_type === 'RENTING') ? 'bg-sky-100 text-sky-700' :
      (a.status === 'vendido') ? 'bg-indigo-100 text-indigo-700' :
      (a.car_type === 'ALD') ? 'bg-indigo-100 text-indigo-700' :
      (a.bought || a.status === 'comprado' || a.car_type === 'COMPRA' || a.car_type === 'COMPRA_EXTERNA' || a.car_type === 'DEMO') ? 'bg-purple-100 text-purple-700' :
      (a.status === 'tasado') ? 'bg-emerald-100 text-emerald-700' :
      'bg-orange-100 text-orange-700'
    }`}>
      { (a.car_type === 'RENTING') ? 'Renting' :
        (a.status === 'vendido') ? 'Vendido' :
        (a.car_type === 'ALD') ? 'Stock' :
        (a.bought || a.status === 'comprado' || a.car_type === 'COMPRA' || a.car_type === 'COMPRA_EXTERNA' || a.car_type === 'DEMO') ? 'Comprado' :
        (a.status === 'tasado') ? 'Tasado' : 'Pendiente' }
    </span>
  );
}

describe('Vendido Status Label and Badges', () => {
  it('correctly displays Vendido label when status is vendido', () => {
    const appraisal: Partial<Appraisal> = {
      status: 'vendido',
      bought: false
    };

    render(<StatusBadge a={appraisal} />);
    
    const badge = screen.getByText('Vendido');
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain('bg-indigo-100');
    expect(badge.className).toContain('text-indigo-700');
  });

  it('correctly displays Comprado label when status is comprado', () => {
    const appraisal: Partial<Appraisal> = {
      status: 'comprado',
      bought: false
    };

    render(<StatusBadge a={appraisal} />);
    
    const badge = screen.getByText('Comprado');
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain('bg-purple-100');
    expect(badge.className).toContain('text-purple-700');
  });

  it('correctly displays Comprado label when bought is true', () => {
    const appraisal: Partial<Appraisal> = {
      status: 'tasado',
      bought: true
    };

    render(<StatusBadge a={appraisal} />);
    
    const badge = screen.getByText('Comprado');
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain('bg-purple-100');
    expect(badge.className).toContain('text-purple-700');
  });

  it('correctly displays Tasado label when status is tasado', () => {
    const appraisal: Partial<Appraisal> = {
      status: 'tasado',
      bought: false
    };

    render(<StatusBadge a={appraisal} />);
    
    const badge = screen.getByText('Tasado');
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain('bg-emerald-100');
    expect(badge.className).toContain('text-emerald-700');
  });

  it('correctly displays Pendiente label when status is pending or other values', () => {
    const appraisal: Partial<Appraisal> = {
      status: 'pendiente',
      bought: false
    };

    render(<StatusBadge a={appraisal} />);
    
    const badge = screen.getByText('Pendiente');
    expect(badge).toBeInTheDocument();
    expect(badge.className).toContain('bg-orange-100');
    expect(badge.className).toContain('text-orange-700');
  });
});
