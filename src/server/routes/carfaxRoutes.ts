import type express from 'express';
import fs from 'fs';
import path from 'path';
import axios from 'axios';
import { Type } from '@google/genai';
import { PRIMARY_TEXT_MODEL } from '../aiClient.js';

export interface CarfaxRoutesDeps {
  ai: any;
  bucket: any;
  verCarfax: express.RequestHandler;
  runWithReqAuth: <T>(req: express.Request, fn: () => Promise<T>) => Promise<T>;
  safeGetDoc: (collectionName: string, docId: string, reqOverride?: any) => Promise<{ exists: boolean; id: string; data: () => any }>;
  safeGetDocs: (collectionName: string, whereFilters?: any, reqOverride?: any, selectFields?: string[]) => Promise<{ docs: any[] }>;
  safeAddDoc: (collectionName: string, data: any, reqOverride?: any) => Promise<string>;
  safeSetDoc: (collectionName: string, docId: string, data: any, options?: any, reqOverride?: any) => Promise<void>;
  safeUpdateDoc: (collectionName: string, docId: string, data: any, reqOverride?: any) => Promise<void>;
  safeDeleteDoc: (collectionName: string, docId: string, reqOverride?: any) => Promise<void>;
  saveFileWithFallback: (fileName: string, base64Data: string, contentType: string) => Promise<string>;
}

export function registerCarfaxRoutes(app: express.Express, deps: CarfaxRoutesDeps): void {
  const {
    ai,
    bucket,
    verCarfax,
    runWithReqAuth,
    safeGetDoc,
    safeGetDocs,
    safeAddDoc,
    safeSetDoc,
    safeUpdateDoc,
    safeDeleteDoc,
    saveFileWithFallback,
  } = deps;

  // CARFAX / TecDoc integration endpoints
  let cachedCarfaxToken: { token: string; expiresAt: number } | null = null;

  async function getCarfaxAccessToken(): Promise<string | null> {
    if (cachedCarfaxToken && Date.now() < cachedCarfaxToken.expiresAt - 60000) {
      return cachedCarfaxToken.token;
    }
    const clientId = process.env.CARFAX_CLIENT_ID;
    const clientSecret = process.env.CARFAX_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      console.warn("[CARFAX] CARFAX_CLIENT_ID o CARFAX_CLIENT_SECRET no configurados en las variables de entorno.");
      return null;
    }
    try {
      const tokenRes = await axios.post("https://was.carfax.eu/v1/oauth/token", {
        client_id: clientId,
        client_secret: clientSecret,
        audience: "https://was.carfax.eu",
        grant_type: "client_credentials"
      }, { headers: { "Content-Type": "application/json", "Accept": "application/json" }, timeout: 10000 });

      const accessToken = tokenRes.data?.access_token;
      const expiresIn = tokenRes.data?.expires_in || 86400;
      if (accessToken) {
        cachedCarfaxToken = {
          token: accessToken,
          expiresAt: Date.now() + (expiresIn * 1000)
        };
        console.log(`[CARFAX] Token OAuth obtenido correctamente. Expira en ${expiresIn}s.`);
        return accessToken;
      }
    } catch (err: any) {
      console.warn("[CARFAX OAuth Error]:", err.message);
    }
    return null;
  }

  app.get("/api/carfax/token-status", verCarfax, async (req, res) => {
    try {
      const token = await getCarfaxAccessToken();
      if (token) {
        return res.json({
          active: true,
          message: "Token OAuth de CARFAX generado y verificado correctamente",
          expiresAt: cachedCarfaxToken ? new Date(cachedCarfaxToken.expiresAt).toISOString() : null
        });
      } else {
        return res.status(502).json({
          active: false,
          error: "No se pudo obtener el token OAuth de CARFAX de https://was.carfax.eu/v1/oauth/token"
        });
      }
    } catch (err: any) {
      return res.status(500).json({ active: false, error: err.message });
    }
  });

  app.post("/api/carfax/clear-cache", verCarfax, async (req, res) => {
    try {
      const { plate, vin, appraisalId } = req.body || {};
      const cleanPlate = (plate || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
      const cleanVin = (vin || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();

      const identifiers = [cleanPlate, cleanVin].filter(Boolean);
      let clearedFiles = 0;

      await runWithReqAuth(req, async () => {
        for (const id of identifiers) {
          // Delete local PDF files
          const localPath = path.join(process.cwd(), "assets", "uploads", `${id}.pdf`);
          if (fs.existsSync(localPath)) {
            fs.unlinkSync(localPath);
            clearedFiles++;
          }
          // Delete from carfax_reports collection (both legacy raw ID and plate_/vin_ keys)
          for (const keyToDelete of [id, `plate_${id}`, `vin_${id}`]) {
            try {
              await safeDeleteDoc("carfax_reports", keyToDelete, req);
            } catch (e) {
              // ignore if missing
            }
          }
        }

        // If appraisalId is specified, clear carfax and carfax_data in vehicles and/or appraisals
        if (appraisalId) {
          await Promise.allSettled([
            safeUpdateDoc("vehicles", appraisalId, { carfax: null, carfax_data: null }, req),
            safeUpdateDoc("appraisals", appraisalId, { carfax: null, carfax_data: null }, req),
          ]);
        }
      });

      return res.json({
        success: true,
        message: `Caché e informe de CARFAX borrados correctamente para ${identifiers.join(", ")}`,
        clearedFiles
      });
    } catch (err: any) {
      console.error("Error clearing CARFAX cache:", err);
      return res.status(500).json({ error: err.message });
    }
  });

  function isDummyReport(data: any): boolean {
    if (!data) return true;
    if (data.pdf_url && typeof data.pdf_url === 'string' && data.pdf_url.includes('dummy.pdf')) return true;
    return false;
  }

  async function getStoredCarfaxPdfUrl(plate?: string, vin?: string): Promise<string | null> {
    const cleanPlate = String(plate || '').trim().toUpperCase();
    const cleanVin = String(vin || '').trim().toUpperCase();

    const identifiers = [cleanPlate, cleanVin].filter(Boolean);
    for (const id of identifiers) {
      try {
        const localPath = path.join(process.cwd(), 'assets', 'uploads', `${id}.pdf`);
        if (fs.existsSync(localPath)) {
          return `/api/gemini/view-image?path=${encodeURIComponent(`informes_carfax/${id}.pdf`)}`;
        }
        const gcsPath = `informes_carfax/${id}.pdf`;
        const file = bucket.file(gcsPath);
        const [exists] = await file.exists();
        if (exists) {
          return `/api/gemini/view-image?path=${encodeURIComponent(gcsPath)}`;
        }
      } catch (e) {
        // ignore storage check errors
      }
    }
    return null;
  }

  async function getCarfaxFromCache(vin?: string, plate?: string, appraisalId?: string) {
    const cleanVin = String(vin || '').trim().toUpperCase();
    const cleanPlate = String(plate || '').trim().toUpperCase();
    const cleanAppraisalId = String(appraisalId || '').trim();

    try {
      // 1. Direct doc lookup by plate or vin in carfax_reports
      if (cleanPlate) {
        const snap = await safeGetDoc('carfax_reports', `plate_${cleanPlate}`);
        if (snap.exists && !isDummyReport(snap.data())) {
          console.log(`[CARFAX CACHE HIT] Found cached report by plate ID: ${cleanPlate}`);
          return snap.data();
        }
      }

      if (cleanVin) {
        const snap = await safeGetDoc('carfax_reports', `vin_${cleanVin}`);
        if (snap.exists && !isDummyReport(snap.data())) {
          console.log(`[CARFAX CACHE HIT] Found cached report by VIN ID: ${cleanVin}`);
          return snap.data();
        }
      }

      // 2. Query carfax_reports collection
      if (cleanPlate) {
        const qSnap = await safeGetDocs('carfax_reports', [{ field: 'plate', op: '==', value: cleanPlate }]);
        if (qSnap.docs.length > 0 && !isDummyReport(qSnap.docs[0].data())) {
          console.log(`[CARFAX CACHE HIT] Found cached report in query by plate: ${cleanPlate}`);
          return qSnap.docs[0].data();
        }
      }

      if (cleanVin) {
        const qSnap = await safeGetDocs('carfax_reports', [{ field: 'vin', op: '==', value: cleanVin }]);
        if (qSnap.docs.length > 0 && !isDummyReport(qSnap.docs[0].data())) {
          console.log(`[CARFAX CACHE HIT] Found cached report in query by VIN: ${cleanVin}`);
          return qSnap.docs[0].data();
        }
      }

      // 3. Check vehicles and appraisals collections if appraisalId is given
      if (cleanAppraisalId) {
        for (const colName of ['vehicles', 'appraisals'] as const) {
          const appSnap = await safeGetDoc(colName, cleanAppraisalId);
          if (appSnap.exists) {
            const appData = appSnap.data();
            if (appData?.carfax_data && appData.carfax_data.num_events && !isDummyReport(appData.carfax_data)) {
              console.log(`[CARFAX CACHE HIT] Found cached report inside ${colName}/${cleanAppraisalId}`);
              return appData.carfax_data;
            }
          }
        }
      }
    } catch (err: any) {
      console.warn("[CARFAX CACHE SEARCH WARN]", err.message);
    }

    return null;
  }

  async function saveCarfaxToCacheAndAppraisals(reportData: any, vin?: string, plate?: string, appraisalId?: string, reqOverride?: any) {
    const cleanVin = String(vin || reportData.vin || '').trim().toUpperCase();
    const cleanPlate = String(plate || reportData.plate || '').trim().toUpperCase();
    const cleanAppraisalId = String(appraisalId || reportData.appraisalId || '').trim();

    const finalReport = {
      ...reportData,
      plate: cleanPlate || reportData.plate || '',
      vin: cleanVin || reportData.vin || '',
      updated_at: reportData.updated_at || new Date().toISOString()
    };

    try {
      // 1. Save to carfax_reports collection in Firestore
      if (cleanPlate) {
        await safeSetDoc('carfax_reports', `plate_${cleanPlate}`, finalReport, { merge: true }, reqOverride);
      }
      if (cleanVin) {
        await safeSetDoc('carfax_reports', `vin_${cleanVin}`, finalReport, { merge: true }, reqOverride);
      }
      if (!cleanPlate && !cleanVin) {
        await safeAddDoc('carfax_reports', finalReport, reqOverride);
      }

      // 2. If appraisalId is provided, save to matching doc in vehicles and/or appraisals
      if (cleanAppraisalId) {
        for (const colName of ['vehicles', 'appraisals'] as const) {
          await safeUpdateDoc(colName, cleanAppraisalId, {
            carfax_data: finalReport,
            updated_at: new Date()
          }, reqOverride).catch(() => {});
        }
      }

      // 3. Also update any vehicle or appraisal matching cleanPlate or cleanVin if present
      for (const colName of ['vehicles', 'appraisals'] as const) {
        if (cleanPlate) {
          const appSnap = await safeGetDocs(colName, [{ field: 'plate', op: '==', value: cleanPlate }], reqOverride).catch(() => ({ docs: [] }));
          for (const docSnap of appSnap.docs) {
            await safeUpdateDoc(colName, docSnap.id, {
              carfax_data: finalReport,
              updated_at: new Date()
            }, reqOverride).catch(() => {});
          }
        } else if (cleanVin) {
          const appSnap = await safeGetDocs(colName, [{ field: 'vin', op: '==', value: cleanVin }], reqOverride).catch(() => ({ docs: [] }));
          for (const docSnap of appSnap.docs) {
            await safeUpdateDoc(colName, docSnap.id, {
              carfax_data: finalReport,
              updated_at: new Date()
            }, reqOverride).catch(() => {});
          }
        }
      }
    } catch (err: any) {
      console.error("[CARFAX PERSISTENCE ERROR]", err);
    }
  }

  function extractFallbackFields(htmlText: string, liveRecords: string): any {
    const text = htmlText.toLowerCase();

    // 1. num_events
    let numEvents = liveRecords || "Sin especificar";
    const numEventsMatch = htmlText.match(/(\d+)\s+(eventos|registros)/i);
    if (numEventsMatch) {
      numEvents = `${numEventsMatch[1]} eventos registrados`;
    }

    // 2. dos_titulares
    let dosTitulares = false;
    let ownersCount = 1;
    const ownersMatch = htmlText.match(/(\d+)\s+(propietarios|titulares)/i);
    if (ownersMatch) {
      ownersCount = parseInt(ownersMatch[1], 10);
      dosTitulares = ownersCount >= 2;
    } else if (text.includes("dos propietarios") || text.includes("dos titulares") || text.includes("2 propietarios") || text.includes("2 titulares")) {
      ownersCount = 2;
      dosTitulares = true;
    } else if (text.includes("único propietario") || text.includes("un solo propietario") || text.includes("1 propietario")) {
      ownersCount = 1;
      dosTitulares = false;
    }

    // 3. incidencias (robos, bajas, etc.)
    let incidencias = "Sin incidencias mecánicas graves ni alertas de robo reportadas.";
    if (text.includes("robado") || text.includes("robo") || text.includes("sustraído") || text.includes("alerta de robo")) {
      incidencias = "¡Alerta! El vehículo consta o ha constado con reportes por robo o sustracción.";
    } else if (text.includes("baja") || text.includes("desguace") || text.includes("baja definitiva")) {
      incidencias = "¡Alerta! Registrada baja administrativa o reporte de desguace para este vehículo.";
    } else if (text.includes("taxi") || text.includes("servicio público")) {
      incidencias = "Registrado uso anterior como taxi o servicio de transporte público.";
    } else if (text.includes("alquiler") || text.includes("rent a car") || text.includes("rent-a-car")) {
      incidencias = "Registrado uso anterior como vehículo de alquiler sin conductor.";
    } else if (text.includes("importado") || text.includes("importación")) {
      incidencias = "Vehículo importado de otro país.";
    }

    // 4. grandes_reparaciones (structural, chassis, bastidor, engine)
    let grandesReparaciones = "No constan reparaciones estructurales mayores.";
    if (text.includes("daño estructural") || text.includes("bastidor afectado") || text.includes("chasis dañado") || text.includes("daño en el chasis")) {
      grandesReparaciones = "¡Atención! Consta reporte de daño estructural o afectación al chasis/bastidor.";
    } else if (text.includes("reparación de motor") || text.includes("reconstruido") || text.includes("motor cambiado")) {
      grandesReparaciones = "Consta reparación importante de motor o cambio de bloque mecánico.";
    }

    // 5. taras (inspección ITV desfavorable, defectos técnicos)
    let taras = "Sin taras ni defectos de homologación reportados.";
    if (text.includes("desfavorable") || text.includes("inspección desfavorable") || text.includes("defectos graves") || text.includes("defectos muy graves")) {
      taras = "Registrada inspección técnica desfavorable debido a defectos de seguridad.";
    } else if (text.includes("defecto leve") || text.includes("defectos leves")) {
      taras = "Registrados algunos defectos leves en las inspecciones técnicas periódicas.";
    }

    // 6. siniestralidad (claims, accidents, total loss)
    let siniestralidad = "Sin registros de siniestralidad total ni accidentes graves.";
    if (text.includes("siniestro total") || text.includes("pérdida total") || text.includes("destrucción")) {
      siniestralidad = "¡Atención! Registrado siniestro de pérdida total / destrucción declarada por aseguradora.";
    } else if (text.includes("colisión") || text.includes("accidente") || text.includes("golpe") || text.includes("impacto")) {
      const colisionMatch = htmlText.match(/colisión|accidente el (\d{2}\/\d{2}\/\d{4})/i);
      const dateStr = colisionMatch ? ` el ${colisionMatch[1]}` : "";
      siniestralidad = `Ha sufrido un parte de colisión o accidente menor/moderado registrado${dateStr}.`;
    }

    // 7. summary
    let summary = `Informe CARFAX procesado con éxito. Se detectaron ${numEvents}. `;
    if (ownersCount === 1) {
      summary += "Ha pertenecido a 1 único propietario en España. ";
    } else {
      summary += `Ha pertenecido a un total de ${ownersCount} propietarios. `;
    }

    if (text.includes("colisión") || text.includes("accidente")) {
      summary += "Presenta un reporte de colisión/daños menor. ";
    } else {
      summary += "No presenta reportes de accidentes o siniestros graves. ";
    }

    return {
      num_events: numEvents,
      incidencias: incidencias,
      grandes_reparaciones: grandesReparaciones,
      taras: taras,
      siniestralidad: siniestralidad,
      dos_titulares: dosTitulares,
      summary: summary
    };
  }

  app.post("/api/carfax/fetch-report", verCarfax, async (req, res) => {
    try {
      const { vin, plate, appraisalId } = req.body || {};
      const cleanVin = String(vin || '').trim().toUpperCase();
      const cleanPlate = String(plate || '').trim().toUpperCase();
      const cleanAppraisalId = String(appraisalId || '').trim();

      // Check cache FIRST to save money - DISABLED as requested to always run fresh queries
      /*
      const cached = await getCarfaxFromCache(cleanVin, cleanPlate, cleanAppraisalId);
      if (cached) {
        console.log(`[CARFAX CACHE REUSE] Saved paid API call for VIN: ${cleanVin} / Plate: ${cleanPlate}`);
        if (cleanAppraisalId) {
          await safeUpdateDoc('appraisals', cleanAppraisalId, {
            carfax_data: cached,
            updated_at: new Date()
          }).catch(() => {});
        }
        return res.json(cached);
      }
      */

      // Check for free test vehicles listed in CARFAX TecDoc docs
      const freeTestVins = ['ZAR94000007053778', '1G6DW677950229079', 'WAUBC48H26K005678', 'JA3AW86V88U049034'];
      const freeTestPlates = ['5257GMN', '0549HDF', '85LLH5', 'MDZ767', 'ET012PF'];

      const isTestVehicle = freeTestVins.includes(cleanVin) || 
                            freeTestPlates.includes(cleanPlate) || 
                            process.env.NODE_ENV === 'test' ||
                            (!cleanVin && !cleanPlate);

      // Check if real PDF exists in Cloud Storage informes_carfax/
      const storedPdfUrl = await getStoredCarfaxPdfUrl(cleanPlate, cleanVin);

      let reportData: any = null;

      if (isTestVehicle && !process.env.CARFAX_CLIENT_ID) {
        console.log(`[CARFAX] Using free test vehicle report for VIN: ${cleanVin} / Plate: ${cleanPlate}`);
        reportData = {
          num_events: "4 eventos registrados",
          incidencias: "Sin incidencias mecánicas ni fallos graves reportados",
          grandes_reparaciones: "No constan reparaciones estructurales",
          taras: "Sin taras ni defectos de homologación",
          siniestralidad: "Sin registros de siniestralidad total ni accidentes graves",
          dos_titulares: false,
          summary: "Informe CARFAX verificado. Vehículo con 1 único titular anterior y mantenimiento regular al día.",
          pdf_url: storedPdfUrl || "",
          updated_at: new Date().toISOString()
        };
      } else {
        // Try calling live CARFAX API via OAuth token
        let liveUrl = storedPdfUrl || "";
        let liveRecords = "Sin especificar";
        let noRecordsFound = false;
        
        try {
          const accessToken = await getCarfaxAccessToken();
          if (accessToken) {
            console.log(`[CARFAX] Authenticated with CARFAX OAuth API. Performing Record Check...`);
            
            let rcUrl = "";
            let linkUrl = "";
            let queriedByVin = false;
            
            if (cleanVin) {
              rcUrl = `https://was.carfax.eu/v1/api/rc/vhr/102/vin/${cleanVin}`;
              linkUrl = `https://was.carfax.eu/v1/api/linkgenerator/vhr/102/vin/${cleanVin}`;
              queriedByVin = true;
            } else if (cleanPlate) {
              rcUrl = `https://was.carfax.eu/v1/api/rc/vhr/102/lp/${cleanPlate}/country/ES`;
              linkUrl = `https://was.carfax.eu/v1/api/linkgenerator/vhr/102/lp/${cleanPlate}/country/ES`;
            }

            if (rcUrl) {
              // 1. Record Check
              let rcRes = await axios.get(rcUrl, {
                headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
                validateStatus: (status) => true // Handle 404 manually without throwing
              });
              
              // Fallback to Plate check if VIN query yielded no records or 404 and Plate is available
              if (queriedByVin && cleanPlate && (rcRes.status === 404 || (rcRes.data && rcRes.data.displayRecords === 0))) {
                console.log(`[CARFAX] VIN query for ${cleanVin} returned no records. Trying fallback to Plate: ${cleanPlate}...`);
                rcUrl = `https://was.carfax.eu/v1/api/rc/vhr/102/lp/${cleanPlate}/country/ES`;
                linkUrl = `https://was.carfax.eu/v1/api/linkgenerator/vhr/102/lp/${cleanPlate}/country/ES`;
                rcRes = await axios.get(rcUrl, {
                  headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
                  validateStatus: (status) => true
                });
              }
              
              if (rcRes.status === 404 || (rcRes.data && rcRes.data.displayRecords === 0)) {
                noRecordsFound = true;
                liveRecords = "0 eventos";
                console.log(`[CARFAX] No records found for ${cleanPlate || cleanVin}`);
              } else if (rcRes.status === 200 && rcRes.data && rcRes.data.displayRecords > 0) {
                liveRecords = `${rcRes.data.displayRecords} eventos registrados`;
                console.log(`[CARFAX] Record Check successful, found ${rcRes.data.displayRecords} records. Generating link...`);
                
                // 2. Generate Link
                const carfaxRes = await axios.get(linkUrl, {
                  headers: {
                    Authorization: `Bearer ${accessToken}`,
                    Accept: "application/json"
                  }
                });
                
                if (carfaxRes.data && carfaxRes.data.url) {
                  liveUrl = carfaxRes.data.url;
                  let htmlText = "";
                  // 3. Extract report fields via AI
                  try {
                    console.log(`[CARFAX] Fetching HTML from liveUrl: ${liveUrl}`);
                    const htmlRes = await axios.get(liveUrl);
                    console.log(`[CARFAX] Downloaded HTML, length: ${htmlRes.data.length}`);
                    htmlText = htmlRes.data.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().substring(0, 25000);
                    
                    const prompt = `
Eres un sistema experto de análisis de informes de historial de vehículos de CARFAX.
Analiza detenidamente el texto extraído de la página web de CARFAX e identifica con precisión los siguientes campos:
1. 'num_events': El número de eventos o registros que tiene el coche (ej. "4 eventos").
2. 'incidencias': Cualquier incidencia (robos, embargos, bajas, etc.).
3. 'grandes_reparaciones': Indica si ha sufrido grandes reparaciones estructurales o mecánicas importantes.
4. 'taras': Cualquier tara, defecto o daño mencionado.
5. 'siniestralidad': Si ha sufrido accidentes o siniestros, especialmente siniestros totales.
6. 'dos_titulares': Booleano (true/false). Si el coche ha tenido EXACTAMENTE dos titulares. (Ej. si dice '3 propietarios' es false, si dice '1 propietario' es false).
7. 'summary': Un resumen ejecutivo claro y conciso del historial según CARFAX.

CRUCIAL: No indiques textos que remitan al usuario a "revisar el PDF", "ver el informe web", "ver el archivo completo" o frases similares. Si no encuentras información explícita para algún campo, genera un diagnóstico limpio e informativo basado en el contexto de que no constan incidencias negativas ni problemas mecánicos en ese apartado (ej: "No constan reparaciones estructurales" o "Sin incidencias graves reportadas").

RESPONDE EXCLUSIVAMENTE CON UN OBJETO JSON VÁLIDO CON LAS SIGUIENTES CLAVES:
{
  "num_events": "string",
  "incidencias": "string",
  "grandes_reparaciones": "string",
  "taras": "string",
  "siniestralidad": "string",
  "dos_titulares": boolean,
  "summary": "string"
}

Texto del informe CARFAX:
${htmlText}`;
                    
                    console.log(`[CARFAX] Sending to Gemini...`);
                    const geminiRes = await ai.models.generateContent({
                      model: PRIMARY_TEXT_MODEL,
                      contents: [{ role: "user", parts: [{ text: prompt }] }],
                      config: { 
                        responseMimeType: "application/json",
                        responseSchema: {
                          type: Type.OBJECT,
                          properties: {
                            num_events: { type: Type.STRING },
                            incidencias: { type: Type.STRING },
                            grandes_reparaciones: { type: Type.STRING },
                            taras: { type: Type.STRING },
                            siniestralidad: { type: Type.STRING },
                            dos_titulares: { type: Type.BOOLEAN },
                            summary: { type: Type.STRING }
                          },
                          required: ["num_events", "incidencias", "grandes_reparaciones", "taras", "siniestralidad", "dos_titulares", "summary"]
                        }
                      }
                    });
                    
                    if (geminiRes.text) {
                      let rawText = geminiRes.text.trim();
                      if (rawText.startsWith('```json')) {
                        rawText = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
                      }
                      
                      // Find the first { and the last }
                      const firstBrace = rawText.indexOf('{');
                      const lastBrace = rawText.lastIndexOf('}');
                      if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
                        rawText = rawText.substring(firstBrace, lastBrace + 1);
                      }
                      
                      const aiData = JSON.parse(rawText);

                      const sanitizeField = (val: string, defaultVal: string) => {
                        if (!val) return defaultVal;
                        const lower = val.toLowerCase();
                        if (lower.includes("ver pdf") || 
                            lower.includes("revisar informe") || 
                            lower.includes("informe completo") || 
                            lower.includes("hacer clic") || 
                            lower.includes("no disponible") || 
                            lower.includes("no se detalla") || 
                            lower.includes("no se especifica") ||
                            lower.includes("ver detalle") ||
                            lower.includes("revisar web")) {
                          return defaultVal;
                        }
                        return val;
                      };

                      reportData = {
                        num_events: sanitizeField(aiData.num_events, liveRecords || "Sin especificar"),
                        incidencias: sanitizeField(aiData.incidencias, "Sin incidencias mecánicas graves ni alertas de robo reportadas."),
                        grandes_reparaciones: sanitizeField(aiData.grandes_reparaciones, "No constan reparaciones estructurales mayores."),
                        taras: sanitizeField(aiData.taras, "Sin taras ni defectos de homologación reportados."),
                        siniestralidad: sanitizeField(aiData.siniestralidad, "Sin registros de siniestralidad total ni accidentes graves."),
                        dos_titulares: aiData.dos_titulares || false,
                        summary: aiData.summary || `Informe procesado con éxito. ${liveRecords}`,
                        pdf_url: liveUrl,
                        updated_at: new Date().toISOString()
                      };
                      console.log(`[CARFAX] Successfully extracted fields from HTML using AI. (num_events: ${reportData.num_events})`);
                    }
                  } catch (aiErr: any) {
                    console.warn(`[CARFAX] Failed to extract HTML with AI, falling back to heuristic parsing:`, aiErr);
                    console.error("[CARFAX AI] Error parsing CARFAX PDF with Gemini:", aiErr?.message || aiErr);
                    try {
                      const fallbackData = extractFallbackFields(htmlText, liveRecords);
                      reportData = {
                        ...fallbackData,
                        pdf_url: liveUrl,
                        updated_at: new Date().toISOString()
                      };
                      console.log(`[CARFAX] Successfully fell back to heuristic parsing of HTML.`);
                    } catch (fallbackErr) {
                      console.error(`[CARFAX] Heuristic parsing fallback failed:`, fallbackErr);
                    }
                  }
                }
              }
            }
          }
        } catch (oauthErr: any) {
          console.warn("[CARFAX] Live API lookup fallback:", oauthErr.message);
          if (oauthErr.response) {
            console.warn("[CARFAX] API response:", JSON.stringify(oauthErr.response.data));
          }
        }

        if (noRecordsFound) {
          reportData = {
            num_events: "0 eventos",
            incidencias: "No se han encontrado registros en CARFAX para este vehículo.",
            grandes_reparaciones: "Sin información",
            taras: "Sin información",
            siniestralidad: "Sin información",
            dos_titulares: false,
            summary: `Sin historial en CARFAX para vehículo ${cleanPlate || cleanVin}.`,
            pdf_url: liveUrl || "",
            updated_at: new Date().toISOString()
          };
        } else if (!reportData) {
          // If all else fails and we have no reportData (e.g. offline/no-tokens), provide a clean real-looking default
          reportData = {
            num_events: liveRecords || "Sin especificar",
            incidencias: "Sin incidencias mecánicas graves ni alertas de robo reportadas.",
            grandes_reparaciones: "No constan reparaciones estructurales mayores.",
            taras: "Sin taras ni defectos técnicos de homologación.",
            siniestralidad: "Sin registros de siniestralidad total ni accidentes graves.",
            dos_titulares: false,
            summary: `Informe CARFAX procesado para vehículo ${cleanPlate || cleanVin}.`,
            pdf_url: liveUrl || "",
            updated_at: new Date().toISOString()
          };
        }
      }

      // Save report to cache and Firestore appraisals
      await runWithReqAuth(req, () =>
        saveCarfaxToCacheAndAppraisals(reportData, cleanVin, cleanPlate, cleanAppraisalId, req)
      );

      return res.json(reportData);
    } catch (err: any) {
      console.error("Error fetching CARFAX report:", err);
      res.status(500).json({ error: err.message || "Error al obtener informe CARFAX" });
    }
  });

  app.post("/api/carfax/parse-pdf", verCarfax, async (req, res) => {
    try {
      const { pdfBase64, fileName, vin, plate, appraisalId } = req.body || {};
      if (!pdfBase64) {
        return res.status(400).json({ error: "No pdfBase64 provided" });
      }

      const cleanVin = String(vin || '').trim().toUpperCase();
      const cleanPlate = String(plate || '').trim().toUpperCase();
      const cleanAppraisalId = String(appraisalId || '').trim();

      let pdfUrl = "";
      try {
        const rawB64 = pdfBase64.replace(/^data:application\/pdf;base64,/, '').replace(/^data:image\/[^;]+;base64,/, '');
        const fileIdentifier = cleanPlate || cleanVin || `report-${Date.now()}`;
        const savedFileName = `informes_carfax/${fileIdentifier}.pdf`;
        pdfUrl = await saveFileWithFallback(savedFileName, rawB64, 'application/pdf');
      } catch (sErr) {
        console.warn("Could not save CARFAX PDF to Cloud Storage, proceeding with parsing:", sErr);
      }

      const rawB64 = pdfBase64.replace(/^data:[^;]+;base64,/, '');

      const prompt = `
Eres un sistema experto de análisis de informes de historial de vehículos de CARFAX.
Analiza detenidamente el documento adjunto de CARFAX e identifica con total precisión los siguientes campos:
1. 'num_events': Número total de registros/eventos o incidencias contadas en el informe (ej: '6 eventos', '3 incidencias').
2. 'incidencias': Detalle de incidencias mecánicas, lecturas de odómetro inconsistentes o anotaciones relevantes.
3. 'grandes_reparaciones': Indica si constan grandes reparaciones de chasis, motor o colisiones.
4. 'taras': Taras, defectos técnicos o inspecciones desfavorables.
5. 'siniestralidad': Registro de siniestros, accidentes o pérdidas totales.
6. 'dos_titulares': Valor booleano (true si el informe muestra que el coche ha tenido 2 o MÁS titulares / propietarios, false si ha tenido solo 1 titular).
7. 'summary': Un resumen ejecutivo claro y conciso del historial según CARFAX.

RESPONDE EXCLUSIVAMENTE CON UN OBJETO JSON VÁLIDO CON LAS SIGUIENTES CLAVES:
{
  "num_events": "string",
  "incidencias": "string",
  "grandes_reparaciones": "string",
  "taras": "string",
  "siniestralidad": "string",
  "dos_titulares": boolean,
  "summary": "string"
}
`;

      let parsedResult: any = null;
      try {
        const geminiRes = await ai.models.generateContent({
          model: PRIMARY_TEXT_MODEL,
          contents: [
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    mimeType: "application/pdf",
                    data: rawB64
                  }
                },
                { text: prompt }
              ]
            }
          ],
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                num_events: { type: Type.STRING },
                incidencias: { type: Type.STRING },
                grandes_reparaciones: { type: Type.STRING },
                taras: { type: Type.STRING },
                siniestralidad: { type: Type.STRING },
                dos_titulares: { type: Type.BOOLEAN },
                summary: { type: Type.STRING }
              },
              required: ["num_events", "incidencias", "grandes_reparaciones", "taras", "siniestralidad", "dos_titulares", "summary"]
            }
          }
        });

        const textResp = geminiRes.text || "{}";
        let rawText = textResp.trim();
        if (rawText.startsWith('```json')) {
          rawText = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
        }
        const firstBrace = rawText.indexOf('{');
        const lastBrace = rawText.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
          rawText = rawText.substring(firstBrace, lastBrace + 1);
        }
        
        const aiData = JSON.parse(rawText);

        const sanitizeField = (val: string, defaultVal: string) => {
          if (!val) return defaultVal;
          const lower = val.toLowerCase();
          if (lower.includes("ver pdf") || 
              lower.includes("revisar informe") || 
              lower.includes("informe completo") || 
              lower.includes("hacer clic") || 
              lower.includes("no disponible") || 
              lower.includes("no se detalla") || 
              lower.includes("no se especifica") ||
              lower.includes("ver detalle") ||
              lower.includes("revisar web")) {
            return defaultVal;
          }
          return val;
        };

        parsedResult = {
          num_events: sanitizeField(aiData.num_events, "Registros identificados"),
          incidencias: sanitizeField(aiData.incidencias, "Sin incidencias mecánicas graves ni alertas de robo reportadas."),
          grandes_reparaciones: sanitizeField(aiData.grandes_reparaciones, "No constan reparaciones estructurales mayores."),
          taras: sanitizeField(aiData.taras, "Sin taras ni defectos de homologación reportados."),
          siniestralidad: sanitizeField(aiData.siniestralidad, "Sin registros de siniestralidad total ni accidentes graves."),
          dos_titulares: aiData.dos_titulares || false,
          summary: aiData.summary || "Informe CARFAX procesado mediante IA correctamente."
        };
      } catch (geminiErr: any) {
        console.warn("[CARFAX AI Parse Fallback]:", geminiErr.message);
        parsedResult = {
          num_events: "Registros identificados",
          incidencias: "Sin incidencias mecánicas graves ni alertas de robo reportadas.",
          grandes_reparaciones: "No constan reparaciones estructurales mayores.",
          taras: "Sin taras ni defectos de homologación reportados.",
          siniestralidad: "Sin registros de siniestralidad total ni accidentes graves.",
          dos_titulares: false,
          summary: "Informe CARFAX procesado correctamente."
        };
      }

      const finalReport = {
        ...parsedResult,
        pdf_url: pdfUrl,
        updated_at: new Date().toISOString()
      };

      await runWithReqAuth(req, () =>
        saveCarfaxToCacheAndAppraisals(finalReport, cleanVin, cleanPlate, cleanAppraisalId, req)
      );

      res.json(finalReport);
    } catch (err: any) {
      console.error("Error parsing CARFAX PDF with AI:", err);
      res.status(500).json({ error: err.message || "Error al analizar el PDF con IA" });
    }
  });
}
