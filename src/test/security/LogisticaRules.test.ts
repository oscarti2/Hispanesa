// @vitest-environment node
// Reglas de Firestore de Logística (mismo enfoque que FirestoreRules.test.ts: se revisa el texto).
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8').replace(/\r\n/g, '\n');
const bloque = (match: string) => {
  const i = rules.indexOf(`match /${match}`);
  if (i < 0) return '';
  let nivel = 0;
  for (let j = rules.indexOf('{', i + `match /${match}`.length); j < rules.length; j++) {
    if (rules[j] === '{') nivel++;
    if (rules[j] === '}' && --nivel === 0) return rules.slice(i, j + 1);
  }
  return '';
};

describe('Reglas de Logística', () => {
  it('un usuario no puede darse a sí mismo la casilla de responsable logístico', () => {
    const users = bloque('users/{userId}');
    expect(users).toContain("'responsable_logistico'");
    expect(users).toContain('allow update: if isAdmin() ||');
  });

  it('el responsable logístico es Súper-Admin o la casilla, y nunca un invitado', () => {
    const fn = rules.slice(rules.indexOf('function esResponsableLogistico()'), rules.indexOf('function usaLogistica()'));
    expect(fn).toContain('isAdmin()');
    expect(fn).toContain("getEffectiveRuleRole() != 'invitado'");
    expect(fn).toContain("data.get('responsable_logistico', false) == true");
  });

  it('transportistas: leen los usuarios de Logística, escribe solo el responsable y no se borran', () => {
    const t = bloque('transportistas/{transportistaId}');
    expect(t).toContain('allow read: if usaLogistica();');
    expect(t).toMatch(/allow create: if esResponsableLogistico\(\) &&/);
    expect(t).toMatch(/allow update: if esResponsableLogistico\(\) &&/);
    expect(t).toContain("hasOnly(['nombre', 'activo', 'creado_en', 'creado_por_uid'])");
    expect(t).toContain('allow delete: if false;');
  });

  // Desde el comentario (o la palabra) indicado hasta el final de la regla allow que le sigue
  const reglaDe = (o: string, desde: string) => { const i = o.indexOf('allow', o.indexOf(desde)); return o.slice(i, o.indexOf(';', i) + 1); };

  it('órdenes: el alta directa solo es propia, en «solicitado» y sin campos de asignación', () => {
    const o = bloque('ordenes_transporte/{ordenId}');
    expect(o).toContain('allow read: if usaLogistica();');
    const create = reglaDe(o, 'allow create:');
    expect(create).toContain("request.resource.data.estado == 'solicitado'");
    expect(create).toContain('request.resource.data.solicitante_uid == request.auth.uid');
    expect(create).not.toContain("'transportista_id'");
    expect(create).not.toContain("'dia_transporte'");
    expect(o).toContain('allow delete: if false;');
  });

  it('órdenes: editar el solicitante en «solicitado» o el responsable si está pendiente, sin tocar estado ni transporte', () => {
    const o = bloque('ordenes_transporte/{ordenId}');
    const editar = reglaDe(o, '// Editar');
    expect(editar).toContain('request.resource.data.estado == resource.data.estado');
    expect(editar).toContain("(resource.data.estado == 'solicitado' && resource.data.solicitante_uid == request.auth.uid)");
    expect(editar).toContain("(resource.data.estado in ['solicitado', 'asignado'] && esResponsableLogistico())");
    expect(editar).toContain('affectedKeys().hasOnly(');
    expect(editar).not.toContain("'transportista_id'");
  });

  it('órdenes: asignar a un viaje solo el responsable logístico, cuadrando con el viaje', () => {
    const asignar = reglaDe(bloque('ordenes_transporte/{ordenId}'), '// Asignar');
    expect(asignar).toContain('allow update: if esResponsableLogistico() &&');
    expect(asignar).toContain("request.resource.data.estado == 'asignado'");
    expect(asignar).toContain("'viaje_id', 'viaje_numero',");
    expect(asignar).toContain('data.transportista_id == request.resource.data.transportista_id');
    expect(asignar).toContain('data.fecha == request.resource.data.dia_transporte');
    const cambio = reglaDe(bloque('ordenes_transporte/{ordenId}'), '// Cambio de fecha o transportista de su viaje');
    expect(cambio).toContain('allow update: if esResponsableLogistico() &&');
    expect(cambio).toContain("affectedKeys().hasOnly(['transportista_id', 'transportista_nombre', 'dia_transporte'])");
  });

  it('viajes: leen los usuarios de Logística, crea y cambia el responsable, no se borran', () => {
    const v = bloque('viajes/{viajeId}');
    expect(v).toContain('allow read: if usaLogistica();');
    expect(v).toMatch(/allow create: if esResponsableLogistico\(\) &&/);
    expect(v).toMatch(/allow update: if esResponsableLogistico\(\) &&/);
    expect(v).toContain('resource.data.anulado == false');
    // Ida y vuelta: mismo número con -I / -V, y el tramo solo puede ser ida o vuelta
    expect(v).toContain("request.resource.data.numero.matches('V-[0-9]{4}-[0-9]{4,}(-[IV])?')");
    expect(v).toContain("request.resource.data.tramo in ['ida', 'vuelta']");
    expect(v).toContain('request.resource.data.creado_por_uid == request.auth.uid');
    expect(v).toContain('allow delete: if false;');
  });

  it('contador de viajes: solo el responsable y de uno en uno', () => {
    const c = bloque('contadores/{contadorId}');
    expect(c).toContain("contadorId.matches('viajes-[0-9]{4}')");
    expect(c).toContain('request.resource.data.ultimo == 1');
    expect(c).toContain('request.resource.data.ultimo == resource.data.ultimo + 1');
    expect(c).toContain('allow delete: if false;');
    expect(c).not.toContain('usaLogistica()');
  });

  it('órdenes: cancelar una asignada solo el responsable; una solicitada, también el solicitante', () => {
    const cancelar = reglaDe(bloque('ordenes_transporte/{ordenId}'), '// Cancelar');
    expect(cancelar).toContain("(resource.data.estado == 'asignado' && esResponsableLogistico())");
    expect(cancelar).toContain("resource.data.estado == 'solicitado' && (resource.data.solicitante_uid == request.auth.uid || esResponsableLogistico())");
    expect(cancelar).toContain("request.resource.data.estado == 'cancelado'");
  });

  it('recepción: cualquier usuario de Logística con la orden asignada; reabrir solo el responsable', () => {
    const o = bloque('ordenes_transporte/{ordenId}');
    const recibir = reglaDe(o, '// Confirmar recepción');
    expect(recibir).toContain('allow update: if usaLogistica() &&');
    expect(recibir).toContain("resource.data.estado == 'asignado'");
    expect(recibir).toContain('request.resource.data.cerrado_por_uid == request.auth.uid');
    expect(recibir).toContain("request.time + duration.value(5, 'm')");
    // No antes del día de transporte y con km, llaves y libros
    expect(recibir).toContain("request.time >= resource.data.dia_transporte - duration.value(14, 'h')");
    expect(recibir).toContain('esCocheRecibido(request.resource.data.recepcion_coche)');
    const fn = rules.slice(rules.indexOf('function esCocheRecibido'), rules.indexOf('function usaLogistica()'));
    expect(fn).toContain("r.keys().hasOnly(['km', 'km_foto', 'llaves', 'llaves_foto', 'libros', 'libros_foto'])");
    expect(fn).toContain("r.libros in ['ok', 'ko']");
    // Fotos opcionales por ahora, pero si vienen tienen que ser una dirección web
    expect(fn).toContain('esFotoOpcional(r.km_foto) && esFotoOpcional(r.llaves_foto) && esFotoOpcional(r.libros_foto)');
    expect(fn).toContain("f == '' || (f.matches('(https?://|/[^/]).+') && f.size() <= 2000)");
    const reabrir = reglaDe(o, '// Reabrir');
    expect(reabrir).toContain('allow update: if esResponsableLogistico() &&');
    expect(reabrir).toContain("resource.data.estado == 'recibido'");
  });

  it('coche: Logística solo mueve la ubicación y cuadrando con la orden de ese coche', () => {
    const v = bloque('vehicles/{vehicleId}');
    expect(v).toContain("affectedKeys().hasAny(['ultimo_movimiento']) && esMovimientoDeLogistica(vehicleId)) ||");
    const fn = rules.slice(rules.indexOf('function esMovimientoDeLogistica'), rules.indexOf('function usaLogistica()'));
    expect(fn).toContain("'ubicacion', 'location', 'ultimo_movimiento', 'vehicle_history', 'manually_modified_fields'");
    expect(fn).toContain('getAfter(');
    expect(fn).toContain('orden.data.vehiculo_id == vehicleId');
    expect(fn).toContain('request.resource.data.ubicacion == orden.data.ubicacion_destino');
    // Los km solo cambian al recibir y deben ser los de la orden
    expect(fn).toContain("request.resource.data.get('km', null) == orden.data.recepcion_coche.km");
    expect(fn).toContain("request.resource.data.get('km', null) == resource.data.get('km', null)");
  });

  it('notificaciones: cada usuario lee y marca como leídas solo las suyas', () => {
    const n = bloque('notificaciones/{notificacionId}');
    expect(n).toContain('allow read: if isSignedIn() && resource.data.destinatario_uid == request.auth.uid;');
    expect(n).toContain("affectedKeys().hasOnly(['leida', 'fecha_lectura'])");
    expect(n).toContain('request.resource.data.destinatario_uid != request.auth.uid');
    expect(n).toContain('allow delete: if false;');
  });

  it('comentarios de entrega: solo se añaden, con el propio usuario y la orden asignada', () => {
    const c = bloque('ordenes_transporte_comentarios/{comentarioId}');
    expect(c).toContain('allow read: if usaLogistica();');
    expect(c).toContain('request.resource.data.uid == request.auth.uid');
    expect(c).toContain("data.estado == 'asignado'");
    expect(c).toContain('allow update, delete: if false;');
  });

  it('historial de órdenes: solo se añade, con el propio usuario', () => {
    const h = bloque('ordenes_transporte_historial/{entradaId}');
    expect(h).toContain('request.resource.data.uid == request.auth.uid');
    expect(h).toContain('allow update, delete: if false;');
  });
});
