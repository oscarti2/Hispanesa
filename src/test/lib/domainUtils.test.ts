import { describe, it, expect } from 'vitest';
import { PLANTILLAS_ARGUMENTO, plantillasDesdeAjustes, MARCAS_ARGUMENTO } from '../../lib/argumentosVenta';
import { formatoMiles } from '../../lib/formato';
import { DEFAULT_ESTADOS_PORTALES, getCatalogItems } from '../../services/catalogService';
import { ENUM_CONFIGS } from '../../components/ImportModule';
import { marcarReserva, ajustarReservaPorEstado } from '../../lib/reserva';
import { normalizarTextosVehiculo, cambiosAMayusculas } from '../../lib/textoVehiculo';
import { calcularDiasVencimiento } from '../../utils/vencimiento';
import { getDerivedVersion } from '../../utils/versionUtils';

describe('Plantillas del argumento comercial', () => {
  it('hay plantilla para Toyota, Lexus y Otros', () => {
    expect([...MARCAS_ARGUMENTO]).toEqual(['Toyota', 'Lexus', 'Otros']);
    MARCAS_ARGUMENTO.forEach(m => expect(PLANTILLAS_ARGUMENTO[m]).toBeTruthy());
    expect(PLANTILLAS_ARGUMENTO.Toyota).toContain('Toyota Ocasión');
  });

  it('usa las plantillas de Configuración y, si falta alguna, la de fábrica', () => {
    const p = plantillasDesdeAjustes({ toyotaBrandArg: 'Texto Toyota propio' });
    expect(p.Toyota).toBe('Texto Toyota propio');
    expect(p.Lexus).toBe(PLANTILLAS_ARGUMENTO.Lexus);
    expect(plantillasDesdeAjustes(undefined).Otros).toBe(PLANTILLAS_ARGUMENTO.Otros);
  });
});

describe('Importes con separador de miles siempre', () => {
  it('pone el punto también en números de 4 cifras', () => {
    expect(formatoMiles(4820)).toBe('4.820');
    expect(formatoMiles(4717)).toBe('4.717');
    expect(formatoMiles(32490)).toBe('32.490');
    expect(formatoMiles(1234567)).toBe('1.234.567');
    expect(formatoMiles(950)).toBe('950');
  });

  it('decimales con coma, sin ceros sobrantes, y negativos', () => {
    expect(formatoMiles(2728.11, 2)).toBe('2.728,11');
    expect(formatoMiles(8001, 2)).toBe('8.001');
    expect(formatoMiles(-1500)).toBe('-1.500');
    expect(formatoMiles(27773.4)).toBe('27.773');
    expect(formatoMiles('2000')).toBe('2.000');
    expect(formatoMiles(undefined)).toBe('');
  });
});

describe('Portal Status Catalog and Configuration', () => {
  it('defines DEFAULT_ESTADOS_PORTALES with Visible and No Visible', () => {
    expect(DEFAULT_ESTADOS_PORTALES).toEqual(['Visible', 'No Visible']);
  });

  it('provides estados_portales from getCatalogItems', async () => {
    const items = await getCatalogItems('estados_portales');
    const names = items.map(i => i.name);
    expect(names).toContain('Visible');
    expect(names).toContain('No Visible');
    expect(names).not.toContain('Pendiente');
    expect(names).not.toContain('Reservado');
  });

  it('configures ENUM_CONFIGS for portal_status in ImportModule to Visible and No Visible', () => {
    const portalConfig = ENUM_CONFIGS.portal_status;
    expect(portalConfig).toBeDefined();
    expect(portalConfig.defaultValue).toBe('No Visible');
    const values = portalConfig.options.map(o => o.value);
    expect(values).toContain('Visible');
    expect(values).toContain('No Visible');
    expect(values).not.toContain('Pendiente');
    expect(values).not.toContain('Reservado');
  });
});

describe('Reserva de coche ligada al Estado de la Venta', () => {
  it('marcar la casilla pone el estado en Reservado y oculta el coche en portales', () => {
    const r = marcarReserva({ estado_venta: 'En venta', portal_status: 'Visible' } as any, true, 'oscar');
    expect(r).toMatchObject({ is_reserved: true, estado_venta: 'Reservado', portal_status: 'No Visible', persona_cambio_estado_venta: 'oscar' });
    expect(r.reservation_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('desmarcar la casilla devuelve el estado a En venta', () => {
    const r = marcarReserva({ is_reserved: true, estado_venta: 'Reservado', reservation_date: '2026-11-13' } as any, false, 'oscar');
    expect(r).toMatchObject({ is_reserved: false, estado_venta: 'En venta', reservation_date: '' });
  });

  it('poner el estado en Reservado marca la casilla para pedir sus datos', () => {
    const antes: any = { estado_venta: 'En venta', is_reserved: false };
    const r = ajustarReservaPorEstado(antes, { ...antes, estado_venta: 'Reservado' });
    expect(r).toMatchObject({ is_reserved: true, portal_status: 'No Visible' });
    expect(r.reservation_date).toBeTruthy();
  });

  it('quitar Reservado desmarca la casilla, salvo si pasa a Vendido', () => {
    const antes: any = { estado_venta: 'Reservado', is_reserved: true, reservation_date: '2026-11-13' };
    expect(ajustarReservaPorEstado(antes, { ...antes, estado_venta: 'En venta' })).toMatchObject({ is_reserved: false, reservation_date: '' });
    expect(ajustarReservaPorEstado(antes, { ...antes, estado_venta: 'Vendido' })).toMatchObject({ is_reserved: true, reservation_date: '2026-11-13' });
  });

  it('otros cambios del formulario no tocan la reserva', () => {
    const antes: any = { estado_venta: 'Reservado', is_reserved: false };
    expect(ajustarReservaPorEstado(antes, { ...antes, km: 1000 })).toEqual({ ...antes, km: 1000 });
  });
});

describe('Textos descriptivos del coche en MAYÚSCULAS', () => {
  it('pasa a mayúsculas marca, modelo, versión, color, carrocería, motor, combustible, cambio...', () => {
    const r = normalizarTextosVehiculo({
      brand_model: 'Toyota Yaris', trim_level: 'Style Plus', color: 'Blanco perla', carroceria: 'Compacto',
      motor: '1.5 hybrid', fuel: 'Híbrido', transmission: 'Automático', interior: 'Tela', etiqueta: 'Eco',
    });
    expect(r).toEqual({
      brand_model: 'TOYOTA YARIS', trim_level: 'STYLE PLUS', color: 'BLANCO PERLA', carroceria: 'COMPACTO',
      motor: '1.5 HYBRID', fuel: 'HÍBRIDO', transmission: 'AUTOMÁTICO', interior: 'TELA', etiqueta: 'ECO',
    });
  });

  it('no toca el resto de campos (estados, ubicación, cliente, observaciones)', () => {
    const datos = { estado_venta: 'En venta', ubicacion: 'Lexus_Burgos', client_name: 'Ana', observations: 'Buen estado', km: 1000 };
    expect(normalizarTextosVehiculo(datos)).toBe(datos);
  });

  it('también dentro de car_features y en actualizaciones con ruta', () => {
    const r: any = normalizarTextosVehiculo({ car_features: { brand: 'Lexus', model: 'NX', color: 'gris', price: 30000 }, 'car_features.version': '450h+ f sport' });
    expect(r.car_features).toEqual({ brand: 'LEXUS', model: 'NX', color: 'GRIS', price: 30000 });
    expect(r['car_features.version']).toBe('450H+ F SPORT');
  });

  it('no modifica el objeto original', () => {
    const datos = { color: 'rojo', car_features: { color: 'rojo' } };
    normalizarTextosVehiculo(datos);
    expect(datos).toEqual({ color: 'rojo', car_features: { color: 'rojo' } });
  });

  it('para convertir coches existentes devuelve solo lo que cambia, o null', () => {
    expect(cambiosAMayusculas({ color: 'Blanco', fuel: 'HÍBRIDO', plate: '1234ABC' })).toEqual({ color: 'BLANCO' });
    expect(cambiosAMayusculas({ color: 'BLANCO', fuel: 'HÍBRIDO' })).toBeNull();
    expect(cambiosAMayusculas({ car_features: { brand: 'Toyota', price: 1 } })).toEqual({ car_features: { brand: 'TOYOTA', price: 1 } });
  });

  it('guarda sociedad y concesionario en mayúsculas', () => {
    expect(normalizarTextosVehiculo({ sociedad: 'MotorBafer', concesionario: 'Lexus Burgos' })).toEqual({ sociedad: 'MOTORBAFER', concesionario: 'LEXUS BURGOS' });
  });
});

describe('Dias de vencimiento segun el Destino', () => {
  const REGLAS = [
    { name: 'Compras Ayvens', days: 45 },
    { name: 'KM0', days: 120 },
    { name: 'Sustitución', days: 180 },
    { name: 'Sponsor', days: 120 },
    { name: 'Demo', days: 120 },
  ];
  const HOY = new Date(2026, 9, 22);

  it('Sustitucion: fecha de matriculacion + 180 dias - hoy', () => {
    expect(calcularDiasVencimiento('SUSTITUCIÓN', '2026-06-01', REGLAS, HOY)).toBe(37);
  });

  it('Demo, KM0 y Sponsor: fecha de matriculacion + 120 dias - hoy', () => {
    expect(calcularDiasVencimiento('DEMO', '2026-09-01', REGLAS, HOY)).toBe(69);
    expect(calcularDiasVencimiento('KM0', '2026-09-01', REGLAS, HOY)).toBe(69);
    expect(calcularDiasVencimiento('Sponsor', '2026-09-01', REGLAS, HOY)).toBe(69);
  });

  it('da negativo cuando ya esta vencido', () => {
    expect(calcularDiasVencimiento('DEMO', '2024-01-05', REGLAS, HOY)!).toBeLessThan(0);
  });

  it('un Destino VENTA o COMPRAVENTA no tiene vencimiento, aunque el Origen fuera Demo', () => {
    expect(calcularDiasVencimiento('VENTA', '2024-01-05', REGLAS, HOY)).toBeNull();
    expect(calcularDiasVencimiento('COMPRAVENTA', '2024-01-05', REGLAS, HOY)).toBeNull();
  });

  it('sin Destino, sin fecha de matriculacion o con fecha invalida no hay vencimiento', () => {
    expect(calcularDiasVencimiento('', '2026-09-01', REGLAS, HOY)).toBeNull();
    expect(calcularDiasVencimiento(undefined, '2026-09-01', REGLAS, HOY)).toBeNull();
    expect(calcularDiasVencimiento('DEMO', undefined, REGLAS, HOY)).toBeNull();
    expect(calcularDiasVencimiento('DEMO', 'no es fecha', REGLAS, HOY)).toBeNull();
  });
});

describe('getDerivedVersion', () => {
  it('returns trim_level if already present', () => {
    expect(getDerivedVersion({ trim_level: '300H PREMIUM 2WD', brand_model: 'Lexus NX 300H PREMIUM 2WD' })).toBe('300H PREMIUM 2WD');
  });

  it('extracts version from brand_model when brand and model are present', () => {
    expect(getDerivedVersion({ brand_model: 'Lexus NX 300H PREMIUM 2WD', brand: 'Lexus', model: 'NX', trim_level: '' })).toBe('300H PREMIUM 2WD');
  });

  it('extracts version when brand and model are in car_features', () => {
    expect(getDerivedVersion({ brand_model: 'Toyota Yaris Cross 1.5 120H Active Tech', car_features: { brand: 'Toyota', model: 'Yaris Cross' }, trim_level: null })).toBe('1.5 120H Active Tech');
  });

  it('fallbacks to version in car_features', () => {
    expect(getDerivedVersion({ brand_model: 'SEAT Leon', car_features: { version: '1.6 TDI CR Style' } })).toBe('1.6 TDI CR Style');
  });

  it('handles vehicle without explicit brand or model provided', () => {
    expect(getDerivedVersion({ brand_model: 'Lexus NX 300H PREMIUM 2WD' })).toBe('300H PREMIUM 2WD');
  });
});
