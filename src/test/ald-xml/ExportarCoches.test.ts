import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { hojaExcel } from '../../lib/exportarExcel';
import { columnasExcelCoches, colorCoche, precioTarjeta } from '../../lib/exportarCoches';

const coche: any = {
  brand_model: 'DAEWOO NUBIRA', plate: 'LE-4288-AG', vin: 'KLAJF69WEXK278192', color: 'Gris', km: 150450, fuel: 'Gasolina',
  pvp_contado: 1500, fecha_entrada: '2026-10-23', sociedad: 'BAFER', car_type: 'ALD', concesionario: 'TOYOTA BURGOS',
  estado_coche: 'Nueva Entrada', portal_status: 'Visible', ubicacion: 'CAMPA VILLALONQUEJAR',
  car_features: { brand: 'DAEWOO', model: 'NUBIRA' },
};

const filas = (pestana: any, datos: any[]) => XLSX.utils.sheet_to_json<any[]>(hojaExcel(columnasExcelCoches(pestana), datos), { header: 1 });

describe('Excel de coches', () => {
  it('Stock: datos de la tarjeta, estado del coche, ubicación y visible portales, fecha de entrada y sociedad, sin bastidor', () => {
    const [cabecera] = filas('ald', [coche]);
    expect(cabecera).toEqual(['Matrícula', 'Color', 'Km', 'Combustible', 'PVP contado (€)', 'Estado venta', 'Estado del Coche', 'Ubicación', 'Visible portales', 'Concesionario', 'Marca', 'Modelo', 'Fecha entrada', 'Sociedad']);
    const hoja = hojaExcel(columnasExcelCoches('ald'), [coche]);
    expect(hoja['B2'].v).toBe('Gris');
    expect(hoja['C2']).toMatchObject({ t: 'n', v: 150450 });
    expect(hoja['E2']).toMatchObject({ t: 'n', v: 1500 });
    expect(hoja['G2'].v).toBe('Nueva Entrada');
    expect(hoja['H2'].v).toBe('CAMPA VILLALONQUEJAR');
    expect(hoja['I2'].v).toBe('Visible');
    expect(hoja['K2'].v).toBe('DAEWOO');
    expect(hoja['L2'].v).toBe('NUBIRA');
    expect(hoja['M2'].t).toBe('d');
    expect(hoja['N2'].v).toBe('BAFER');
  });

  it('Ubicación sale de "ubicacion" y, en fichas antiguas, de "location"', () => {
    for (const pestana of ['ald', 'compras']) {
      const hoja = hojaExcel(columnasExcelCoches(pestana as any), [coche, { ...coche, ubicacion: undefined, location: 'TOYOTA BURGOS' }, { ...coche, ubicacion: undefined }]);
      const col = XLSX.utils.sheet_to_json<any[]>(hoja, { header: 1 })[0].indexOf('Ubicación');
      const celda = (fila: number) => hoja[XLSX.utils.encode_cell({ r: fila, c: col })]?.v;
      expect(celda(1)).toBe('CAMPA VILLALONQUEJAR');
      expect(celda(2)).toBe('TOYOTA BURGOS');
      expect(celda(3)).toBeUndefined();
    }
  });

  it('Stock y Compras no repiten "Marca y modelo" porque ya llevan Marca y Modelo por separado', () => {
    for (const pestana of ['ald', 'compras']) {
      const [cabecera] = filas(pestana, []);
      expect(cabecera).not.toContain('Marca y modelo');
      expect(cabecera).toContain('Marca');
      expect(cabecera).toContain('Modelo');
    }
  });

  it('Visible portales sale del estado de portales de la ficha, o vacío si no lo tiene', () => {
    const hoja = hojaExcel(columnasExcelCoches('compras'), [{ ...coche, portal_status: 'No Visible' }, { ...coche, portal_status: undefined, estado_portales: 'Visible' }, { ...coche, portal_status: undefined }]);
    const col = XLSX.utils.sheet_to_json<any[]>(hoja, { header: 1 })[0].indexOf('Visible portales');
    const celda = (fila: number) => hoja[XLSX.utils.encode_cell({ r: fila, c: col })]?.v;
    expect(celda(1)).toBe('No Visible');
    expect(celda(2)).toBe('Visible');
    expect(celda(3)).toBeUndefined();
  });

  it('Compras y Tasación llevan sus columnas propias y siempre fecha de entrada y sociedad', () => {
    expect(filas('compras', [])[0]).toEqual(['Matrícula', 'Color', 'Km', 'Combustible', 'Precio (€)', 'Origen', 'Estado del Coche', 'Ubicación', 'Estado venta', 'Visible portales', 'Marca', 'Modelo', 'Fecha entrada', 'Sociedad']);
    expect(filas('appraisals', [])[0]).toEqual(['Marca y modelo', 'Matrícula', 'Color', 'Km', 'Combustible', 'Precio (€)', 'Estado', 'Cliente', 'Vendedor', 'Tasador', 'Interesado en', 'F. prev. entrega', 'F. tasación', 'Fecha entrada', 'Sociedad']);
  });

  it('el color sale del coche o de sus características', () => {
    expect(colorCoche({ car_features: { color: 'Blanco' } } as any)).toBe('Blanco');
    expect(colorCoche({} as any)).toBe('');
  });

  it('precioTarjeta muestra siempre la Oferta Final en tasaciones activas aunque existan campos pvp_contado heredados', () => {
    const tasacionConPvpHeredado: any = {
      id: 'stock_M5974WH',
      car_type: 'TASACION',
      status: 'tasado',
      origin_tab: 'tasaciones',
      pvp_contado: 4500,
      car_features: { price: 4500 },
      valuation_data: { finalOffer: 1000, reconditioning: 0, otherExpenses: 0, observations: '' },
    };
    expect(precioTarjeta(tasacionConPvpHeredado)).toBe(1000);

    // En tasación pendiente sin oferta final aún, debe mostrar 0 y nunca el pvp_contado heredado
    expect(precioTarjeta({ ...tasacionConPvpHeredado, status: 'pendiente_tasar', valuation_data: { finalOffer: 0 } })).toBe(0);

    // En tasación ya comprada se mantiene el PVP (nunca la oferta de compra)
    expect(precioTarjeta({ ...tasacionConPvpHeredado, status: 'comprado', bought: true, pvp_contado: 22990 })).toBe(22990);

    // En vendido manda sale_price y en Stock ALD manda pvp_contado
    expect(precioTarjeta({ ...coche, status: 'vendido', sale_price: 19500, pvp_contado: 20000 })).toBe(19500);
    expect(precioTarjeta(coche)).toBe(1500);

    // El Excel de tasaciones también exporta 1000 (no 4500)
    const hoja = hojaExcel(columnasExcelCoches('appraisals'), [tasacionConPvpHeredado]);
    expect(hoja['F2']).toMatchObject({ t: 'n', v: 1000 });
  });
});
