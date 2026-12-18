import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

function parseAldExtraDetails(observations: string) {
  if (!observations) return {};
  const extracted: Record<string, string> = {};
  const matches = observations.match(/Datos adicionales extraídos:\s*(.*)/i);
  if (!matches || !matches[1]) return extracted;

  for (const part of matches[1].split('|').map((p) => p.trim())) {
    const colonIdx = part.indexOf(':');
    if (colonIdx !== -1) {
      extracted[part.substring(0, colonIdx).trim().toLowerCase()] = part.substring(colonIdx + 1).trim();
    }
  }
  return extracted;
}

function isStockVehicle(carType?: string, supplier?: string, username?: string) {
  return Boolean(
    carType === 'ALD' ||
    supplier === 'ALD Automotive' ||
    supplier === 'Ayvens' ||
    username === 'Sistema ALD'
  );
}

describe('Stock Vehicle Logic & Deployment Dependencies', () => {
  it('correctly parses ALD observations into individual CRM fields', () => {
    const obs = 'Vehículo procedencia ALD. Datos adicionales extraídos: Color: Otros | Puertas: 5 | Transmisión: Manual | Potencia: 115 CV | Carrocería: Berlina | Concesionario: Ayvens | Ciudad: Leganés | Región: Madrid | Matriculación: 10/2021';
    const parsed = parseAldExtraDetails(obs);

    expect(parsed['color']).toBe('Otros');
    expect(parsed['puertas']).toBe('5');
    expect(parsed['transmisión']).toBe('Manual');
    expect(parsed['potencia']).toBe('115 CV');
    expect(parsed['carrocería']).toBe('Berlina');
    expect(parsed['concesionario']).toBe('Ayvens');
    expect(parsed['ciudad']).toBe('Leganés');
    expect(parsed['región']).toBe('Madrid');
    expect(parsed['matriculación']).toBe('10/2021');
  });

  it('correctly identifies ALD stock vehicles vs standard tasaciones', () => {
    expect(isStockVehicle('ALD')).toBe(true);
    expect(isStockVehicle(undefined, 'Ayvens')).toBe(true);
    expect(isStockVehicle('DEMO')).toBe(false);
    expect(isStockVehicle('COMPRA_EXTERNA')).toBe(false);
    expect(isStockVehicle('TASACION')).toBe(false);
    expect(isStockVehicle(undefined)).toBe(false);
  });

  it('verifies that esbuild is in production dependencies to prevent build-time failures during deployment', () => {
    const packageJsonPath = path.resolve(__dirname, '../../../package.json');
    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));

    expect(packageJson.dependencies).toHaveProperty('esbuild');
    expect(packageJson.devDependencies).not.toHaveProperty('esbuild');
  });
});
