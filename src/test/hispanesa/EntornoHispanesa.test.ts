import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import { motivoEntornoProhibido, comprobarEntornoHispanesa } from '../../config/entornoHispanesa';
import { esCorreoPropietario } from '../../config/appConfig';

const seguro = { proyecto: 'hispanesa', baseDatos: 'hispanesabd', bucket: 'hispanesa.firebasestorage.app' };

describe('Candado Hispanesa', () => {
  it('permite los recursos de Hispanesa', () => {
    expect(motivoEntornoProhibido(seguro)).toBeNull();
    expect(() => comprobarEntornoHispanesa(seguro)).not.toThrow();
  });

  it('bloquea el proyecto de producción y cualquier otro proyecto', () => {
    expect(motivoEntornoProhibido({ ...seguro, proyecto: 'ai-studio-applet-webapp-cdd3a' })).toMatch(/solo se permite/);
    expect(motivoEntornoProhibido({ ...seguro, proyecto: '' })).toMatch(/vacío/);
    expect(() => comprobarEntornoHispanesa({ ...seguro, proyecto: 'otro' })).toThrow(/CANDADO HISPANESA/);
  });

  it('bloquea las bases de datos de producción', () => {
    expect(motivoEntornoProhibido({ ...seguro, baseDatos: 'baffer-main' })).toMatch(/producción/);
    expect(motivoEntornoProhibido({ ...seguro, baseDatos: 'baffer-test' })).toMatch(/producción/);
  });

  it('bloquea los buckets de producción', () => {
    expect(motivoEntornoProhibido({ ...seguro, bucket: 'ai-applet-storage-cdd3a' })).toMatch(/bucket/);
    expect(motivoEntornoProhibido({ ...seguro, bucket: 'gs://ai-studio-applet-webapp-cdd3a.firebasestorage.app' })).toMatch(/bucket/);
  });

  it('bloquea Vertex apuntando a producción', () => {
    expect(motivoEntornoProhibido({ ...seguro, proyectoVertex: 'ai-studio-applet-webapp-cdd3a' })).toMatch(/VERTEX/);
  });
});

describe('Configuración de Hispanesa en el repositorio', () => {
  const leer = (f: string) => fs.readFileSync(path.resolve(process.cwd(), f), 'utf8');

  it('firebase-applet-config.json, firebase.json y .firebaserc solo apuntan a Hispanesa', () => {
    const cfg = JSON.parse(leer('firebase-applet-config.json'));
    expect(cfg.projectId).toBe('hispanesa');
    expect(cfg.firestoreDatabaseId).toBe('hispanesabd');
    expect(cfg.storageBucket).toBe('hispanesa.firebasestorage.app');
    for (const f of ['firebase-applet-config.json', 'firebase.json', '.firebaserc']) {
      expect(leer(f)).not.toMatch(/cdd3a|837947889924|baffer-|tasaci-n-inteligente/);
    }
  });

  it('las reglas no dan permisos fijos a ningún correo', () => {
    const rules = leer('firestore.rules');
    expect(rules).not.toMatch(/token\.get\('email'/);
    expect(rules).not.toMatch(/bernisotoraya|admin@bafer\.local'/);
  });

  it('sin propietario configurado nadie es propietario por correo', () => {
    expect(esCorreoPropietario('alguien@example.com')).toBe(false);
    expect(esCorreoPropietario('')).toBe(false);
    expect(esCorreoPropietario(null)).toBe(false);
  });
});
