import type express from 'express';
import { conHistoricoDeSociedad, SISTEMA_WALCU } from '../../lib/historico.js';
import { hasPermission } from '../../lib/permissions.js';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface WalcuRoutesDeps {
  verCrm: express.RequestHandler;
  safeGetDoc: (collectionName: string, docId: string, reqOverride?: any) => Promise<{ exists: boolean; id: string; data: () => any }>;
  safeGetDocs: (collectionName: string, whereFilters?: any, reqOverride?: any, selectFields?: string[]) => Promise<{ docs: any[] }>;
  safeAddDoc: (collectionName: string, data: any, reqOverride?: any) => Promise<string>;
  safeUpdateDoc: (collectionName: string, docId: string, data: any, reqOverride?: any) => Promise<void>;
}

export function registerWalcuRoutes(app: express.Express, deps: WalcuRoutesDeps): void {
  const { verCrm, safeGetDoc, safeGetDocs, safeAddDoc, safeUpdateDoc } = deps;

  app.post("/api/walcu/send-jsonlead", async (req, res) => {
    let leadId: string | null = null;
    let recipientStr = '';
    let jsonLead: any = null;
    let rawAppraisalData: any = null;
    let source: 'auto' | 'manual' = 'auto';
    let sentByUser = '';

    try {
      const uid = (req as any).user?.uid;
      if (!uid) return res.status(401).json({ error: "No autorizado" });

      const { appraisalData, manualSource, recipientOverride, senderUser, notes } = req.body || {};
      const hasRecipientOverride = Boolean(recipientOverride && typeof recipientOverride === 'string' && recipientOverride.trim());
      const [callerDoc, permDoc] = await Promise.all([
        safeGetDoc('users', uid, req),
        safeGetDoc('settings', 'role_permissions', req),
      ]);
      const callerRole = callerDoc.exists ? callerDoc.data()?.role : undefined;
      const perms = permDoc.exists ? permDoc.data() : null;

      if (manualSource || hasRecipientOverride) {
        if (!hasPermission(perms, callerRole, 'view_crm')) {
          return res.status(403).json({ error: "Permisos insuficientes para envío manual o cambio de destinatario en Walcu CRM" });
        }
      } else if (!hasPermission(perms, callerRole, 'create_appraisals') && !hasPermission(perms, callerRole, 'view_crm')) {
        return res.status(403).json({ error: "Permisos insuficientes para enviar leads a Walcu" });
      }

      rawAppraisalData = appraisalData || {};
      source = manualSource ? 'manual' : 'auto';
      sentByUser = senderUser || '';
      
      const settingsDoc = await safeGetDoc('settings', 'walcu_integration', req);
      const walcuSettings = (settingsDoc && settingsDoc.exists) ? settingsDoc.data() : { enabled: true, fields: [] };
      
      const effectiveEmail = hasRecipientOverride
        ? recipientOverride.trim()
        : (walcuSettings.email || '');

      if (!effectiveEmail) {
        return res.status(400).json({ success: false, message: "No se ha configurado ningún correo electrónico de destino para Walcu" });
      }

      if (!manualSource && walcuSettings.enabled === false) {
        return res.json({ success: false, message: "Walcu integration disabled or no email set" });
      }

      recipientStr = effectiveEmail;

      const activeFields = Array.isArray(walcuSettings.fields) && walcuSettings.fields.length > 0 
        ? walcuSettings.fields 
        : ['matricula', 'bastidor', 'marca', 'modelo', 'precio_tasacion', 'precio_venta', 'cliente_nombre', 'cliente_telefono', 'cliente_email', 'cliente_dni', 'km', 'combustible', 'fecha_matriculacion', 'acabado', 'tiene_iva', 'estado', 'tipo_coche', 'color', 'transmision', 'potencia_cv', 'cilindrada_cc', 'puertas'];

      const brandModel = appraisalData.brand_model || `${appraisalData.brand || ''} ${appraisalData.model || ''}`.trim();
      const make = appraisalData.brand || (brandModel ? brandModel.split(' ')[0] : '');
      const model = appraisalData.model || (brandModel ? brandModel.split(' ').slice(1).join(' ') : '');

      // Prepare JSONLead object
      jsonLead = {
        version: "https://jsonlead.org/2.0.0/schema",
        customer: {
          contacts: [],
          custom: {}
        },
        appraisal_lead: {
          vehicles: [
            {
              make: activeFields.includes('marca') ? make : undefined,
              model: activeFields.includes('modelo') ? model : undefined,
              license_plate: activeFields.includes('matricula') ? (appraisalData.plate || '') : undefined,
              vin: activeFields.includes('bastidor') ? (appraisalData.vin || '') : undefined,
            }
          ],
          custom: {}
        }
      };

      // Customer data
      if (activeFields.includes('cliente_nombre') && appraisalData.client_name) {
        jsonLead.customer.name = { first: appraisalData.client_name };
      }
      if (activeFields.includes('cliente_telefono') && appraisalData.client_phone) {
        jsonLead.customer.contacts.push({ phones: [appraisalData.client_phone] });
      }
      if (activeFields.includes('cliente_email') && appraisalData.client_email) {
        jsonLead.customer.contacts.push({ emails: [appraisalData.client_email] });
      }
      if (activeFields.includes('cliente_dni') && appraisalData.client_dni) {
        jsonLead.customer.custom.dni = appraisalData.client_dni;
      }

      // Appraisal custom data
      const valuationPrice = appraisalData.valuation_data?.finalOffer || appraisalData.final_offer || appraisalData.precio_compra_entrada || appraisalData.precio_tasacion;
      if (activeFields.includes('precio_tasacion') && valuationPrice) {
        jsonLead.appraisal_lead.custom.precio_tasacion = valuationPrice;
      }
      const salePrice = appraisalData.sale_price || appraisalData.pvp_contado || appraisalData.precio_venta;
      if (activeFields.includes('precio_venta') && salePrice) {
        jsonLead.appraisal_lead.custom.precio_venta = salePrice;
      }
      if (activeFields.includes('km') && appraisalData.km) {
        jsonLead.appraisal_lead.vehicles[0].mileage = appraisalData.km;
      }
      if (activeFields.includes('combustible') && appraisalData.fuel) {
        jsonLead.appraisal_lead.custom.combustible = appraisalData.fuel;
      }
      if (activeFields.includes('fecha_matriculacion') && (appraisalData.reg_date || appraisalData.registration_date)) {
        jsonLead.appraisal_lead.vehicles[0].registration_date = appraisalData.reg_date || appraisalData.registration_date;
      }
      if (activeFields.includes('acabado') && (appraisalData.trim_level || appraisalData.trim)) {
        jsonLead.appraisal_lead.vehicles[0].trim = appraisalData.trim_level || appraisalData.trim;
      }
      if (activeFields.includes('tiene_iva')) {
        jsonLead.appraisal_lead.custom.tiene_iva = (appraisalData.has_iva || appraisalData.tiene_iva) ? 'Sí' : 'No';
      }
      if (activeFields.includes('estado') && appraisalData.status) {
        jsonLead.appraisal_lead.custom.estado = appraisalData.status;
      }
      if (activeFields.includes('tipo_coche') && appraisalData.car_type) {
        jsonLead.appraisal_lead.custom.tipo_coche = appraisalData.car_type;
      }
      if (activeFields.includes('color') && (appraisalData.car_features?.color || appraisalData.color)) {
        jsonLead.appraisal_lead.vehicles[0].color = appraisalData.car_features?.color || appraisalData.color;
      }
      if (activeFields.includes('transmision') && (appraisalData.car_features?.transmission || appraisalData.transmission)) {
        jsonLead.appraisal_lead.vehicles[0].transmission = appraisalData.car_features?.transmission || appraisalData.transmission;
      }
      if (activeFields.includes('potencia_cv') && (appraisalData.car_features?.power || appraisalData.potencia_cv)) {
        jsonLead.appraisal_lead.custom.potencia_cv = appraisalData.car_features?.power || appraisalData.potencia_cv;
      }
      if (activeFields.includes('cilindrada_cc') && (appraisalData.car_features?.engine_cc || appraisalData.cilindrada_cc)) {
        jsonLead.appraisal_lead.custom.cilindrada_cc = appraisalData.car_features?.engine_cc || appraisalData.cilindrada_cc;
      }
      if (activeFields.includes('motor') && (appraisalData.car_features?.motor || appraisalData.motor)) {
        jsonLead.appraisal_lead.custom.motor = appraisalData.car_features?.motor || appraisalData.motor;
      }
      if (activeFields.includes('puertas') && (appraisalData.car_features?.doors || appraisalData.puertas)) {
        jsonLead.appraisal_lead.vehicles[0].doors = appraisalData.car_features?.doors || appraisalData.puertas;
      }

      // Generate human readable summary
      let humanReadable = '<h3>Detalles de la Tasación</h3><ul>';
      humanReadable += `<li><strong>Vehículo:</strong> ${escapeHtml(brandModel || 'No especificado')}</li>`;
      humanReadable += `<li><strong>Matrícula:</strong> ${escapeHtml(appraisalData.plate || 'No especificada')}</li>`;
      humanReadable += `<li><strong>Bastidor:</strong> ${escapeHtml(appraisalData.vin || 'No especificado')}</li>`;
      if (appraisalData.client_name) humanReadable += `<li><strong>Cliente:</strong> ${escapeHtml(appraisalData.client_name)}</li>`;
      if (appraisalData.client_phone) humanReadable += `<li><strong>Teléfono:</strong> ${escapeHtml(appraisalData.client_phone)}</li>`;
      if (appraisalData.client_email) humanReadable += `<li><strong>Email:</strong> ${escapeHtml(appraisalData.client_email)}</li>`;
      if (valuationPrice) humanReadable += `<li><strong>Precio Tasación:</strong> ${escapeHtml(valuationPrice)} €</li>`;
      if (salePrice) humanReadable += `<li><strong>Precio Venta:</strong> ${escapeHtml(salePrice)} €</li>`;
      if (notes) humanReadable += `<li><strong>Notas:</strong> ${escapeHtml(notes)}</li>`;
      humanReadable += '</ul>';
      humanReadable += '<h4>JSONLead Formato:</h4>';
      humanReadable += `<pre style="background:#f4f4f4;padding:10px;border-radius:5px;font-size:12px;overflow-x:auto;">${escapeHtml(JSON.stringify(jsonLead, null, 2))}</pre>`;

      const emailHtml = `
<div id="jsonlead" style="display:none;">
${JSON.stringify(jsonLead, null, 2)}
</div>
${humanReadable}
`;

      const emailsToSend = effectiveEmail.split(',').map((e: string) => e.trim()).filter(Boolean);
      
      const { sendEmail } = await import("../../services/emailService.js");
      await sendEmail({
        to: emailsToSend,
        subject: `Nueva Tasación - JSONLead ${appraisalData.plate ? `(${appraisalData.plate})` : ''}`,
        html: emailHtml
      });

      // Save record to sent_leads tracking collection
      const leadRecord = {
        created_at: new Date().toISOString(),
        status: 'sent',
        source: source,
        recipient_email: effectiveEmail,
        sent_by_user: sentByUser,
        client_name: appraisalData.client_name || '',
        client_phone: appraisalData.client_phone || '',
        client_email: appraisalData.client_email || '',
        client_dni: appraisalData.client_dni || '',
        brand_model: brandModel || '',
        brand: make || '',
        model: model || '',
        plate: appraisalData.plate || '',
        vin: appraisalData.vin || '',
        km: Number(appraisalData.km) || 0,
        fuel: appraisalData.fuel || '',
        reg_date: appraisalData.reg_date || appraisalData.registration_date || '',
        trim_level: appraisalData.trim_level || appraisalData.trim || '',
        valuation_price: Number(valuationPrice) || 0,
        sale_price: Number(salePrice) || 0,
        jsonlead_payload: jsonLead,
        notes: notes || '',
        last_sent_at: new Date().toISOString(),
        resend_count: 0
      };

      try {
        leadId = await safeAddDoc('sent_leads', leadRecord, req);
      } catch (dbErr) {
        console.warn("[WALCU-LOG] Failed to save sent_leads record:", dbErr);
      }

      return res.json({ success: true, message: "JSONLead enviado correctamente", leadId, lead: { id: leadId, ...leadRecord } });
    } catch (err: any) {
      console.error("Error sending JSONLead:", err);
      try {
        const failedRecord = {
          created_at: new Date().toISOString(),
          status: 'error',
          source: source,
          recipient_email: recipientStr || 'No configurado',
          sent_by_user: sentByUser,
          client_name: rawAppraisalData?.client_name || '',
          client_phone: rawAppraisalData?.client_phone || '',
          client_email: rawAppraisalData?.client_email || '',
          plate: rawAppraisalData?.plate || '',
          brand_model: rawAppraisalData?.brand_model || '',
          jsonlead_payload: jsonLead,
          error_message: err.message || "Error al enviar correo",
          last_sent_at: new Date().toISOString(),
          resend_count: 0
        };
        leadId = await safeAddDoc('sent_leads', failedRecord, req);
      } catch (logErr) {
        console.warn("[WALCU-LOG] Failed to save error record:", logErr);
      }

      return res.status(500).json({ error: err.message || "Error sending JSONLead", leadId });
    }
  });

  // GET /api/walcu/leads-history
  app.get("/api/walcu/leads-history", verCrm, async (req, res) => {
    try {
      const snap = await safeGetDocs('sent_leads', undefined, req);
      const leads = (snap.docs || []).map((d: any) => ({
        id: d.id,
        ...d.data()
      }));

      // Sort newest first
      leads.sort((a: any, b: any) => {
        const dateA = new Date(a.created_at || a.last_sent_at || 0).getTime();
        const dateB = new Date(b.created_at || b.last_sent_at || 0).getTime();
        return dateB - dateA;
      });

      return res.json({
        success: true,
        leads,
        stats: {
          total: leads.length,
          sent: leads.filter((l: any) => l.status === 'sent').length,
          error: leads.filter((l: any) => l.status === 'error').length,
          manual: leads.filter((l: any) => l.source === 'manual').length,
          auto: leads.filter((l: any) => l.source === 'auto').length
        }
      });
    } catch (err: any) {
      console.error("Error fetching leads history:", err);
      return res.status(500).json({ error: err.message || "Error fetching leads history" });
    }
  });

  // POST /api/walcu/resend-lead/:id
  app.post("/api/walcu/resend-lead/:id", verCrm, async (req, res) => {
    try {
      const { id } = req.params;
      const leadSnap = await safeGetDoc('sent_leads', id, req);
      if (!leadSnap || !leadSnap.exists) {
        return res.status(404).json({ error: "Lead no encontrado" });
      }

      const leadData = leadSnap.data();
      const recipient = leadData.recipient_email;
      if (!recipient) {
        return res.status(400).json({ error: "El lead no tiene correo de destino configurado" });
      }

      const jsonLead = leadData.jsonlead_payload || {};
      
      let humanReadable = '<h3>Detalles del Lead (Reenvío Walcu)</h3><ul>';
      humanReadable += `<li><strong>Vehículo:</strong> ${leadData.brand_model || 'No especificado'}</li>`;
      humanReadable += `<li><strong>Matrícula:</strong> ${leadData.plate || 'No especificada'}</li>`;
      humanReadable += `<li><strong>Bastidor:</strong> ${leadData.vin || 'No especificado'}</li>`;
      if (leadData.client_name) humanReadable += `<li><strong>Cliente:</strong> ${leadData.client_name}</li>`;
      if (leadData.client_phone) humanReadable += `<li><strong>Teléfono:</strong> ${leadData.client_phone}</li>`;
      if (leadData.client_email) humanReadable += `<li><strong>Email:</strong> ${leadData.client_email}</li>`;
      if (leadData.valuation_price) humanReadable += `<li><strong>Precio Tasación:</strong> ${leadData.valuation_price} €</li>`;
      if (leadData.sale_price) humanReadable += `<li><strong>Precio Venta:</strong> ${leadData.sale_price} €</li>`;
      humanReadable += '</ul>';
      humanReadable += '<h4>JSONLead Formato:</h4>';
      humanReadable += `<pre style="background:#f4f4f4;padding:10px;border-radius:5px;font-size:12px;overflow-x:auto;">${JSON.stringify(jsonLead, null, 2)}</pre>`;

      const emailHtml = `
<div id="jsonlead" style="display:none;">
${JSON.stringify(jsonLead, null, 2)}
</div>
${humanReadable}
`;

      const emailsToSend = recipient.split(',').map((e: string) => e.trim()).filter(Boolean);
      const { sendEmail } = await import("../../services/emailService.js");
      await sendEmail({
        to: emailsToSend,
        subject: `Reenvío Tasación - JSONLead ${leadData.plate ? `(${leadData.plate})` : ''}`,
        html: emailHtml
      });

      const newCount = (leadData.resend_count || 0) + 1;
      const now = new Date().toISOString();
      await safeUpdateDoc('sent_leads', id, {
        status: 'sent',
        error_message: null,
        resend_count: newCount,
        last_sent_at: now
      }, req);

      return res.json({ success: true, message: "Lead reenviado con éxito", resend_count: newCount, last_sent_at: now });
    } catch (err: any) {
      console.error("Error resending lead:", err);
      return res.status(500).json({ error: err.message || "Error al reenviar lead" });
    }
  });

  app.post("/api/walcu/webhook", async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      console.warn("[WALCU-WEBHOOK] Unauthorized access attempt: missing or invalid authorization header");
      return res.status(401).json({ error: "Missing or invalid authorization header" });
    }
    const token = authHeader.split(' ')[1];

    try {
      const settingsDoc = await safeGetDoc('settings', 'walcu_integration');
      const expectedToken = settingsDoc?.exists ? settingsDoc.data()?.webhookToken : null;
      if (!expectedToken || typeof expectedToken !== 'string' || expectedToken !== token) {
        console.warn("[WALCU-WEBHOOK] Unauthorized access attempt: invalid bearer token");
        return res.status(401).json({ error: "Invalid token" });
      }
      
      console.log("[WALCU-WEBHOOK] Received incoming payload:", JSON.stringify(req.body));
      const { Matricula, "Campo Vendido": campoVendido, Precio } = req.body;

      if (!Matricula || campoVendido === undefined || Precio === undefined) {
        console.warn("[WALCU-WEBHOOK] Payload missing required fields. Matricula:", Matricula, "Campo Vendido:", campoVendido, "Precio:", Precio);
        return res.status(400).json({ error: "Missing required fields: Matricula, Campo Vendido, Precio" });
      }

      const isVendido = campoVendido === true || String(campoVendido).toLowerCase() === 'true' || String(campoVendido).toLowerCase() === 'vendido';
      
      if (isVendido) {
        console.log(`[WALCU-WEBHOOK] Processing vehicle sale update. Plate: ${Matricula}, Price: ${Precio}`);
        const vehiclesSnap = await safeGetDocs('vehicles', [
          { field: 'plate', op: '==', value: Matricula }
        ]).catch(() => ({ docs: [] as any[] }));
        const targetCol = vehiclesSnap.docs.length > 0 ? 'vehicles' : 'appraisals';
        const targetSnap = vehiclesSnap.docs.length > 0
          ? vehiclesSnap
          : await safeGetDocs('appraisals', [{ field: 'plate', op: '==', value: Matricula }]);

        if (targetSnap.docs.length === 0) {
          console.warn(`[WALCU-WEBHOOK] No vehicle found matching plate: ${Matricula}`);
          return res.status(404).json({ error: "Vehicle not found" });
        }

        for (const docSnap of targetSnap.docs) {
          const appData = docSnap.data();
          console.log(`[WALCU-WEBHOOK] Updating vehicle status to "vendido" for ${targetCol}/${docSnap.id} (Plate: ${Matricula})`);
          await safeUpdateDoc(targetCol, docSnap.id, conHistoricoDeSociedad(appData, {
            status: 'vendido',
            vendido: true,
            estado_venta: 'Vendido',
            portal_status: 'No Visible',
            estado_portales: 'No Visible',
            publish_in_portals: false,
            sale_price: Number(Precio),
            sold_date: new Date().toISOString().split('T')[0],
            updated_at: new Date()
          }, SISTEMA_WALCU));
        }
        console.log(`[WALCU-WEBHOOK] Successfully marked vehicle with plate ${Matricula} as "vendido" with sale price ${Precio}`);
        return res.json({ success: true, message: "Updated successfully" });
      } else {
        console.log(`[WALCU-WEBHOOK] Vehicle ${Matricula} is not sold (Campo Vendido = ${campoVendido}), ignoring`);
        return res.json({ success: true, message: "Not sold, ignored" });
      }
    } catch (err: any) {
      console.error("[WALCU-WEBHOOK] Error in walcu webhook handler:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  });
}
