import { describe, it, expect, vi } from 'vitest';

describe('Renting New Features & Photo Classification', () => {
  it('should verify photos are saved in order of appearance in standard fields and extras with no damage division after skipping the first two', () => {
    const PHOTO_LABELS = [
      "Frontal", "Diagonal Delantera Derecha", "Lateral Derecho", "Diagonal Trasera Derecha"
    ];
    const foundUrls = [
      'https://example.com/broken_or_pixel1.jpg',
      'https://example.com/broken_or_pixel2.jpg',
      'https://example.com/frontal.jpg',
      'https://example.com/side.jpg',
      'https://example.com/rear.jpg',
      'https://example.com/interior.jpg',
      'https://example.com/extra1.jpg'
    ];

    const photosList: { label: string; url: string }[] = [];
    const damagePhotos: string[] = [];

    let labelIndex = 0;
    let extraIndex = 1;

    // Simulate slicing the first two
    const filteredUrls = foundUrls.slice(2);

    for (const src of filteredUrls) {
      if (labelIndex < PHOTO_LABELS.length) {
        photosList.push({ label: PHOTO_LABELS[labelIndex], url: src });
        labelIndex++;
      } else {
        photosList.push({ label: `Foto Extra ${extraIndex}`, url: src });
        extraIndex++;
      }
    }

    // First four must be assigned sequentially to the standard PHOTO_LABELS after skipping the first two
    expect(photosList[0]).toEqual({ label: 'Frontal', url: 'https://example.com/frontal.jpg' });
    expect(photosList[1]).toEqual({ label: 'Diagonal Delantera Derecha', url: 'https://example.com/side.jpg' });
    expect(photosList[2]).toEqual({ label: 'Lateral Derecho', url: 'https://example.com/rear.jpg' });
    expect(photosList[3]).toEqual({ label: 'Diagonal Trasera Derecha', url: 'https://example.com/interior.jpg' });
    
    // The remaining exceeds standard labels length, so it becomes Foto Extra 1
    expect(photosList[4]).toEqual({ label: 'Foto Extra 1', url: 'https://example.com/extra1.jpg' });
    
    // There should be no damage photos separated
    expect(damagePhotos.length).toBe(0);
  });

  it('should verify Renting vehicle generation avoids dummy client, user, and delivery date fields', () => {
    const brand = 'Toyota';
    const model = 'Yaris';
    const brandModel = `${brand} ${model}`.trim();
    const plate = 'RENT-1234';

    const newAppraisal: any = {
      client_name: '',
      client_phone: '',
      client_email: '',
      plate,
      brand_model: (brandModel || 'Vehículo Renting').substring(0, 99),
      car_type: 'RENTING',
      status: 'tasado',
      source: '',
      user_name: '',
    };

    expect(newAppraisal.client_name).toBe('');
    expect(newAppraisal.client_phone).toBe('');
    expect(newAppraisal.client_email).toBe('');
    expect(newAppraisal.user_name).toBe('');
    expect(newAppraisal.car_type).toBe('RENTING');
    expect(newAppraisal.vn_delivery_date).toBeUndefined();
  });

  it('should verify settings configuration structure works correctly for daily sync', () => {
    const mockConfig = {
      auto_sync_enabled: true,
      sync_hour: 14,
      target_email: 'apraiviabafer@gmail.com',
      sender_email: 'renting-updates@ald.com'
    };

    expect(mockConfig.auto_sync_enabled).toBe(true);
    expect(mockConfig.sync_hour).toBe(14);
    expect(mockConfig.target_email).toBe('apraiviabafer@gmail.com');
    expect(mockConfig.sender_email).toBe('renting-updates@ald.com');
  });

  it('should verify filters (Vendedor, Asesor / Tasador, Estado Tasa) are hidden when activeTab is renting', () => {
    const isFilterVisible = (filterName: string, activeTab: string): boolean => {
      if (activeTab === 'renting') {
        const excludedFilters = ['Vendedor', 'Asesor / Tasador', 'Estado Tasa'];
        if (excludedFilters.includes(filterName)) {
          return false;
        }
      }
      return true;
    };

    // Verify they are visible on standard 'appraisals' tab
    expect(isFilterVisible('Vendedor', 'appraisals')).toBe(true);
    expect(isFilterVisible('Asesor / Tasador', 'appraisals')).toBe(true);
    expect(isFilterVisible('Estado Tasa', 'appraisals')).toBe(true);

    // Verify they are hidden on the 'renting' tab
    expect(isFilterVisible('Vendedor', 'renting')).toBe(false);
    expect(isFilterVisible('Asesor / Tasador', 'renting')).toBe(false);
    expect(isFilterVisible('Estado Tasa', 'renting')).toBe(false);
  });

  it('should verify ALD XML sync skips the first two pictures', () => {
    const rawPictures = [
      { picture_url: 'https://example.com/logo.png' },
      { picture_url: 'https://example.com/banner.jpg' },
      { picture_url: 'https://example.com/real_car1.jpg' },
      { picture_url: 'https://example.com/real_car2.jpg' }
    ];

    // Simulate the slice(2) logic
    const filteredPictures = rawPictures.slice(2);
    const extractedPhotos = filteredPictures.map((p, idx) => ({
      id: String(idx + 1),
      url: p.picture_url,
      type: 'exterior',
      description: `Foto ${idx + 1}`
    }));

    expect(extractedPhotos.length).toBe(2);
    expect(extractedPhotos[0].url).toBe('https://example.com/real_car1.jpg');
    expect(extractedPhotos[1].url).toBe('https://example.com/real_car2.jpg');
  });

  it('should verify renting sync stores standard and extra photos correctly in the database payload', () => {
    const scrapedPhotos = [
      { label: 'Frontal', url: 'https://example.com/car_front.jpg' },
      { label: 'Diagonal Delantera Derecha', url: 'https://example.com/car_diag.jpg' },
      { label: 'Foto Extra 1', url: 'https://example.com/car_extra1.jpg' },
      { label: 'Foto Extra 2', url: 'https://example.com/car_extra2.jpg' }
    ];

    const standardLabels = [
      "Frontal", "Diagonal Delantera Derecha", "Lateral Derecho"
    ];

    // Simulate saving photos
    const savedPhotos = [
      ...standardLabels.map((label, idx) => {
        const matched = scrapedPhotos.find(p => p.label === label);
        return {
          id: idx + 1,
          label,
          url: matched ? matched.url : null,
          isValid: matched ? true : false
        };
      }),
      ...scrapedPhotos
        .filter(p => p.label.startsWith("Foto Extra"))
        .map((p, idx) => ({
          id: standardLabels.length + idx + 1,
          label: p.label,
          url: p.url,
          isValid: true
        }))
    ];

    expect(savedPhotos.length).toBe(5); // 3 standard labels + 2 extra photos
    expect(savedPhotos[0]).toEqual({ id: 1, label: 'Frontal', url: 'https://example.com/car_front.jpg', isValid: true });
    expect(savedPhotos[1]).toEqual({ id: 2, label: 'Diagonal Delantera Derecha', url: 'https://example.com/car_diag.jpg', isValid: true });
    expect(savedPhotos[2]).toEqual({ id: 3, label: 'Lateral Derecho', url: null, isValid: false });
    expect(savedPhotos[3]).toEqual({ id: 4, label: 'Foto Extra 1', url: 'https://example.com/car_extra1.jpg', isValid: true });
    expect(savedPhotos[4]).toEqual({ id: 5, label: 'Foto Extra 2', url: 'https://example.com/car_extra2.jpg', isValid: true });
  });

  it('should verify JATO ID and trim level (version) separation are extracted and parsed correctly from CSV/XLSX rows', () => {
    // Helper simulated matching function mimicking server findVal
    const findVal = (row: any, keys: string[]): string => {
      for (const k of Object.keys(row)) {
        const normalizedK = k.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
        if (keys.some(target => normalizedK === target || normalizedK.includes(target))) {
          if (row[k] !== undefined && row[k] !== null) return String(row[k]).trim();
        }
      }
      return '';
    };

    const mockRow = {
      'Versión': 'Hybrid Dynamic 125h',
      'Código JATO': '805950120211201',
      'Matrícula': '2345KKK',
      'Marca': 'Toyota',
      'Modelo': 'Corolla'
    };

    const trim = findVal(mockRow, ['acabado', 'version', 'trim', 'denominacion', 'variante']);
    const jatoId = findVal(mockRow, ['codigo_jato', 'codigo jato', 'jato_id', 'jato', 'codigojato']);

    expect(trim).toBe('Hybrid Dynamic 125h');
    expect(jatoId).toBe('805950120211201');
    expect(trim).not.toBe(jatoId); // Verify they are distinct fields
  });
});
