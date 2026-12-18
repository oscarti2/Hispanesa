import type express from 'express';
import * as logistica from '../logisticaService.js';
import * as viajes from '../viajesService.js';
import type { UsuarioServidor } from '../logisticaService.js';
import { hasPermission } from '../../lib/permissions.js';
import { esResponsableLogistico } from '../../lib/logistica.js';

export interface LogisticaRoutesDeps {
  // Deja pasar a quien tiene «Ver Logística» y deja el usuario en req.usuarioLogistica (falla cerrado).
  verLogistica: express.RequestHandler;
  // Además exige Súper-Admin o la casilla «Responsable logístico» (falla cerrado).
  responsableLogistico: express.RequestHandler;
  logisticaHandler: (fn: (db: any, req: express.Request) => Promise<any>) => express.RequestHandler;
}

export const usuarioDe = (req: express.Request): UsuarioServidor => (req as any).usuarioLogistica;

type LeerDoc = (coleccion: string, id: string, req: express.Request) => Promise<{ exists: boolean; data: () => any }>;

// Lee el usuario y la matriz de permisos en cada petición. Si falta algo o no se puede leer, deniega.
export function crearMiddlewaresLogistica(leerDoc: LeerDoc) {
  const verLogistica: express.RequestHandler = async (req, res, next) => {
    const uid = (req as any).user?.uid;
    if (!uid) return res.status(401).json({ error: 'No autorizado' });
    let usuario: UsuarioServidor;
    try {
      const [userDoc, permDoc] = await Promise.all([leerDoc('users', uid, req), leerDoc('settings', 'role_permissions', req)]);
      const datos = userDoc?.exists ? userDoc.data() || {} : null;
      const role = typeof datos?.role === 'string' && datos.role.trim() ? datos.role : undefined;
      if (!datos || !role || datos.deleted === true || !hasPermission(permDoc?.exists ? permDoc.data() : null, role, 'view_logistica')) {
        return res.status(403).json({ error: 'Permisos insuficientes para Logística' });
      }
      usuario = {
        id: uid,
        role,
        responsable_logistico: datos.responsable_logistico === true,
        nombre: String(datos.username || datos.email || (req as any).user?.email || uid),
      };
    } catch (err) {
      console.error('[Permission:view_logistica] Error checking permission:', err);
      return res.status(503).json({ error: 'No se han podido comprobar los permisos de Logística' });
    }
    (req as any).usuarioLogistica = usuario;
    next();
  };

  const responsableLogistico: express.RequestHandler = (req, res, next) => {
    if (!esResponsableLogistico((req as any).usuarioLogistica)) {
      return res.status(403).json({ error: 'Solo un responsable logístico o un Súper-Admin puede hacer esto' });
    }
    next();
  };

  return { verLogistica, responsableLogistico };
}

export function registerLogisticaRoutes(app: express.Express, deps: LogisticaRoutesDeps): void {
  const { verLogistica, responsableLogistico, logisticaHandler } = deps;

  // Órdenes de transporte
  app.get('/api/logistica/vehiculos', verLogistica, logisticaHandler((db) => logistica.listarVehiculosTrasladables(db)));
  app.get('/api/logistica/ubicaciones', verLogistica, logisticaHandler((db) => logistica.listarUbicaciones(db)));
  app.get('/api/logistica/ordenes', verLogistica, logisticaHandler((db, req) => {
    const vista = String(req.query.vista || 'pendientes');
    if (!['pendientes', 'recibidas', 'canceladas'].includes(vista)) return Promise.resolve([]);
    return logistica.listarOrdenes(db, vista as logistica.VistaOrdenes);
  }));
  app.post('/api/logistica/ordenes', verLogistica,
    logisticaHandler((db, req) => logistica.crearOrden(db, req.body, usuarioDe(req))));
  app.get('/api/logistica/ordenes/:id', verLogistica,
    logisticaHandler((db, req) => logistica.obtenerOrden(db, req.params.id)));
  // Los permisos dependen del estado de la orden: los comprueba el servicio dentro de la transacción.
  app.patch('/api/logistica/ordenes/:id', verLogistica,
    logisticaHandler((db, req) => logistica.editarOrden(db, req.params.id, req.body, usuarioDe(req))));
  app.post('/api/logistica/ordenes/:id/asignar', verLogistica, responsableLogistico,
    logisticaHandler((db, req) => viajes.asignarTransporte(db, req.params.id, req.body, usuarioDe(req))));
  app.post('/api/logistica/ordenes/:id/comentarios', verLogistica,
    logisticaHandler((db, req) => logistica.agregarComentario(db, req.params.id, req.body, usuarioDe(req))));
  app.get('/api/logistica/usuarios', verLogistica, logisticaHandler((db) => logistica.listarUsuariosApp(db)));
  app.post('/api/logistica/ordenes/:id/recibir', verLogistica,
    logisticaHandler((db, req) => logistica.confirmarRecepcion(db, req.params.id, req.body, usuarioDe(req))));
  app.post('/api/logistica/ordenes/:id/corregir-recepcion', verLogistica,
    logisticaHandler((db, req) => logistica.corregirRecepcion(db, req.params.id, req.body, usuarioDe(req))));
  app.post('/api/logistica/ordenes/:id/reabrir', verLogistica, responsableLogistico,
    logisticaHandler((db, req) => logistica.reabrirOrden(db, req.params.id, req.body, usuarioDe(req))));
  app.post('/api/logistica/ordenes/:id/cancelar', verLogistica,
    logisticaHandler((db, req) => viajes.cancelarOrden(db, req.params.id, req.body, usuarioDe(req))));

  // Viajes
  app.get('/api/logistica/viajes', verLogistica, logisticaHandler((db, req) => {
    const vista = String(req.query.vista || 'abiertos');
    if (!['abiertos', 'realizados', 'anulados'].includes(vista)) return Promise.resolve([]);
    return viajes.listarViajes(db, vista as viajes.VistaViajes);
  }));
  app.get('/api/logistica/viajes/:id', verLogistica,
    logisticaHandler((db, req) => viajes.obtenerViaje(db, req.params.id)));
  app.patch('/api/logistica/viajes/:id', verLogistica, responsableLogistico,
    logisticaHandler((db, req) => viajes.editarViaje(db, req.params.id, req.body, usuarioDe(req))));
  app.post('/api/logistica/viajes/:id/recibir', verLogistica,
    logisticaHandler((db, req) => viajes.recibirViaje(db, req.params.id, req.body, usuarioDe(req))));

  // Transportistas
  app.get('/api/logistica/transportistas', verLogistica, logisticaHandler((db) => logistica.listarTransportistas(db)));
  app.post('/api/logistica/transportistas', verLogistica, responsableLogistico,
    logisticaHandler((db, req) => logistica.crearTransportista(db, req.body, usuarioDe(req))));
  app.patch('/api/logistica/transportistas/:id', verLogistica, responsableLogistico,
    logisticaHandler((db, req) => logistica.editarTransportista(db, req.params.id, req.body, usuarioDe(req))));
}
