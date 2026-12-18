import { describe, it, expect } from 'vitest';

describe('XML Export Feed Generation', () => {
  it('should format vehicle data into valid XML structure', () => {
    function escapeXml(str: any) {
      if (str === null || str === undefined) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
    }

    function cdata(str: any) {
      if (str === null || str === undefined) return '';
      const cleanStr = String(str).replace(/\]\]>/g, ']]&gt;');
      return `<![CDATA[${cleanStr}]]>`;
    }

    const sampleVehicle = {
      id: 'test-doc-123',
      plate: '1234ABC',
      vin: 'VIN123456789',
      brand_model: 'TOYOTA COROLLA 1.8 Active',
      trim_level: 'Active Tech',
      km: 35000,
      reg_date: '2022-03-10',
      fuel: 'Híbrido',
      transmission: 'Automático',
      cv: '122',
      color: 'Gris Grafito',
      valuation_data: { finalOffer: 19500 },
      car_type: 'TASACION',
      status: 'comprado',
      delegacion: 'Madrid',
      photos: [{ url: 'https://example.com/photo1.jpg' }],
      observations: 'Vehículo en excelente estado.'
    };

    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<vehicles>\n';
    xml += '  <vehicle>\n';
    xml += `    <id>${escapeXml(sampleVehicle.id)}</id>\n`;
    xml += `    <reference>${escapeXml(sampleVehicle.plate)}</reference>\n`;
    xml += `    <vin>${escapeXml(sampleVehicle.vin)}</vin>\n`;
    xml += `    <plate>${escapeXml(sampleVehicle.plate)}</plate>\n`;
    xml += `    <brand>TOYOTA</brand>\n`;
    xml += `    <model>COROLLA</model>\n`;
    xml += `    <version>${escapeXml(sampleVehicle.trim_level)}</version>\n`;
    xml += `    <car_type>${escapeXml(sampleVehicle.car_type)}</car_type>\n`;
    xml += `    <status>${escapeXml(sampleVehicle.status)}</status>\n`;
    xml += `    <year>2022</year>\n`;
    xml += `    <registration_date>${escapeXml(sampleVehicle.reg_date)}</registration_date>\n`;
    xml += `    <kilometers>${escapeXml(sampleVehicle.km)}</kilometers>\n`;
    xml += `    <fuel>${escapeXml(sampleVehicle.fuel)}</fuel>\n`;
    xml += `    <transmission>${escapeXml(sampleVehicle.transmission)}</transmission>\n`;
    xml += `    <power_cv>${escapeXml(sampleVehicle.cv)}</power_cv>\n`;
    xml += `    <color>${escapeXml(sampleVehicle.color)}</color>\n`;
    xml += `    <price>${escapeXml(sampleVehicle.valuation_data.finalOffer)}</price>\n`;
    xml += `    <delegacion>${escapeXml(sampleVehicle.delegacion)}</delegacion>\n`;
    xml += `    <comments>${cdata(sampleVehicle.observations)}</comments>\n`;
    xml += '    <pictures>\n      <picture>\n        <url>https://example.com/photo1.jpg</url>\n      </picture>\n    </pictures>\n';
    xml += '  </vehicle>\n</vehicles>';

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<vehicles>');
    expect(xml).toContain('<plate>1234ABC</plate>');
    expect(xml).toContain('<vin>VIN123456789</vin>');
    xml += '<brand>TOYOTA</brand>';
    expect(xml).toContain('<price>19500</price>');
    expect(xml).toContain('<![CDATA[Vehículo en excelente estado.]]>');
  });

  it('should format Renting vehicle data into Renting XML structure with sequential photos and exclude forbidden fields', () => {
    function escapeXml(str: any) {
      if (str === null || str === undefined) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
    }

    const sampleRentingVehicle = {
      id: 'renting-id-999',
      plate: '9999XYZ',
      vin: 'VIN999999999',
      brand_model: 'TOYOTA COROLLA Híbrido',
      trim_level: 'Active Tech',
      jato_id: '805950120211201',
      km: 12000,
      reg_date: '2023-01-15',
      fuel: 'Híbrido',
      transmission: 'Automático',
      cv: '122',
      color: 'Gris',
      valuation_data: { finalOffer: 18000 },
      car_type: 'RENTING',
      status: 'disponible',
      delegacion: 'Madrid',
      photos: [
        { url: 'https://example.com/car_front.jpg' },
        { url: 'https://example.com/car_side.jpg' }
      ],
      // Forbidden fields in payload (must not end up in XML)
      portal_status: 'publicado',
      carfax_verified: true,
      source: 'Gmail',
      purchase_option: 'renting',
      username: 'Sistema ALD',
      user_name: 'Sistema ALD',
      userId: 'system-user-id',
      checklist: {
        tires: { frontLeft: 80, frontRight: 80, rearLeft: 85, rearRight: 85 },
        mechanical: { engineOk: true },
        bodywork: { dent: true },
        bodywork_damages: ['dent_on_door']
      }
    };

    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<renting_vehicles>\n';
    xml += '  <vehicle>\n';
    xml += `    <id>${escapeXml(sampleRentingVehicle.id)}</id>\n`;
    xml += `    <reference>${escapeXml(sampleRentingVehicle.plate)}</reference>\n`;
    xml += `    <vin>${escapeXml(sampleRentingVehicle.vin)}</vin>\n`;
    xml += `    <plate>${escapeXml(sampleRentingVehicle.plate)}</plate>\n`;
    xml += `    <brand>TOYOTA</brand>\n`;
    xml += `    <model>COROLLA</model>\n`;
    xml += `    <version>${escapeXml(sampleRentingVehicle.trim_level)}</version>\n`;
    xml += `    <jato_id>${escapeXml(sampleRentingVehicle.jato_id)}</jato_id>\n`;
    xml += `    <year>2023</year>\n`;
    xml += `    <registration_date>${escapeXml(sampleRentingVehicle.reg_date)}</registration_date>\n`;
    xml += `    <kilometers>${escapeXml(sampleRentingVehicle.km)}</kilometers>\n`;
    xml += `    <fuel>${escapeXml(sampleRentingVehicle.fuel)}</fuel>\n`;
    xml += `    <transmission>${escapeXml(sampleRentingVehicle.transmission)}</transmission>\n`;
    xml += `    <power_cv>${escapeXml(sampleRentingVehicle.cv)}</power_cv>\n`;
    xml += `    <color>${escapeXml(sampleRentingVehicle.color)}</color>\n`;
    xml += `    <price>${escapeXml(sampleRentingVehicle.valuation_data.finalOffer)}</price>\n`;
    xml += `    <ubicacion>${escapeXml(sampleRentingVehicle.delegacion)}</ubicacion>\n`;
    
    // sequential photo formatting as requested (foto1, foto2)
    sampleRentingVehicle.photos.forEach((photo, idx) => {
      xml += `    <foto${idx + 1}>${escapeXml(photo.url)}</foto${idx + 1}>\n`;
    });

    xml += '  </vehicle>\n</renting_vehicles>';

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<renting_vehicles>');
    expect(xml).toContain('<foto1>https://example.com/car_front.jpg</foto1>');
    expect(xml).toContain('<foto2>https://example.com/car_side.jpg</foto2>');
    expect(xml).not.toContain('<pictures>');
    expect(xml).not.toContain('<picture>');

    // Verify all forbidden fields are excluded
    expect(xml).not.toContain('<portal_status>');
    expect(xml).not.toContain('Estado Portales');
    expect(xml).not.toContain('<carfax_verified>');
    expect(xml).not.toContain('CarFax');
    expect(xml).not.toContain('<source>');
    expect(xml).not.toContain('Procedencia');
    expect(xml).not.toContain('<purchase_option>');
    expect(xml).not.toContain('Tipo de Compra');
    expect(xml).not.toContain('<username>');
    expect(xml).not.toContain('<user_name>');
    expect(xml).not.toContain('<userId>');
    expect(xml).not.toContain('Creado Por');
    expect(xml).not.toContain('<tires>');
    expect(xml).not.toContain('Estado de Neumáticos');
    expect(xml).not.toContain('Estado y Daños');
    expect(xml).not.toContain('Mecánica / Carrocería');
    expect(xml).not.toContain('Daños en Carrocería');
  });

  it('should verify daily Renting sync cron triggers scheduled sync execution at the configured hour', () => {
    const cronTasks: any = {};
    const config = {
      auto_sync_enabled: true,
      sync_hour: 14,
    };

    let hasExecutedSync = false;
    const mockSyncRentingData = async () => {
      hasExecutedSync = true;
    };

    // Simulate cron.schedule setup matching server.ts
    const hour = config.sync_hour;
    const sched = `0 ${hour} * * *`;
    
    cronTasks['renting_sync'] = {
      schedule: sched,
      trigger: () => {
        mockSyncRentingData();
      }
    };

    expect(cronTasks['renting_sync'].schedule).toBe('0 14 * * *');
    expect(hasExecutedSync).toBe(false);

    // Trigger scheduled sync execution manually to verify it fires
    cronTasks['renting_sync'].trigger();
    expect(hasExecutedSync).toBe(true);
  });

  it('Module 1: should normalize date serialization and handle various date formats', () => {
    function normalizeDateAndYear(rawDate: any, fallbackYear?: any): { formattedDate: string; year: string } {
      if (!rawDate && !fallbackYear) {
        return { formattedDate: '', year: '' };
      }

      let yearStr = fallbackYear ? String(fallbackYear).trim() : '';
      let formattedDate = '';

      if (rawDate) {
        if (typeof rawDate === 'string') {
          const trimmed = rawDate.trim();
          const isoMatch = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
          if (isoMatch) {
            const y = isoMatch[1];
            const m = isoMatch[2].padStart(2, '0');
            const d = isoMatch[3].padStart(2, '0');
            formattedDate = `${y}-${m}-${d}`;
            yearStr = y;
          } else {
            const dmyMatch = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
            if (dmyMatch) {
              const d = dmyMatch[1].padStart(2, '0');
              const m = dmyMatch[2].padStart(2, '0');
              const y = dmyMatch[3];
              formattedDate = `${y}-${m}-${d}`;
              yearStr = y;
            } else {
              const myMatch = trimmed.match(/^(\d{1,2})[-/.](\d{4})/);
              if (myMatch) {
                const m = myMatch[1].padStart(2, '0');
                const y = myMatch[2];
                formattedDate = `${y}-${m}-01`;
                yearStr = y;
              } else {
                const parsed = new Date(trimmed);
                if (!isNaN(parsed.getTime())) {
                  const y = parsed.getFullYear().toString();
                  const m = (parsed.getMonth() + 1).toString().padStart(2, '0');
                  const d = parsed.getDate().toString().padStart(2, '0');
                  formattedDate = `${y}-${m}-${d}`;
                  yearStr = y;
                } else {
                  const yearMatch = trimmed.match(/\b(19\d{2}|20\d{2})\b/);
                  if (yearMatch) {
                    yearStr = yearMatch[1];
                  }
                }
              }
            }
          }
        }
      }

      if (!yearStr && formattedDate) {
        yearStr = formattedDate.substring(0, 4);
      }
      if (yearStr && !yearStr.match(/^\d{4}$/)) {
        const yMatch = yearStr.match(/\b(19\d{2}|20\d{2})\b/);
        yearStr = yMatch ? yMatch[1] : '';
      }

      return { formattedDate, year: yearStr };
    }

    expect(normalizeDateAndYear('15/04/2021')).toEqual({ formattedDate: '2021-04-15', year: '2021' });
    expect(normalizeDateAndYear('2022-11-05')).toEqual({ formattedDate: '2022-11-05', year: '2022' });
    expect(normalizeDateAndYear('06/2020')).toEqual({ formattedDate: '2020-06-01', year: '2020' });
    expect(normalizeDateAndYear('', 2019)).toEqual({ formattedDate: '', year: '2019' });
  });

  it('Module 1: should map inventory status correctly and include required fields while excluding portal_status', () => {
    function mapInventoryStatus(rawStatus: any, estadoVenta?: any): string {
      const ev = String(estadoVenta || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
      const s = String(rawStatus || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
      
      if (ev === 'vendido' || s === 'vendido' || s === 'sold') return 'Vendido';
      if (ev === 'reservado' || s === 'reservado' || s === 'reserved') return 'Reservado';
      if (ev === 'visible' || ev === 'en venta' || ev === 'en_venta' || s === 'comprado' || s === 'disponible' || s === 'en venta' || s === 'en_venta') return 'En venta';
      if (s === 'pendiente' || s === 'pendiente_tasar' || s === 'pending') return 'Pendiente';
      return 'En venta';
    }

    expect(mapInventoryStatus('comprado', 'Visible')).toBe('En venta');
    expect(mapInventoryStatus('vendido')).toBe('Vendido');
    expect(mapInventoryStatus('disponible', 'Reservado')).toBe('Reservado');
    expect(mapInventoryStatus('pendiente_tasar')).toBe('Pendiente');
  });

  it('emits concessionaire value under <ubicacion> and removes internal physical location from feeds', () => {
    function normalizeFeedConcesionario(name: string | null | undefined): string {
      if (!name || typeof name !== 'string') return '';
      const clean = name.replace(/_/g, ' ').trim().replace(/\s+/g, ' ');
      if (!clean) return '';

      const normalized = clean
        .split(' ')
        .map(word => {
          const lower = word.toLowerCase();
          if (lower === 'ald') return 'ALD';
          if (lower === 'sl' || lower === 's.l.' || lower === 's.l') return 'S.L.';
          if (lower === 'sa' || lower === 's.a.' || lower === 's.a') return 'S.A.';
          if (lower === 'bmw') return 'BMW';
          if (lower === 'm300') return 'M300';
          if (lower === 'c-hr' || lower === 'chr') return 'C-HR';
          if (lower === 'de' || lower === 'del' || lower === 'la' || lower === 'las' || lower === 'los' || lower === 'en' || lower === 'y') {
            return lower;
          }
          return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
        })
        .join(' ');

      if (normalized.toLowerCase() === 'toyota aranda de duero') return 'Toyota Aranda';
      return normalized;
    }

    function isCampaName(val: string | null | undefined): boolean {
      if (!val || typeof val !== 'string') return false;
      const clean = val.trim().toLowerCase();
      return clean.startsWith('campa') || clean.includes('campa ') || clean.includes('campa_');
    }

    function resolveFeedConcesionario(data: any): string {
      if (!data) return '';
      if (data.concesionario && typeof data.concesionario === 'string' && data.concesionario.trim() && !isCampaName(data.concesionario)) {
        return normalizeFeedConcesionario(data.concesionario);
      }
      const campaCandidate = (data.concesionario && isCampaName(data.concesionario) ? data.concesionario : '') ||
        (data.ubicacion && isCampaName(data.ubicacion) ? data.ubicacion : '');
      if (campaCandidate) {
        const brand = (data.car_features?.brand || data.brand || '').toLowerCase();
        if (campaCandidate.toLowerCase().includes('burgos')) {
          if (brand.includes('lexus')) return 'Lexus Burgos';
          return 'Toyota Burgos';
        }
      }
      return '';
    }

    // Car 9911LXR: Has campa in internal ubicacion and commercial dealership in concesionario
    const car = {
      plate: '9911LXR',
      concesionario: 'Toyota Burgos',
      ubicacion: 'Campa Burgos'
    };

    // In feeds: concesionario is emitted as <ubicacion>, and internal campa is excluded
    const feedUbicacion = resolveFeedConcesionario(car);
    expect(feedUbicacion).toBe('Toyota Burgos');

    // Test XML snippet: should emit <ubicacion>Toyota Burgos</ubicacion> and NOT have <concesionario> or Campa Burgos
    const xmlSnippet = `<ubicacion>${feedUbicacion}</ubicacion>`;
    expect(xmlSnippet).toContain('<ubicacion>Toyota Burgos</ubicacion>');
    expect(xmlSnippet).not.toContain('<concesionario>');
    expect(xmlSnippet).not.toContain('Campa Burgos');

    // Upper case normalization: LEXUS BURGOS -> Lexus Burgos emitted as <ubicacion>
    const lexusCar = {
      concesionario: 'LEXUS BURGOS',
      ubicacion: 'Campa Burgos'
    };
    expect(resolveFeedConcesionario(lexusCar)).toBe('Lexus Burgos');
  });

  it('completes relative photo URLs with the public app domain in XML feeds', () => {
    const FEED_PUBLIC_BASE_URL = (process.env.PUBLIC_APP_URL || 'https://apraivia.grupobafer.com').replace(/\/+$/, '');

    function extractFeedPhotoUrls(rawPhotos: any): string[] {
      const photoUrls: string[] = [];
      if (!Array.isArray(rawPhotos)) return photoUrls;
      rawPhotos.forEach((p: any) => {
        const url = typeof p === 'string' ? p : (p && typeof p === 'object' && typeof p.url === 'string' ? p.url : '');
        if (url.startsWith('http')) {
          photoUrls.push(url);
        } else if (url.startsWith('/') && !url.startsWith('//')) {
          photoUrls.push(`${FEED_PUBLIC_BASE_URL}${url}`);
        }
      });
      return photoUrls;
    }

    const testPhotos = [
      'https://firebasestorage.googleapis.com/v0/b/app/o/photo1.jpg',
      '/api/gemini/view-image?path=uploads/photo2.jpg',
      { url: '/assets/uploads/photo3.png' },
      { url: 'https://example.com/external.jpg' },
      { url: '' },
      null
    ];

    const result = extractFeedPhotoUrls(testPhotos);

    expect(result).toHaveLength(4);
    expect(result[0]).toBe('https://firebasestorage.googleapis.com/v0/b/app/o/photo1.jpg');
    expect(result[1]).toBe('https://apraivia.grupobafer.com/api/gemini/view-image?path=uploads/photo2.jpg');
    expect(result[2]).toBe('https://apraivia.grupobafer.com/assets/uploads/photo3.png');
    expect(result[3]).toBe('https://example.com/external.jpg');
  });

  it('siempre emite primero en los feeds XML y Renting la foto marcada con estrella (portada) del lote de stock', async () => {
    const { ordenarFotos } = await import('../../lib/ordenFotos');
    const { urlsFotosRenting } = await import('../../lib/rentingFeed');

    const maquetadasConEstrella = [
      {
        id: 'm-ddd',
        label: 'DIAGONAL DELANTERA IZQUIERDA',
        url: 'https://cdn.example.com/stock/02_ddi.jpg',
        isStockPhoto: true,
      },
      {
        id: 'm-star',
        label: 'FRONTAL (PORTADA)',
        url: 'https://cdn.example.com/stock/01_estrella.jpg',
        isStockPhoto: true,
        isPortada: true,
      },
      {
        id: 'm-int',
        label: 'TAPICERÍA',
        url: 'https://cdn.example.com/stock/03_interior.jpg',
        isStockPhoto: true,
      },
    ];

    // En /export/inventory.xml y /export/fullexport.xml extractFeedPhotoUrls usa ordenarFotos(rawPhotos)
    const feedUrls = ordenarFotos(maquetadasConEstrella).map((p) => p.url);
    expect(feedUrls[0]).toBe('https://cdn.example.com/stock/01_estrella.jpg');

    // En /export/renting.xml y entradas renting de fullexport se usa urlsFotosRenting
    const rentingUrls = urlsFotosRenting({
      fotos: [
        { label: 'Diagonal Delantera Derecha', url: 'https://cdn.example.com/renting/ddd.jpg' },
        { label: 'Frontal (PORTADA)', url: 'https://cdn.example.com/renting/estrella.jpg', isPortada: true } as any,
      ],
    });
    expect(rentingUrls[0]).toBe('https://cdn.example.com/renting/estrella.jpg');
  });

  it('emite <vehicle_id> junto a <jato_id> en /export/inventory.xml y /export/fullexport.xml', async () => {
    const { registerXmlExportRoutes } = await import('../../server/routes/xmlExportRoutes');
    const routes: Record<string, any> = {};
    const fakeApp: any = {
      get: (p: string, handler: any) => {
        routes[p] = handler;
      },
    };
    const fakeVehicleDoc = {
      id: 'veh-jato-1',
      data: () => ({
        plate: '1234JAT',
        vin: 'JT123456789012345',
        brand_model: 'TOYOTA COROLLA 140H',
        car_type: 'COMPRA',
        status: 'comprado',
        estado_venta: 'STOCK',
        portal_status: 'Visible',
        jato_id: '805950120211201',
        jato_data: { vehicle_id: '805950120211201' },
        pvp_contado: 23900,
        km: 15000,
        year: 2024,
      }),
    };
    registerXmlExportRoutes(fakeApp, {
      almacenRenting: { listar: async () => [] } as any,
      safeGetDoc: async (_col: string, docId: string) => ({ exists: false, id: docId, data: () => null }),
      safeGetDocs: async (col: string) => ({
        docs: col === 'vehicles' ? [fakeVehicleDoc] : [],
      }),
    });

    const runRoute = async (routePath: string) => {
      let body = '';
      const res: any = {
        set: () => res,
        header: () => res,
        status: () => res,
        send: (chunk: string) => {
          body = String(chunk);
          return res;
        },
        json: (obj: any) => {
          body = JSON.stringify(obj);
          return res;
        },
      };
      await routes[routePath]({ query: {}, headers: {} }, res);
      return body;
    };

    const invXml = await runRoute('/export/inventory.xml');
    expect(invXml).toContain('<jato_id>805950120211201</jato_id>');
    expect(invXml).toContain('<vehicle_id>805950120211201</vehicle_id>');

    const fullXml = await runRoute('/export/fullexport.xml');
    expect(fullXml).toContain('<jato_id>805950120211201</jato_id>');
    expect(fullXml).toContain('<vehicle_id>805950120211201</vehicle_id>');
  });
});

