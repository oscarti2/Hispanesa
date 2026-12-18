import { describe, it, expect } from 'vitest';
import {
  Poliza, AsignacionPoliza, estadoPoliza, cocheEnUso, pasaAVenta, diasEntre,
  validarPoliza, validarAsignacion, validarFinAsignacion, validarCancelacion, validarRenovacion,
  polizasParaExportar, normalizarMatricula,
} from '../../lib/insurance';
import { DEFAULT_ROLE_PERMISSIONS, PERMISSION_METADATA, hasPermission } from '../../lib/permissions';

const poliza = (over: Partial<Poliza> = {}): Poliza => ({
  id: 'p1', compania: 'Mapfre', numero_poliza: 'POL-1', prima: 600, franquicia: 300,
  fecha_inicio: '2026-01-01', fecha_fin: '2026-12-31', estado: 'activa', ...over,
});

const asignacion = (over: Partial<AsignacionPoliza> = {}): AsignacionPoliza => ({
  id: 'a1', poliza_id: 'p1', compania: 'Mapfre', numero_poliza: 'POL-1', vehiculo_id: 'c1',
  matricula: '1234ABC', marca_modelo: 'Toyota Corolla', desde: '2026-03-01', hasta: null, prima: 600, ...over,
});

const enUso = { id: 'c2', estado_coche: 'Uso' };

describe('estadoPoliza', () => {
  it('activa, por vencer en los últimos 30 días y vencida al pasar la fecha fin', () => {
    expect(estadoPoliza(poliza(), '2026-06-01')).toBe('activa');
    expect(estadoPoliza(poliza(), '2026-12-15')).toBe('por_vencer');
    expect(estadoPoliza(poliza(), '2026-12-31')).toBe('por_vencer');
    expect(estadoPoliza(poliza(), '2027-01-01')).toBe('vencida');
  });

  it('renovada y cancelada no cambian con la fecha', () => {
    expect(estadoPoliza(poliza({ estado: 'renovada' }), '2027-05-01')).toBe('renovada');
    expect(estadoPoliza(poliza({ estado: 'cancelada' }), '2026-02-01')).toBe('cancelada');
  });
});

describe('polizasParaExportar', () => {
  // Caso real: póliza renovada; la versión anterior queda "renovada" con el mismo número
  const anterior = poliza({ id: 'old', numero_poliza: '2530774', fecha_inicio: '2025-10-01', fecha_fin: '2026-10-01', estado: 'renovada' });
  const actual = poliza({ id: 'new', numero_poliza: '2530774', fecha_inicio: '2026-10-02', fecha_fin: '2027-10-01', estado: 'activa' });
  const vencida = poliza({ id: 'venc', fecha_fin: '2026-01-31' });
  const cancelada = poliza({ id: 'canc', estado: 'cancelada' });
  const hoy = '2026-11-23';

  it('sin filtro de estado exporta solo la versión vigente de una póliza renovada', () => {
    const ids = polizasParaExportar([actual, anterior], '', hoy).map(p => p.id);
    expect(ids).toEqual(['new']);
  });

  it('mantiene vencidas y canceladas, que no son duplicados', () => {
    const ids = polizasParaExportar([actual, anterior, vencida, cancelada], '', hoy).map(p => p.id);
    expect(ids).toEqual(['new', 'venc', 'canc']);
  });

  it('si se filtra por "Renovada" exporta las renovadas', () => {
    expect(polizasParaExportar([anterior], 'renovada', hoy).map(p => p.id)).toEqual(['old']);
  });
});

describe('normalizarMatricula', () => {
  it('ignora espacios, guiones, tildes y mayúsculas', () => {
    expect(normalizarMatricula(' 3357 nvf ')).toBe('3357NVF');
    expect(normalizarMatricula('3357-NVF')).toBe('3357NVF');
    expect(normalizarMatricula('SIN MATRÍCULA')).toBe('SINMATRICULA');
    expect(normalizarMatricula('sin matrícula')).toBe('SINMATRICULA');
    expect(normalizarMatricula(null)).toBe('');
  });
});

describe('coches asegurables', () => {
  it('solo los que tienen Estado del coche = Uso y no están vendidos', () => {
    expect(cocheEnUso({ estado_coche: 'Uso' })).toBe(true);
    expect(cocheEnUso({ estado_coche: ' uso ' })).toBe(true);
    expect(cocheEnUso({ estado_coche: 'Venta' })).toBe(false);
    expect(cocheEnUso({ estado_coche: 'Reacondicionamiento' })).toBe(false);
    expect(cocheEnUso({ estado_coche: 'Uso', estado_venta: 'Vendido' })).toBe(false);
  });

  it('detecta cuando un coche pasa a la venta', () => {
    expect(pasaAVenta({ estado_coche: 'Uso' }, { estado_coche: 'Venta' })).toBe(true);
    expect(pasaAVenta({ estado_coche: 'Uso', estado_venta: 'Pendiente' }, { estado_coche: 'Uso', estado_venta: 'En venta' })).toBe(true);
    expect(pasaAVenta({ estado_coche: 'Venta' }, { estado_coche: 'Venta' })).toBe(false);
    expect(pasaAVenta({ estado_coche: 'Uso' }, { estado_coche: 'Uso' })).toBe(false);
  });
});

describe('validaciones', () => {
  it('alta de póliza: campos obligatorios, importes y fechas', () => {
    const ok = { sociedad: 'MotorBafer', compania: 'Mapfre', numero_poliza: 'POL-1', prima: 600, franquicia: 300, fecha_inicio: '2026-01-01', fecha_fin: '2026-12-31' };
    expect(validarPoliza(ok)).toBeNull();
    expect(validarPoliza({ ...ok, compania: ' ' })).toMatch(/compañía/);
    expect(validarPoliza({ ...ok, sociedad: '' })).toMatch(/sociedad/);
    expect(validarPoliza({ ...ok, prima: -1 })).toMatch(/prima/);
    expect(validarPoliza({ ...ok, franquicia: NaN })).toMatch(/franquicia/);
    expect(validarPoliza({ ...ok, fecha_fin: '2026-01-01' })).toMatch(/posterior/);
  });

  it('asignación: coche en uso, una póliza por coche y un coche por póliza, dentro de las fechas', () => {
    const base = { poliza: poliza(), vehiculo: enUso, asignacionVigentePoliza: null, asignacionVigenteVehiculo: null, desde: '2026-04-01', prima: 700 };
    expect(validarAsignacion(base)).toBeNull();
    expect(validarAsignacion({ ...base, vehiculo: { id: 'c3', estado_coche: 'Venta' } })).toMatch(/Uso/);
    expect(validarAsignacion({ ...base, asignacionVigentePoliza: asignacion() })).toMatch(/ya está asignada/);
    expect(validarAsignacion({ ...base, asignacionVigenteVehiculo: asignacion({ numero_poliza: 'POL-9' }) })).toMatch(/POL-9/);
    expect(validarAsignacion({ ...base, desde: '2025-12-31' })).toMatch(/antes del inicio/);
    expect(validarAsignacion({ ...base, desde: '2027-01-01' })).toMatch(/después del fin/);
    expect(validarAsignacion({ ...base, poliza: poliza({ estado: 'cancelada' }) })).toMatch(/activas/);
  });

  it('quitar la póliza: tiene que estar asignada y la fecha no puede ser anterior al inicio', () => {
    expect(validarFinAsignacion(null, '2026-05-01')).toMatch(/no está asignada/);
    expect(validarFinAsignacion(asignacion(), '2026-02-01')).toMatch(/anterior/);
    expect(validarFinAsignacion(asignacion(), '2026-05-01')).toBeNull();
  });

  it('cancelación y renovación solo sobre pólizas activas', () => {
    expect(validarCancelacion(poliza(), '2026-06-30')).toBeNull();
    expect(validarCancelacion(poliza({ estado: 'renovada' }), '2026-06-30')).toMatch(/activas/);
    const nueva = { sociedad: 'MotorBafer', compania: 'Allianz', numero_poliza: 'AZ-77', prima: 650, franquicia: 250, fecha_inicio: '2027-01-01', fecha_fin: '2027-12-31' };
    expect(validarRenovacion(poliza(), nueva)).toBeNull();
    expect(validarRenovacion(poliza(), { ...nueva, fecha_inicio: '2026-01-01' })).toMatch(/después del inicio/);
  });

  it('diasEntre cuenta días naturales', () => {
    expect(diasEntre('2026-01-01', '2026-01-31')).toBe(30);
    expect(diasEntre('2026-03-01', '2026-02-28')).toBe(-1);
  });
});

describe('permisos de Seguros', () => {
  it('existen "Ver Seguros" y "Gestionar Seguros" en la configuración por rol', () => {
    expect(PERMISSION_METADATA.view_seguros.label).toBe('Ver Seguros');
    expect(PERMISSION_METADATA.manage_seguros.label).toBe('Gestionar Seguros');
  });

  it('por defecto solo el admin y el Financiero los tienen; se pueden conceder a otros roles', () => {
    expect(hasPermission(null, 'admin', 'manage_seguros')).toBe(true);
    expect(hasPermission(null, 'financiero', 'manage_seguros')).toBe(true);
    for (const role of Object.keys(DEFAULT_ROLE_PERMISSIONS).filter(r => r !== 'admin' && r !== 'financiero')) {
      expect(hasPermission(null, role, 'view_seguros')).toBe(false);
      expect(hasPermission(null, role, 'manage_seguros')).toBe(false);
    }
    expect(hasPermission({ vendedor: { view_seguros: true } }, 'vendedor', 'view_seguros')).toBe(true);
  });
});
