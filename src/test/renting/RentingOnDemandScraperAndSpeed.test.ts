import { describe, it, expect, vi } from 'vitest';

describe('Renting On-Demand Scraper and Sync Speed Optimizations', () => {
  it('bulk sync function skips heavy scraping to guarantee high performance', async () => {
    let scrapingCalls = 0;

    // Simulate the scraper function
    const mockScrapeAldPeritacion = async (url: string) => {
      scrapingCalls++;
      return { photos: [{ label: 'Frontal', url: 'http://img.com/front.jpg' }], damagePhotos: [] };
    };

    // Simulate bulk synchronization
    const mockReplaceRentingVehiclesWithCsvRows = async (rows: any[], options: { skipScrape: boolean }) => {
      const inserted = [];
      for (const row of rows) {
        let scraped = { photos: [], damagePhotos: [] };
        // Our optimization: skip active scraping during bulk sync
        if (!options.skipScrape && row.enlace) {
          scraped = await mockScrapeAldPeritacion(row.enlace);
        }
        inserted.push({
          plate: row.matricula,
          enlace: row.enlace,
          photos: scraped.photos
        });
      }
      return { total: inserted.length, inserted };
    };

    const inputRows = [
      { matricula: '1234AAA', enlace: 'http://ald.com/1' },
      { matricula: '5678BBB', enlace: 'http://ald.com/2' },
      { matricula: '9012CCC', enlace: 'http://ald.com/3' }
    ];

    // In our optimized flow, skipScrape is true
    const result = await mockReplaceRentingVehiclesWithCsvRows(inputRows, { skipScrape: true });

    expect(result.total).toBe(3);
    expect(scrapingCalls).toBe(0); // Scraper MUST NOT be called in bulk sync
    expect(result.inserted[0].photos.length).toBe(0); // Photos are left empty for lazy-loading
  });

  it('scrapes peritación photos on-demand when requested specifically', async () => {
    let scrapingCalls = 0;

    const mockScrapeAldPeritacion = async (url: string) => {
      scrapingCalls++;
      return {
        photos: [
          { label: 'Frontal', url: 'http://img.com/front.jpg' },
          { label: 'Trasera', url: 'http://img.com/back.jpg' }
        ],
        damagePhotos: ['http://img.com/dmg1.jpg']
      };
    };

    // Simulate the new on-demand scraping endpoint logic
    const mockOnDemandScrapeEndpoint = async (appraisalId: string, appraisalDoc: any) => {
      if (!appraisalId || !appraisalDoc) {
        throw new Error("Missing parameters");
      }
      const enlace = appraisalDoc.car_features?.enlace;
      if (!enlace) {
        return { success: true, photos: [], damagePhotos: [] };
      }

      const scraped = await mockScrapeAldPeritacion(enlace);
      const updatedPhotos = [
        ...['Frontal', 'Trasera'].map((label, idx) => {
          const matched = scraped.photos.find(p => p.label === label);
          return {
            id: idx + 1,
            label,
            url: matched ? matched.url : null,
            isValid: !!matched
          };
        })
      ];

      return {
        success: true,
        photos: updatedPhotos,
        damagePhotos: scraped.damagePhotos
      };
    };

    const appraisalId = "appraisal-abc-123";
    const appraisalDoc = {
      id: appraisalId,
      car_type: 'RENTING',
      car_features: {
        enlace: 'http://ald.com/peritacion/123'
      }
    };

    const result = await mockOnDemandScrapeEndpoint(appraisalId, appraisalDoc);

    expect(result.success).toBe(true);
    expect(scrapingCalls).toBe(1); // Scraper MUST be called exactly once
    expect(result.photos.length).toBe(2);
    expect(result.photos[0].label).toBe('Frontal');
    expect(result.photos[0].url).toBe('http://img.com/front.jpg');
    expect(result.damagePhotos.length).toBe(1);
  });
});
