// Utilidades compartidas por el script de capturas del manual.
import { chromium, Browser, Page } from 'playwright-core';
import * as fs from 'fs';
import * as path from 'path';

export const BASE = process.env.MANUAL_URL || 'http://localhost:3000';
const CRED = path.join(process.cwd(), 'scripts', 'manual', '.demo-credenciales.json');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

export const ESCRITORIO = { width: 1440, height: 900 };
export const MOVIL = { width: 390, height: 844 };

export function credenciales() {
  if (!fs.existsSync(CRED)) throw new Error('Falta scripts/manual/.demo-credenciales.json: ejecuta antes seed-demo.ts --ejecutar');
  return JSON.parse(fs.readFileSync(CRED, 'utf8')) as { usuarios: Record<string, string>; contrasenas: Record<string, string> };
}

export async function abrirNavegador(): Promise<Browser> {
  return chromium.launch({ executablePath: CHROME, headless: true });
}

export async function entrar(browser: Browser, clave: string, viewport = ESCRITORIO): Promise<Page> {
  const c = credenciales();
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'es-ES', timezoneId: 'Europe/Madrid', isMobile: viewport.width < 768, hasTouch: viewport.width < 768 });
  // tsx añade __name a las funciones con nombre; lo definimos en la página para poder usar page.evaluate
  await ctx.addInitScript('window.__name = (f) => f;');
  const page = await ctx.newPage();
  await page.goto(BASE);
  await page.locator('input[type="email"]').fill(c.usuarios[clave]);
  await page.locator('input[type="password"]').fill(c.contrasenas[clave]);
  await page.locator('button[type="submit"]').click();
  await page.waitForSelector('input[type="password"]', { state: 'detached', timeout: 30000 });
  await page.waitForTimeout(2500);
  return page;
}

// ---------- ocultar todo lo que no sea de demostración ----------
//
// Criterio «lista blanca»: en cualquier lista de la pantalla (tarjetas, filas, opciones…) solo se
// deja a la vista lo que lleva una marca de los datos de demostración. Lo demás se oculta entero.
// Los totales grandes (que cuentan datos reales de baffer-test) se difuminan.

export const MARCAS_DEMO = [
  'DMN', 'DEM0', 'demo-manual', 'example.com', 'DEMO-0', 'DEMO-C-', 'PÓLIZA DEMO', 'Transportes Demo', 'Grúas Demo',
  'Ana Admin', 'Roberto Responsable', 'Tomás Tasador', 'Laura Comercial', 'Alicia Administración',
  'Fernando Financiero', 'Mario Taller', 'Pedro Logística', 'Carlos Cliente',
  'Ejemplo Gómez', 'Ejemplo Ruiz', 'Prueba López', 'Ficticia Martín', 'Demo Sanz',
];

// Datos de prueba de baffer-test que no son de demostración ni llevan matrícula o correo
export const TEXTOS_NO_DEMO = ['Ejemplo1', 'Ejemplo2'];

export async function ocultarDatosReales(page: Page, opciones: { sinDifuminar?: boolean } = {}) {
  await page.evaluate(({ marcas, sinDifuminar, ocultarTextos }) => {
    const esDemo = (t: string) => marcas.some(m => t.includes(m));
    const reMatricula = /\b\d{4}\s?[A-Z0-9]{2}[A-Z]\b|\b[A-Z]{1,2}[- ]?\d{4}[- ]?[A-Z]{1,2}\b/;
    const visible = (e: Element) => (e as HTMLElement).offsetParent !== null || getComputedStyle(e).position === 'fixed';
    const pareceDato = (t: string) => reMatricula.test(t) || /@/.test(t);
    // La Ayuda tapa toda la pantalla y solo muestra el texto del manual: no hay nada que ocultar
    if (document.querySelector('[data-testid=panel-ayuda]')) return;

    // 1) En cada grupo de hermanos (tarjetas, filas, elementos de lista) se oculta el que tenga una
    //    matrícula o un correo y no sea de demostración. Las celdas sueltas de una fila no se tocan.
    document.querySelectorAll('body *').forEach(padre => {
      if (padre.children.length < 2 || !visible(padre)) return;
      const porTipo = new Map<string, Element[]>();
      Array.from(padre.children).forEach(h => porTipo.set(h.tagName, [...(porTipo.get(h.tagName) || []), h]));
      porTipo.forEach(hijos => {
        if (hijos.length < 2 || ['TD', 'TH'].includes(hijos[0].tagName)) return;
        for (const h of hijos) {
          const t = (h as HTMLElement).innerText || h.textContent || '';
          if (!esDemo(t) && pareceDato(t)) (h as HTMLElement).style.display = 'none';
        }
      });
    });
    // Filas de tablas: una fila completa que no es de demostración se oculta aunque no lleve matrícula,
    // y también la fila de detalle que la sigue (las de detalle tienen menos celdas que la cabecera).
    document.querySelectorAll('table').forEach(tabla => {
      const columnas = tabla.querySelector('thead tr')?.children.length || 0;
      let anteriorOculta = false;
      tabla.querySelectorAll('tbody tr').forEach((fila: any) => {
        const t = fila.innerText || '';
        if (esDemo(t)) { anteriorOculta = false; return; }
        const completa = columnas > 0 && fila.children.length >= columnas;
        if (completa || pareceDato(t) || anteriorOculta || fila.style.display === 'none') { fila.style.display = 'none'; anteriorOculta = true; }
      });
    });
    // Opciones de desplegables con datos reales
    document.querySelectorAll('option').forEach(o => {
      const t = o.textContent || '';
      if ((reMatricula.test(t) || /@/.test(t)) && !esDemo(t)) o.remove();
    });
    // 2) Avisos flotantes que no son de demostración
    document.querySelectorAll('body *').forEach((e: any) => {
      if (getComputedStyle(e).position !== 'fixed') return;
      const t = e.innerText || '';
      if ((reMatricula.test(t) || /@/.test(t)) && !esDemo(t)) e.style.display = 'none';
    });
    // Avisos flotantes que se han quedado vacíos al ocultar su contenido
    document.querySelectorAll('body *').forEach((e: any) => {
      if (getComputedStyle(e).position !== 'fixed' || e.style.display === 'none') return;
      const tieneOculto = Array.from(e.querySelectorAll('*')).some((h: any) => h.style && h.style.display === 'none');
      if (tieneOculto && !/[A-Za-zÁÉÍÓÚáéíóúñ]{2}/.test(e.innerText || '')) e.style.display = 'none';
    });
    // Filas sueltas con textos indicados (datos de prueba que no son de demostración)
    for (const texto of ocultarTextos) {
      document.querySelectorAll('li, tr, div').forEach((e: any) => {
        if (e.children.length && (e.innerText || '').trim().startsWith(texto) && (e.innerText || '').length < 120) e.style.display = 'none';
      });
    }
    // 3) Totales grandes: se difuminan
    if (!sinDifuminar) {
      document.querySelectorAll('body *').forEach((e: any) => {
        if (e.children.length) return;
        const t = (e.innerText || '').trim();
        if (/^[\d.,]+\s?€?$/.test(t) && parseFloat(getComputedStyle(e).fontSize) >= 20) e.style.filter = 'blur(8px)';
      });
    }
  }, { marcas: MARCAS_DEMO, sinDifuminar: !!opciones.sinDifuminar, ocultarTextos: TEXTOS_NO_DEMO });
}

/** Revisa el texto visible y los campos: devuelve lo que parezca un dato real o sensible. */
export async function datosRealesVisibles(page: Page): Promise<string[]> {
  const texto = await page.evaluate(() => {
    const partes: string[] = [document.body.innerText];
    document.querySelectorAll('input, textarea, select').forEach((i: any) => {
      if ((i as HTMLElement).offsetParent !== null) partes.push(String(i.value || ''));
    });
    return partes.join('\n');
  });
  const malos: string[] = [];
  const esDemo = (t: string) => MARCAS_DEMO.some(m => t.includes(m));
  for (const m of texto.match(/\b\d{4}\s?[A-Z0-9]{2}[A-Z]\b|\b[A-Z]{1,2}[- ]?\d{4}[- ]?[A-Z]{1,2}\b/g) || []) if (!esDemo(m)) malos.push(`matrícula ${m}`);
  for (const m of texto.match(/\b[A-HJ-NPR-Z0-9]{17}\b/g) || []) if (/\d/.test(m) && /[A-Z]/.test(m) && !esDemo(m)) malos.push(`bastidor ${m}`);
  for (const m of texto.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) || []) if (!esDemo(m)) malos.push(`correo ${m}`);
  if (/(AIza[\w-]{30,}|eyJ[\w-]{20,}\.|sk-[\w]{20,}|ya29\.)/.test(texto)) malos.push('posible clave o token');
  return [...new Set(malos)];
}
