import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import PurchaseLogisticsForm from '../../components/PurchaseLogisticsForm';

describe('Sección económica: subsecciones y campos', () => {
  const mockCatalogs = {
    sociedades: [{ id: 'soc1', name: 'Sociedad 1' }],
    origenes: [{ id: 'orig1', name: 'Origen 1' }],
    estados_coche: [{ id: 'est1', name: 'Estado 1' }],
    ubicaciones: [{ id: 'ub1', name: 'Ubicacion 1' }],
    estados_venta: [{ id: 'ev1', name: 'En venta' }]
  };
  const pinta = (formData: any, isEditing: boolean, setFormData: any = vi.fn()) => render(
    <PurchaseLogisticsForm
      formData={formData}
      setFormData={setFormData}
      catalogs={mockCatalogs}
      isEditing={isEditing}
      showFinancials={true}
    />
  );
  // Campos de cada subsección, en el orden en que aparecen
  const camposDe = (titulo: string) => {
    const bloque = screen.getAllByText(titulo).find(el => el.tagName === 'P')?.parentElement as HTMLElement;
    return Array.from(bloque.querySelectorAll('.grid > div')).map(d => d.querySelector('label, p')?.textContent?.trim());
  };

  it.each([[true], [false]])('reparte los campos en cuatro subsecciones (edición: %s)', (isEditing) => {
    pinta({ dto_easy_complet: 500, promociones_desc_financiar: 500 }, isEditing);
    expect(camposDe('Datos de Compra')).toEqual([
      isEditing ? 'Precio Compra Sin IVA (€) *' : 'Precio Compra Sin IVA (€)',
      'Reacondicionamiento (€)', 'Vales (€)', 'Impuesto Matriculación (€)', 'Tipo VO', 'Tipo IVA', 'IVA (€)', 'Precio Coste Final (€)', 'Margen (€)',
    ]);
    expect(camposDe('Datos Estimativos')).toEqual(['Peritación (€)', 'Cuotas (€)', 'Franquicias (€)', 'Valor Tasación (€)']);
    expect(camposDe('Datos de Venta')).toEqual(['PVP Contado (€)', 'Dto. Financiación (€)', 'PVP Financiado (€)', 'Tipo de IVA']);
    expect(screen.getByText('Clasificación y Estado')).toBeInTheDocument();
    expect(screen.queryByText(/Easy Complet/i)).not.toBeInTheDocument();
  });

  it('guarda los campos nuevos al escribirlos', () => {
    const setFormData = vi.fn();
    pinta({ impuesto_matriculacion: 111, franquicias: 222, valor_tasacion: 333 }, true, setFormData);
    fireEvent.change(screen.getByDisplayValue('111'), { target: { value: '150' } });
    expect(setFormData).toHaveBeenCalledWith(expect.objectContaining({ impuesto_matriculacion: 150 }));
    fireEvent.change(screen.getByDisplayValue('222'), { target: { value: '250' } });
    expect(setFormData).toHaveBeenCalledWith(expect.objectContaining({ franquicias: 250 }));
    fireEvent.change(screen.getByDisplayValue('333'), { target: { value: '350' } });
    expect(setFormData).toHaveBeenCalledWith(expect.objectContaining({ valor_tasacion: 350 }));
  });

  it('el margen no se puede escribir: se calcula y se guarda con el coche', () => {
    const setFormData = vi.fn();
    const coche = { pvp_contado: 15000, precio_compra_entrada: 10000, reacond: 300, imp_vales: 200, tipo_iva: 'REBU', impuesto_matriculacion: 400, margen: 999 };
    pinta(coche, true, setFormData);
    expect(screen.getByText('+4.100 €')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('999')).not.toBeInTheDocument();
    expect(setFormData).toHaveBeenCalledWith(expect.objectContaining({ margen: 4100, iva: 0, precio_coste_final: 10900 }));
  });
});
