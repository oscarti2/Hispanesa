import type express from 'express';
import * as seguros from '../insuranceService.js';
import * as financiacion from '../financiacionService.js';

export interface SegurosFinanciacionRoutesDeps {
  verSeguros: express.RequestHandler;
  gestionarSeguros: express.RequestHandler;
  verFinanciacion: express.RequestHandler;
  gestionarFinanciacion: express.RequestHandler;
  segurosHandler: (fn: (db: any, req: express.Request) => Promise<any>) => express.RequestHandler;
  uidDe: (req: express.Request) => string;
}

export function registerSegurosFinanciacionRoutes(
  app: express.Express,
  deps: SegurosFinanciacionRoutesDeps
): void {
  const { verSeguros, gestionarSeguros, verFinanciacion, gestionarFinanciacion, segurosHandler, uidDe } = deps;

  // Seguros
  app.get('/api/seguros/polizas', verSeguros, segurosHandler((db) => seguros.listarPolizas(db)));
  app.get('/api/seguros/polizas/:id', verSeguros, segurosHandler((db, req) => seguros.detallePoliza(db, req.params.id)));
  app.get('/api/seguros/asignaciones', verSeguros, segurosHandler((db) => seguros.listarAsignaciones(db)));
  app.get('/api/seguros/asignaciones-vigentes', verSeguros, segurosHandler((db) => seguros.asignacionesVigentes(db)));
  app.get('/api/seguros/vehiculos/:id/asignaciones', verSeguros, segurosHandler((db, req) => seguros.asignacionesDeVehiculo(db, req.params.id)));
  app.get('/api/seguros/coches-en-uso', verSeguros, segurosHandler((db) => seguros.cochesEnUso(db)));
  app.post('/api/seguros/polizas', gestionarSeguros, segurosHandler((db, req) => seguros.crearPoliza(db, req.body, uidDe(req))));
  app.put('/api/seguros/polizas/:id', gestionarSeguros, segurosHandler(async (db, req) => { await seguros.editarPoliza(db, req.params.id, req.body, uidDe(req)); return { ok: true }; }));
  app.post('/api/seguros/polizas/:id/asignar', gestionarSeguros, segurosHandler(async (db, req) => { await seguros.asignarPoliza(db, req.params.id, req.body, uidDe(req)); return { ok: true }; }));
  app.post('/api/seguros/polizas/:id/desasignar', gestionarSeguros, segurosHandler(async (db, req) => { await seguros.desasignarPoliza(db, req.params.id, req.body, uidDe(req)); return { ok: true }; }));
  app.post('/api/seguros/polizas/:id/cancelar', gestionarSeguros, segurosHandler(async (db, req) => { await seguros.cancelarPoliza(db, req.params.id, req.body, uidDe(req)); return { ok: true }; }));
  app.post('/api/seguros/polizas/:id/renovar', gestionarSeguros, segurosHandler((db, req) => seguros.renovarPoliza(db, req.params.id, req.body, uidDe(req))));
  app.delete('/api/seguros/polizas/:id', gestionarSeguros, segurosHandler((db, req) => seguros.eliminarPoliza(db, req.params.id, uidDe(req))));

  // Financiación
  app.get('/api/financiacion/polizas', verFinanciacion, segurosHandler((db) => financiacion.listarPolizas(db)));
  app.get('/api/financiacion/coches', verFinanciacion, segurosHandler((db) => financiacion.cochesFinanciables(db)));
  app.get('/api/financiacion/vehiculos/:id/polizas', verFinanciacion, segurosHandler((db, req) => financiacion.polizasDeVehiculo(db, req.params.id)));
  app.post('/api/financiacion/polizas', gestionarFinanciacion, segurosHandler((db, req) => financiacion.crearPoliza(db, req.body, uidDe(req))));
  app.put('/api/financiacion/polizas/:id', gestionarFinanciacion, segurosHandler(async (db, req) => { await financiacion.editarPoliza(db, req.params.id, req.body, uidDe(req)); return { ok: true }; }));
  app.post('/api/financiacion/polizas/:id/cancelar', gestionarFinanciacion, segurosHandler(async (db, req) => { await financiacion.cancelarPoliza(db, req.params.id, req.body, uidDe(req)); return { ok: true }; }));
  app.post('/api/financiacion/polizas/:id/traspasar', gestionarFinanciacion, segurosHandler((db, req) => financiacion.traspasarPoliza(db, req.params.id, req.body, uidDe(req))));
  app.delete('/api/financiacion/polizas/:id', gestionarFinanciacion, segurosHandler((db, req) => financiacion.eliminarPoliza(db, req.params.id, uidDe(req))));
}
