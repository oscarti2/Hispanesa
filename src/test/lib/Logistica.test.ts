// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { validarCocheRecibido,
  recepcionDisponibleDesde,
  normalizarMatricula,
  esResponsableLogistico,
  puedeEditarOrden,
  puedeCancelarOrden,
  puedeAsignarTransporte,
  puedeCerrarOrden,
  puedeReabrirOrden,
  puedeComentar,
  validarFechaLimite,
  validarFechaRecepcion,
  validarDatosOrden,
  urgenciaOrden,
  msDeDia,
  ErrorLogistica,
} from '../../lib/logistica';

const ahora = Date.UTC(2026, 11, 12, 10); // 12/12/2026 11:00 en España
const solicitante = { id: 'u1', role: 'vendedor' };
const otro = { id: 'u2', role: 'tasador' };
const responsable = { id: 'u3', role: 'empleado', responsable_logistico: true };
const superAdmin = { id: 'u4', role: 'admin' };
const invitado = { id: 'u5', role: 'invitado', responsable_logistico: true };

const solicitada = { estado: 'solicitado', solicitante_uid: 'u1' };
const asignada = { estado: 'asignado', solicitante_uid: 'u1', transportista_id: 't1', dia_transporte: '2026-12-13' };
const recibida = { ...asignada, estado: 'recibido' };

describe('Logística: matrícula y responsable', () => {
  it('normaliza la matrícula', () => {
    expect(normalizarMatricula(' 1234-abc ')).toBe('1234ABC');
    expect(normalizarMatricula('LE-4208-AG')).toBe('LE4208AG');
  });

  it('responsable logístico = Súper-Admin o casilla, nunca invitado', () => {
    expect(esResponsableLogistico(superAdmin)).toBe(true);
    expect(esResponsableLogistico(responsable)).toBe(true);
    expect(esResponsableLogistico(solicitante)).toBe(false);
    expect(esResponsableLogistico(invitado)).toBe(false);
    expect(esResponsableLogistico(null)).toBe(false);
  });
});

describe('Logística: transiciones de estado', () => {
  it('el solicitante edita y cancela solo mientras está solicitada', () => {
    expect(puedeEditarOrden(solicitante, solicitada)).toBe(true);
    expect(puedeEditarOrden(otro, solicitada)).toBe(false);
    expect(puedeEditarOrden(solicitante, asignada)).toBe(false);
    expect(puedeEditarOrden(responsable, asignada)).toBe(true);
    expect(puedeEditarOrden(responsable, solicitada)).toBe(true);
    expect(puedeEditarOrden(responsable, { estado: 'cancelado', solicitante_uid: 'x' })).toBe(false);
    expect(puedeCancelarOrden(solicitante, solicitada)).toBe(true);
    expect(puedeCancelarOrden(otro, solicitada)).toBe(false);
  });

  it('una orden asignada solo la cancela el responsable o un Súper-Admin', () => {
    expect(puedeCancelarOrden(solicitante, asignada)).toBe(false);
    expect(puedeCancelarOrden(responsable, asignada)).toBe(true);
    expect(puedeCancelarOrden(superAdmin, asignada)).toBe(true);
    expect(puedeCancelarOrden(superAdmin, recibida)).toBe(false);
  });

  it('solo el responsable o un Súper-Admin asigna transportista y día', () => {
    expect(puedeAsignarTransporte(solicitante, solicitada)).toBe(false);
    expect(puedeAsignarTransporte(responsable, solicitada)).toBe(true);
    expect(puedeAsignarTransporte(superAdmin, asignada)).toBe(true);
    expect(puedeAsignarTransporte(responsable, recibida)).toBe(false);
  });

  it('cualquiera cierra una orden asignada, nunca una sin transportista', () => {
    expect(puedeCerrarOrden(otro, asignada)).toBe(true);
    expect(puedeCerrarOrden(otro, solicitada)).toBe(false);
    expect(puedeCerrarOrden(otro, { ...asignada, transportista_id: '' })).toBe(false);
    expect(puedeCerrarOrden(invitado, asignada)).toBe(false);
  });

  it('solo el responsable o un Súper-Admin reabre una orden recibida', () => {
    expect(puedeReabrirOrden(solicitante, recibida)).toBe(false);
    expect(puedeReabrirOrden(responsable, recibida)).toBe(true);
    expect(puedeReabrirOrden(superAdmin, asignada)).toBe(false);
  });

  it('los comentarios de entrega se habilitan con la orden asignada', () => {
    expect(puedeComentar(otro, asignada)).toBe(true);
    expect(puedeComentar(otro, solicitada)).toBe(false);
  });
});

describe('Logística: fechas', () => {
  it('rechaza días inválidos', () => {
    expect(msDeDia('2026-02-30')).toBeNull();
    expect(msDeDia('12/12/2026')).toBeNull();
  });

  it('la fecha límite es obligatoria y no anterior a hoy', () => {
    expect(() => validarFechaLimite('', ahora)).toThrow(ErrorLogistica);
    expect(() => validarFechaLimite('2026-12-11', ahora)).toThrow('anterior a hoy');
    expect(validarFechaLimite('2026-12-12', ahora)).toBe(Date.UTC(2026, 11, 12, 12));
  });

  it('la recepción no puede ser futura ni anterior al día de transporte', () => {
    expect(validarFechaRecepcion(undefined, '2026-12-12', ahora)).toBe(ahora);
    expect(() => validarFechaRecepcion(ahora + 3_600_000, '2026-12-12', ahora)).toThrow('futura');
    expect(() => validarFechaRecepcion(Date.UTC(2026, 11, 11, 10), '2026-12-12', ahora)).toThrow('anterior al día');
    expect(validarFechaRecepcion(Date.UTC(2026, 11, 12, 8), '2026-12-12', ahora)).toBe(Date.UTC(2026, 11, 12, 8));
  });

  it('marca vencidas y las que vencen en menos de 48 h', () => {
    expect(urgenciaOrden({ estado: 'solicitado', fecha_limite: '2026-12-11' }, ahora)).toBe('vencida');
    expect(urgenciaOrden({ estado: 'asignado', fecha_limite: '2026-12-13' }, ahora)).toBe('proxima');
    expect(urgenciaOrden({ estado: 'solicitado', fecha_limite: '2026-12-20' }, ahora)).toBeNull();
    expect(urgenciaOrden({ estado: 'recibido', fecha_limite: '2026-12-01' }, ahora)).toBeNull();
  });
});

describe('Logística: cuándo se puede recibir', () => {
  it('a partir del día de transporte en hora de España', () => {
    const dia = '2026-12-29T12:00:00.000Z';
    expect(recepcionDisponibleDesde({ dia_transporte: dia }, Date.UTC(2026, 11, 14, 18))).toBe('2026-12-29');
    expect(recepcionDisponibleDesde({ dia_transporte: dia }, Date.UTC(2026, 11, 28, 22, 59))).toBe('2026-12-29'); // 23:59 del 28 en España
    expect(recepcionDisponibleDesde({ dia_transporte: dia }, Date.UTC(2026, 11, 28, 23, 0))).toBeNull(); // 00:00 del 29
    expect(recepcionDisponibleDesde({ dia_transporte: null }, Date.UTC(2026, 11, 14))).toBeNull();
  });
});

describe('Logística: datos del alta', () => {
  const coche = { id: 'v1', plate: '1234ABC', ubicacion: 'CAMPA BURGOS' };
  const catalogo = ['CAMPA BURGOS', 'M45'];

  it('acepta un alta correcta', () => {
    expect(validarDatosOrden({ motivo: 'venta', ubicacion_destino: 'M45', fecha_limite: '2026-12-15' }, coche, catalogo, ahora))
      .toEqual({ motivo: 'venta', ubicacion_destino: 'M45', fecha_limite_ms: Date.UTC(2026, 11, 15, 12) });
  });

  it('rechaza motivo, destino fuera de catálogo o igual al actual', () => {
    expect(() => validarDatosOrden({ motivo: 'otro', ubicacion_destino: 'M45', fecha_limite: '2026-12-15' }, coche, catalogo, ahora)).toThrow('motivo');
    expect(() => validarDatosOrden({ motivo: 'venta', ubicacion_destino: 'TOYOTA RIVAS', fecha_limite: '2026-12-15' }, coche, catalogo, ahora)).toThrow('catálogo');
    expect(() => validarDatosOrden({ motivo: 'venta', ubicacion_destino: 'CAMPA BURGOS', fecha_limite: '2026-12-15' }, coche, catalogo, ahora)).toThrow('ubicación actual');
  });
});

describe('validarCocheRecibido · fotos', () => {
  const llaves = ['2 Llaves', '1 Llave'];
  const base = { km: 126718, llaves: '2 Llaves', libros: 'ok' };
  it('acepta las direcciones que devuelve la subida de fotos de la aplicación', () => {
    const r = validarCocheRecibido({ ...base, km_foto: '/api/gemini/view-image?path=uploads%2Fphoto-1.jpeg', llaves_foto: '/assets/uploads/photo-2.jpeg', libros_foto: 'https://storage.googleapis.com/b/photo-3.jpeg' }, llaves);
    expect(r.km_foto).toBe('/api/gemini/view-image?path=uploads%2Fphoto-1.jpeg');
    expect(r.llaves_foto).toBe('/assets/uploads/photo-2.jpeg');
  });
  it('sin fotos también vale (por ahora son opcionales)', () => {
    expect(validarCocheRecibido(base, llaves)).toMatchObject({ km_foto: '', llaves_foto: '', libros_foto: '' });
  });
  it('rechaza una foto con una dirección que no es de la aplicación ni web', () => {
    expect(() => validarCocheRecibido({ ...base, km_foto: 'javascript:alert(1)', llaves_foto: '//otro.sitio/x.jpg' }, llaves))
      .toThrow('No se ha podido leer: Foto del cuentakilómetros, Foto de las llaves. Vuelve a subirla.');
  });
});
