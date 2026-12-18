import type express from 'express';

export interface MonitoringRoutesDeps {
  requireAdmin: express.RequestHandler;
  safeGetDoc: (collectionName: string, docId: string, reqOverride?: any) => Promise<{ exists: boolean; id: string; data: () => any }>;
  runWithReqAuth: <T>(req: express.Request, fn: () => Promise<T>) => Promise<T>;
  firestoreDatabaseId?: string;
  stockPhotosPrefix?: string;
  appVersion?: string;
  errorMonitor: {
    recordError: (input: any, opts?: any) => Promise<{ id: string; alerted: boolean }>;
    listErrors: (filters: any) => Promise<any>;
    updateErrorStatus: (id: string, status: 'open' | 'resolved', actor: string) => Promise<void>;
    clearResolvedErrors: () => Promise<number>;
    getAlertingConfig: () => Promise<any>;
    saveAlertingConfig: (body: any, actor: string) => Promise<any>;
  };
}

export function registerMonitoringRoutes(app: express.Express, deps: MonitoringRoutesDeps): void {
  const { requireAdmin, safeGetDoc, runWithReqAuth, errorMonitor, firestoreDatabaseId, stockPhotosPrefix, appVersion } = deps;

  const healthPayload = () => ({
    status: 'ok',
    uptime: process.uptime(),
    environment: process.env.NODE_ENV || 'development',
    ...(firestoreDatabaseId ? { databaseId: firestoreDatabaseId } : {}),
    ...(stockPhotosPrefix ? { stockPhotosPrefix } : {}),
    ...(appVersion ? { appVersion } : {}),
    timestamp: new Date().toISOString(),
  });

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json(healthPayload());
  });

  app.get('/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json(healthPayload());
  });

  app.post('/api/monitoring/client-error', async (req, res) => {
    const user = (req as any).user;
    if (!user?.uid) return res.status(401).json({ error: 'No autorizado' });

    try {
      const body = req.body || {};
      if (!body.message || !body.category) {
        return res.status(400).json({ error: 'Faltan campos obligatorios (category, message)' });
      }

      let userRole = typeof body.user_role === 'string' ? body.user_role : undefined;
      try {
        const userDoc = await safeGetDoc('users', user.uid, req);
        if (userDoc.exists && userDoc.data()?.role) {
          userRole = userDoc.data().role;
        }
      } catch {
        // No bloquear reporte si falla lectura del rol
      }

      const result = await runWithReqAuth(req, () =>
        errorMonitor.recordError({
          severity: body.severity,
          source: body.source || 'client',
          category: String(body.category),
          message: String(body.message),
          stack: body.stack ? String(body.stack) : undefined,
          route: body.route ? String(body.route) : undefined,
          http_status: typeof body.http_status === 'number' ? body.http_status : undefined,
          duration_ms: typeof body.duration_ms === 'number' ? body.duration_ms : undefined,
          user_id: user.uid,
          user_email: user.email || undefined,
          user_role: userRole,
          context: body.context && typeof body.context === 'object' ? body.context : undefined,
        })
      );

      res.json({ ok: true, id: result.id, alerted: result.alerted });
    } catch (err: any) {
      console.error('[Monitoring] Error persisting client-error:', err);
      res.status(200).json({ ok: false, error: 'Error interno al guardar reporte' });
    }
  });

  app.get('/api/monitoring/errors', requireAdmin, async (req, res) => {
    try {
      const { status, severity, source, limit } = req.query;
      const data = await runWithReqAuth(req, () =>
        errorMonitor.listErrors({
          status: typeof status === 'string' ? status : undefined,
          severity: typeof severity === 'string' ? severity : undefined,
          source: typeof source === 'string' ? source : undefined,
          limit: typeof limit === 'string' ? parseInt(limit, 10) : undefined,
        })
      );
      res.json({ success: true, ...data });
    } catch (err: any) {
      console.error('[Monitoring] Error listing system_errors:', err);
      res.status(500).json({ error: 'Error al cargar los logs del sistema' });
    }
  });

  app.patch('/api/monitoring/errors/:id/status', requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body || {};
      if (status !== 'open' && status !== 'resolved') {
        return res.status(400).json({ error: 'Estado inválido' });
      }
      const actor = (req as any).user?.email || (req as any).user?.uid || 'admin';
      await runWithReqAuth(req, () => errorMonitor.updateErrorStatus(id, status, actor));
      res.json({ success: true });
    } catch (err: any) {
      console.error('[Monitoring] Error updating error status:', err);
      res.status(500).json({ error: 'Error al actualizar el estado' });
    }
  });

  app.delete('/api/monitoring/errors/resolved', requireAdmin, async (req, res) => {
    try {
      const deleted = await runWithReqAuth(req, () => errorMonitor.clearResolvedErrors());
      res.json({ success: true, deleted });
    } catch (err: any) {
      console.error('[Monitoring] Error clearing resolved errors:', err);
      res.status(500).json({ error: 'Error al limpiar logs resueltos' });
    }
  });

  app.get('/api/monitoring/settings', requireAdmin, async (req, res) => {
    try {
      const config = await runWithReqAuth(req, () => errorMonitor.getAlertingConfig());
      res.json({ success: true, config });
    } catch (err: any) {
      console.error('[Monitoring] Error loading alerting config:', err);
      res.status(500).json({ error: 'Error al cargar la configuración de alertas' });
    }
  });

  app.post('/api/monitoring/settings', requireAdmin, async (req, res) => {
    try {
      const actor = (req as any).user?.email || (req as any).user?.uid || 'admin';
      const config = await runWithReqAuth(req, () => errorMonitor.saveAlertingConfig(req.body || {}, actor));
      res.json({ success: true, config });
    } catch (err: any) {
      console.error('[Monitoring] Error saving alerting config:', err);
      res.status(500).json({ error: 'Error al guardar la configuración de alertas' });
    }
  });

  app.post('/api/monitoring/test-alert', requireAdmin, async (req, res) => {
    try {
      const user = (req as any).user;
      const result = await runWithReqAuth(req, () =>
        errorMonitor.recordError(
          {
            severity: 'warning',
            source: 'server',
            category: 'test_alert',
            message: 'Alerta de prueba generada manualmente desde el panel de Logs & Alertas',
            route: 'POST /api/monitoring/test-alert',
            user_id: user?.uid,
            user_email: user?.email,
            user_role: 'admin',
            context: { triggeredBy: user?.email || 'admin' },
          },
          { forceAlert: true }
        )
      );
      res.json({ success: true, id: result.id, alerted: result.alerted });
    } catch (err: any) {
      console.error('[Monitoring] Error sending test alert:', err);
      res.status(500).json({ error: err?.message || 'Error al enviar la alerta de prueba' });
    }
  });
}
