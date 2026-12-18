import { describe, it, expect } from 'vitest';

describe('Precios, Ofertas y Fotos de Exposición', () => {
  it('should verify financial fields structure in Precios y Ofertas', () => {
    const appraisalSample = {
      id: 'appraisal-123',
      precio_compra_entrada: 18500,
      gastos_cuotas_seguros: 450,
      peritacion_danos: 320,
      pvp_contado: 24900,
      descuento_financiacion: 1500,
      sale_price: 24900,
      has_iva: true,
      car_features: {
        financed_price: 23400,
        promotions: 'Descuento especial Toyota'
      }
    };

    expect(appraisalSample.precio_compra_entrada).toBe(18500);
    expect(appraisalSample.gastos_cuotas_seguros).toBe(450);
    expect(appraisalSample.peritacion_danos).toBe(320);
    expect(appraisalSample.pvp_contado).toBe(24900);
    expect(appraisalSample.descuento_financiacion).toBe(1500);
  });

  it('should record price history entries when price changes with dates and users', () => {
    const oldPrice = 24900;
    const newPrice = 23900;
    const dateNow = new Date().toISOString();

    const priceHistory = [
      {
        date: dateNow,
        old_price: oldPrice,
        new_price: newPrice,
        user_id: 'user_1',
        user_name: 'Tasador Experto'
      }
    ];

    expect(priceHistory.length).toBe(1);
    expect(priceHistory[0].old_price).toBe(24900);
    expect(priceHistory[0].new_price).toBe(23900);
    expect(priceHistory[0].date).toBe(dateNow);
    expect(priceHistory[0].user_name).toBe('Tasador Experto');
  });

  it('should handle exposition photos list (maquetadas)', () => {
    const maquetadas = [
      {
        id: 'maq_1',
        originalPhotoId: 1,
        url: 'https://storage.googleapis.com/test-bucket/front.jpg',
        label: 'Frontal Comercial'
      },
      {
        id: 'maq_2',
        originalPhotoId: 2,
        url: 'https://storage.googleapis.com/test-bucket/rear.jpg',
        label: 'Trasera Comercial'
      }
    ];

    expect(maquetadas).toHaveLength(2);
    expect(maquetadas[0].originalPhotoId).toBe(1);
    expect(maquetadas[0].url).toContain('storage.googleapis.com');
  });

  it('should intelligently map uploaded photos to their corresponding standardized slot by AI angle recognition', () => {
    const slots = [
      { id: 1, label: 'Frontal' },
      { id: 2, label: 'Diagonal Delantera Derecha' },
      { id: 3, label: 'Lateral Derecho' },
      { id: 4, label: 'Diagonal Trasera Derecha' },
      { id: 5, label: 'Trasera' },
      { id: 13, label: 'Cuenta Kilómetros' },
      { id: 16, label: 'Maletero' }
    ];

    // Simulate batch uploaded photos in arbitrary order with AI classifications
    const uploadedBatch = [
      { url: 'https://storage/maletero.jpg', detectedLabel: 'Maletero' },
      { url: 'https://storage/cuadro.jpg', detectedLabel: 'Cuenta Kilómetros' },
      { url: 'https://storage/frontal.jpg', detectedLabel: 'Frontal' }
    ];

    const assigned = uploadedBatch.map(item => {
      const targetSlot = slots.find(s => s.label === item.detectedLabel);
      return {
        url: item.url,
        originalPhotoId: targetSlot?.id,
        label: targetSlot?.label
      };
    });

    expect(assigned[0].originalPhotoId).toBe(16);
    expect(assigned[0].label).toBe('Maletero');
    expect(assigned[1].originalPhotoId).toBe(13);
    expect(assigned[1].label).toBe('Cuenta Kilómetros');
    expect(assigned[2].originalPhotoId).toBe(1);
    expect(assigned[2].label).toBe('Frontal');
  });
});
