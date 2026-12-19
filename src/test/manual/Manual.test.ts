// Comprueba que el manual de usuario y la Ayuda integrada siguen siendo coherentes:
// ids únicos, botones «?» que apuntan a apartados existentes, imágenes y enlaces internos válidos.
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  cargarManual, filtrarPorRol, buscar, rolesPermiten, novedadesDesde, ultimaFechaHistorial, rolesDeUsuario,
} from '../../manual/manual';
import { AYUDA_PANTALLAS } from '../../manual/pantallas';

const DIR = path.resolve(__dirname, '../../manual/contenido');
const PUBLICO = path.resolve(__dirname, '../../../public');
const ficheros: Record<string, string> = {};
for (const f of fs.readdirSync(DIR)) if (/^\d+-.+\.md$/.test(f)) ficheros[`contenido/${f}`] = fs.readFileSync(path.join(DIR, f), 'utf8');
const manual = cargarManual(ficheros);
const todo = Object.values(ficheros).join('\n');

const ids = () => manual.flatMap((c) => [c.id, ...c.secciones.map((s) => s.id)]);

describe('Manual de usuario', () => {
  it('carga todos los capítulos en orden', () => {
    expect(manual.length).toBe(Object.keys(ficheros).length);
    expect(manual[0].id).toBe('portada');
    const ordenes = manual.map((c) => c.orden);
    expect([...ordenes].sort((a, b) => a - b)).toEqual(ordenes);
  });

  it('no repite ids de capítulos ni de apartados', () => {
    const lista = ids();
    const repetidos = lista.filter((id, i) => lista.indexOf(id) !== i);
    expect(repetidos).toEqual([]);
  });

  it('cada botón «?» apunta a un apartado que existe', () => {
    const existentes = new Set(ids());
    const rotos = Object.entries(AYUDA_PANTALLAS).filter(([, id]) => !existentes.has(id));
    expect(rotos).toEqual([]);
  });

  it('los enlaces internos (#id) apuntan a apartados que existen', () => {
    const existentes = new Set(ids());
    const enlaces = [...todo.matchAll(/\]\(#([a-z0-9-]+)\)/g)].map((m) => m[1]);
    expect(enlaces.length).toBeGreaterThan(0);
    expect(enlaces.filter((id) => !existentes.has(id))).toEqual([]);
  });

  it('cada imagen citada existe en public/', () => {
    const imagenes = [...todo.matchAll(/!\[[^\]]*\]\((\/[^)\s]+)\)/g)].map((m) => m[1]);
    expect(imagenes.length).toBeGreaterThan(0);
    expect(imagenes.filter((src) => !fs.existsSync(path.join(PUBLICO, src)))).toEqual([]);
  });

  it('solo quedan los datos [PENDIENTE] conocidos', () => {
    // Si añades o resuelves uno, actualiza esta lista (y docs/manual/COMO-ACTUALIZAR.md)
    const pendientes = [...todo.matchAll(/\[PENDIENTE:\s*([^\]]+)\]/g)].map((m) => m[1].trim());
    expect(pendientes).toEqual([]);
  });

  it('cada imagen tiene texto alternativo', () => {
    expect([...todo.matchAll(/!\[\s*\]\(/g)].length).toBe(0);
  });

  it('cada botón «?» de la aplicación usa una pantalla del mapa', () => {
    const raiz = path.resolve(__dirname, '../..');
    const usadas = new Set<string>();
    const recorrer = (d: string) => {
      for (const f of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, f.name);
        if (f.isDirectory() && f.name !== 'test') recorrer(p);
        else if (/\.tsx$/.test(f.name)) {
          const s = fs.readFileSync(p, 'utf8');
          for (const m of s.matchAll(/(?:BotonAyuda pantalla|ayuda)="([a-z-]+)"/g)) usadas.add(m[1]);
        }
      }
    };
    recorrer(raiz);
    expect(usadas.size).toBeGreaterThan(3);
    expect([...usadas].filter((p) => !(p in AYUDA_PANTALLAS))).toEqual([]);
  });
});

describe('Filtro por rol', () => {
  it('«todos» y el Súper-Admin lo ven todo', () => {
    expect(rolesPermiten(['todos'], ['comercial'])).toBe(true);
    expect(rolesPermiten(['financiero'], ['admin'])).toBe(true);
    expect(rolesPermiten(['financiero'], ['comercial'])).toBe(false);
  });

  it('un comercial no ve Configuración, pero sí con «Ver todo el manual»', () => {
    const conf = manual.find((c) => c.id === 'configuracion');
    expect(conf).toBeTruthy();
    expect(filtrarPorRol(manual, ['comercial']).some((c) => c.id === 'configuracion')).toBe(false);
    expect(filtrarPorRol(manual, null).some((c) => c.id === 'configuracion')).toBe(true);
  });

  it('la casilla de responsable logístico añade su rol', () => {
    expect(rolesDeUsuario({ role: 'empleado', responsable_logistico: true })).toEqual(['empleado', 'responsable-logistico']);
    expect(rolesDeUsuario(null)).toEqual([]);
  });

  it('los roles personalizados heredan el manual de su base_role y nunca elevan a admin', () => {
    const rolesCustom = rolesDeUsuario({ role: 'jefe_ventas_vo', base_role: 'tasador' });
    expect(rolesCustom).toEqual(['jefe_ventas_vo', 'tasador']);
    expect(filtrarPorRol(manual, rolesCustom).some((c) => c.id === 'tasaciones')).toBe(true);
    expect(filtrarPorRol(manual, rolesCustom).some((c) => c.id === 'informes')).toBe(true);
    expect(filtrarPorRol(manual, rolesCustom).some((c) => c.id === 'configuracion')).toBe(false);

    // Un rol personalizado con base_role='admin' no debe elevar nunca a Súper-Admin
    const rolesTrampa = rolesDeUsuario({ role: 'custom_trampa', base_role: 'admin' });
    expect(rolesTrampa).toEqual(['custom_trampa']);
    expect(filtrarPorRol(manual, rolesTrampa).some((c) => c.id === 'configuracion')).toBe(false);
  });
});

describe('Búsqueda y novedades', () => {
  it('encuentra apartados sin importar tildes ni mayúsculas', () => {
    const r = buscar(manual, 'LOGISTICA orden');
    expect(r.length).toBeGreaterThan(0);
    expect(r[0].capitulo.id).toBe('logistica');
  });

  it('las novedades son las versiones posteriores a la última visita', () => {
    const ultima = ultimaFechaHistorial(ficheros['contenido/20-historial.md']);
    expect(ultima).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(novedadesDesde(manual, null).length).toBeGreaterThan(0);
    expect(novedadesDesde(manual, ultima)).toEqual([]);
  });
});
