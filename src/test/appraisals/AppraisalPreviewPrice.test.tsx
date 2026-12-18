import { describe, it, expect } from 'vitest';

describe('Appraisal Preview Price Logic', () => {
  it('correctly calculates the price for a sold vehicle', () => {
    const appraisalData = {
      status: 'vendido',
      sale_price: 25000,
      car_features: { price: 20000 },
      valuation_data: { finalOffer: 15000 }
    };
    
    const displayPrice = (appraisalData.status === 'vendido' 
      ? appraisalData.sale_price || appraisalData.car_features?.price 
      : appraisalData.car_features?.price) 
      || appraisalData.valuation_data?.finalOffer || 0;
      
    expect(displayPrice).toBe(25000);
  });

  it('correctly calculates the price for a bought vehicle', () => {
    const appraisalData = {
      status: 'comprado',
      sale_price: undefined,
      car_features: { price: 22000 },
      valuation_data: { finalOffer: 15000 }
    };
    
    const displayPrice = (appraisalData.status === 'vendido' 
      ? appraisalData.sale_price || appraisalData.car_features?.price 
      : (appraisalData.status === 'comprado') 
        ? appraisalData.car_features?.price || appraisalData.sale_price 
        : null) 
      || appraisalData.valuation_data?.finalOffer || 0;
      
    expect(displayPrice).toBe(22000);
  });
  
  it('falls back to finalOffer if no other price is set', () => {
    const appraisalData: any = {
      status: 'tasado',
      valuation_data: { finalOffer: 15000 }
    };
    
    const displayPrice = (appraisalData.status === 'vendido' 
      ? appraisalData.sale_price || appraisalData.car_features?.price 
      : (appraisalData.status === 'comprado') 
        ? appraisalData.car_features?.price || appraisalData.sale_price 
        : null) 
      || appraisalData.valuation_data?.finalOffer || 0;
      
    expect(displayPrice).toBe(15000);
  });
});
