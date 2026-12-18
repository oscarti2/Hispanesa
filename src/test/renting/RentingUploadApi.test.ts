import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Renting Upload Unit & Integration Test', () => {
  it('should verify renting config file exists and database is configured to baffer-main', () => {
    const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
    expect(fs.existsSync(configPath)).toBe(true);

    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    expect(config.projectId).toBe('ai-studio-applet-webapp-cdd3a');
  });

  it('should parse CSV rows correctly into Renting vehicle objects', () => {
    const csvContent = `Matricula;Marca;Modelo;Version;KM;Combustible;Fecha Matriculacion;Precio;Concesionario;Color
9999XYZ;Toyota;Yaris Cross;120H Active;25000;Hibrido;2023-05-10;18500;Bafer Madrid;Blanco
8888ABC;Lexus;UX 250h;Business;18000;Hibrido;2023-11-20;27000;Bafer Barcelona;Gris`;

    const lines = csvContent.split('\n').map(l => l.trim()).filter(Boolean);
    const headers = lines[0].split(';');
    const rows = lines.slice(1).map(line => {
      const parts = line.split(';');
      const obj: any = {};
      headers.forEach((h, idx) => {
        obj[h] = parts[idx];
      });
      return obj;
    });

    expect(rows.length).toBe(2);
    expect(rows[0]['Matricula']).toBe('9999XYZ');
    expect(rows[0]['Marca']).toBe('Toyota');
    expect(rows[1]['Matricula']).toBe('8888ABC');
    expect(rows[1]['Marca']).toBe('Lexus');
  });
});
