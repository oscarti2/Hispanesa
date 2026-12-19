/**
 * Capturas de pantalla del manual de usuario.
 *
 *   npx tsx scripts/manual/capturas.ts               → todas
 *   npx tsx scripts/manual/capturas.ts 08-logistica  → solo las que empiezan así
 *
 * Requisitos: la aplicación en marcha en http://localhost:3000 (o MANUAL_URL) conectada a `baffer-test`
 * y los datos de demostración creados con `scripts/manual/seed-demo.ts --ejecutar`.
 *
 * Cada captura: entra con el usuario de prueba del rol que toca, oculta todo lo que no es de demostración
 * (ver lib-capturas.ts), comprueba que no queda a la vista ninguna matrícula, bastidor, correo o clave reales
 * y, si queda algo, NO guarda la imagen. Se guardan en public/manual/img/<id>.webp.
 */
import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';
import type { Browser, Page, Locator } from 'playwright-core';
import { abrirNavegador, entrar, ocultarDatosReales, datosRealesVisibles, ESCRITORIO, MOVIL, BASE } from './lib-capturas';

const DESTINO = path.join(process.cwd(), 'public', 'manual', 'img');
const filtro = process.argv[2] || '';

type Usuario = 'admin' | 'responsable' | 'tasador' | 'comercial' | 'administracion' | 'financiero' | 'taller' | 'logistica' | 'cliente';

interface Ayuda {
  p: Page;
  pestana(nombre: string): Promise<void>;
  vista(nombre: string): Promise<void>;
  boton(nombre: string | RegExp): Promise<void>;
  texto(t: string | RegExp): Promise<void>;
  buscarMatricula(m: string, placeholder?: RegExp): Promise<void>;
  abrir(matricula: string): Promise<void>;
  verSeccion(t: string | RegExp): Promise<void>;
  resaltar(l: Locator | string | RegExp): Promise<void>;
  esperar(ms?: number): Promise<void>;
}

interface Captura {
  id: string;            // nombre del fichero (sin .webp)
  usuario: Usuario;
  movil?: boolean;
  sinSesion?: boolean;   // pantalla de acceso
  pasos?: (h: Ayuda) => Promise<void>;
}

// ---------- utilidades de navegación ----------

function ayuda(p: Page): Ayuda {
  const esperar = (ms = 1500) => p.waitForTimeout(ms);
  const h: Ayuda = {
    p, esperar,
    async pestana(nombre) {
      // En móvil las pestañas están en el menú (icono de tres rayas)
      const destino = () => p.getByRole('button', { name: nombre, exact: true }).filter({ visible: true }).first();
      if (!(await destino().isVisible().catch(() => false))) {
        // Móvil: el botón visible de la cabecera con el nombre del módulo actual abre el menú
        await p.locator('header button').filter({ visible: true }).filter({ hasText: /\w/ }).first().click();
        await esperar(800);
      }
      await destino().click();
      await esperar(3000);
    },
    async vista(nombre) { await p.getByRole('tab', { name: nombre }).first().click(); await esperar(2000); },
    async boton(nombre) { await p.getByRole('button', { name: nombre }).first().click(); await esperar(); },
    async texto(t) { await p.getByText(t, { exact: typeof t === 'string' }).first().click(); await esperar(); },
    async buscarMatricula(m, placeholder = /Buscar por matr/i) { await p.getByPlaceholder(placeholder).first().fill(m); await esperar(3000); },
    async abrir(m) { await p.getByText(m).first().click(); await esperar(2500); },
    async verSeccion(t) { await p.getByText(t).first().scrollIntoViewIfNeeded(); await esperar(800); },
    async resaltar(l) {
      const loc = typeof l === 'string' || l instanceof RegExp ? p.getByText(l).first() : l;
      await loc.scrollIntoViewIfNeeded().catch(() => {});
      await loc.evaluate((e: HTMLElement) => {
        e.style.outline = '4px solid #e11d48';
        e.style.outlineOffset = '4px';
        e.style.borderRadius = e.style.borderRadius || '8px';
        e.style.boxShadow = '0 0 0 9999px rgba(15,23,42,0.18)';
        if (getComputedStyle(e).position === 'static') e.style.position = 'relative';
        e.style.zIndex = '60';
      });
    },
  };
  return h;
}

// ---------- lista de capturas ----------

const CAPTURAS: Captura[] = [
  // 02 · Primeros pasos
  { id: '02-primeros-pasos-01-acceso', usuario: 'comercial', sinSesion: true },
  { id: '02-primeros-pasos-02-acceso-movil', usuario: 'comercial', sinSesion: true, movil: true },
  { id: '02-primeros-pasos-03-olvide-contrasena', usuario: 'comercial', sinSesion: true, pasos: async h => { await h.resaltar('¿Has olvidado tu contraseña?'); } },
  { id: '02-primeros-pasos-04-cabecera', usuario: 'comercial', pasos: async h => { await h.resaltar(h.p.locator('header').first()); } },
  { id: '02-primeros-pasos-05-menu-usuario', usuario: 'comercial', pasos: async h => { await h.texto('Laura Comercial'); } },
  { id: '02-primeros-pasos-06-inicio-movil', usuario: 'comercial', movil: true },
  { id: '02-primeros-pasos-07-menu-movil', usuario: 'comercial', movil: true, pasos: async h => { await h.p.locator('header button').filter({ visible: true }).filter({ hasText: /\w/ }).first().click(); await h.esperar(); } },
  { id: '02-primeros-pasos-08-notificaciones', usuario: 'admin', pasos: async h => { await h.p.locator('header button').filter({ visible: true }).filter({ has: h.p.locator('span') }).filter({ hasText: /^\d+$/ }).first().click(); await h.esperar(2000); } },
  { id: '02-primeros-pasos-09-ayuda', usuario: 'comercial', pasos: async h => { await h.p.getByTestId('boton-ayuda').click(); await h.esperar(2000); await h.p.locator('nav[aria-label="Índice de la ayuda"]').getByRole('button', { name: 'Tasaciones', exact: true }).click(); await h.esperar(1500); } },
  { id: '02-primeros-pasos-10-ayuda-pantalla', usuario: 'logistica', pasos: async h => { await h.pestana('Logística'); await h.resaltar(h.p.locator('[data-ayuda=logistica]')); } },
  { id: '02-primeros-pasos-11-ayuda-movil', usuario: 'comercial', movil: true, pasos: async h => { await h.p.getByTestId('boton-ayuda').click(); await h.esperar(2000); await h.p.getByLabel('Buscar en la ayuda').fill('reservar'); await h.esperar(1000); } },

  // 05 · Tasaciones
  { id: '05-tasaciones-01-listado', usuario: 'comercial' },
  { id: '05-tasaciones-02-boton-nueva', usuario: 'comercial', pasos: async h => { await h.resaltar(h.p.getByRole('button', { name: 'Nueva Tasación' })); } },
  { id: '05-tasaciones-03-nueva-tipo-y-fotos', usuario: 'comercial', pasos: async h => { await h.p.getByRole('button', { name: 'Nueva Tasación' }).click(); await h.esperar(2000); } },
  { id: '05-tasaciones-04-nueva-movil', usuario: 'comercial', movil: true, pasos: async h => { await h.p.getByRole('button', { name: 'Nueva Tasación' }).click(); await h.esperar(2000); } },
  { id: '05-tasaciones-05-subida-inteligente', usuario: 'comercial', pasos: async h => { await h.p.getByRole('button', { name: 'Nueva Tasación' }).click(); await h.esperar(2000); await h.resaltar(h.p.getByRole('button', { name: /SUBIDA INTELIGENTE/ })); } },
  { id: '05-tasaciones-06-datos-vehiculo', usuario: 'comercial', pasos: async h => { await h.p.getByRole('button', { name: 'Nueva Tasación' }).click(); await h.esperar(2000); await h.verSeccion('MATRÍCULA'); } },
  { id: '05-tasaciones-07-error-obligatorios', usuario: 'comercial', pasos: async h => { await h.p.getByRole('button', { name: 'Nueva Tasación' }).click(); await h.esperar(2000); await h.boton('Siguiente'); await h.esperar(1500); } },
  { id: '05-tasaciones-08-ficha', usuario: 'responsable', pasos: async h => { await h.abrir('0022DMN'); } },
  { id: '05-tasaciones-09-fotos', usuario: 'responsable', pasos: async h => { await h.abrir('0022DMN'); await h.verSeccion('FOTOS TASACIÓN'); } },
  { id: '05-tasaciones-10-valoracion', usuario: 'responsable', pasos: async h => { await h.abrir('0022DMN'); await h.verSeccion('OFERTA FINAL (€)'); await h.resaltar(h.p.getByRole('button', { name: /Recomendar Precio con IA/ })); } },
  { id: '05-tasaciones-16-ofertas', usuario: 'responsable', pasos: async h => { await h.abrir('0022DMN'); const ini = h.p.locator('#valuation-initial-offer'); await ini.scrollIntoViewIfNeeded(); await ini.fill('14000'); await h.p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()); await h.p.evaluate(() => document.querySelector('#valuation-initial-offer')?.scrollIntoView({ block: 'center' })); await h.resaltar(ini.locator('xpath=ancestor::div[contains(@class,"md:grid-cols-3")][1]')); } },
  { id: '05-tasaciones-11-historico', usuario: 'responsable', pasos: async h => { await h.abrir('0022DMN'); await h.boton(/HISTÓRICO/i); } },
  { id: '05-tasaciones-12-filtros', usuario: 'responsable', pasos: async h => { await h.resaltar(h.p.getByText('ESTADO TASA').first().locator('xpath=ancestor::div[contains(@class,"rounded")][1]')); } },
  { id: '05-tasaciones-13-invitar-cliente', usuario: 'comercial', pasos: async h => { await h.boton('Invitar Usuarios'); } },
  { id: '05-tasaciones-14-cliente-invitado', usuario: 'cliente' },
  { id: '05-tasaciones-15-comprado', usuario: 'comercial', pasos: async h => { await h.abrir('0001DMN'); } },

  // 06 · Compras
  { id: '06-compras-01-listado', usuario: 'responsable', pasos: async h => { await h.pestana('Compras'); } },
  { id: '06-compras-02-buscar', usuario: 'responsable', pasos: async h => { await h.pestana('Compras'); await h.buscarMatricula('0004DMN'); await h.resaltar(h.p.getByPlaceholder(/Buscar por matr/i)); } },
  { id: '06-compras-03-ficha', usuario: 'responsable', pasos: async h => { await h.pestana('Compras'); await h.buscarMatricula('0001DMN'); await h.abrir('0001DMN'); } },
  { id: '06-compras-04-datos-compra', usuario: 'responsable', pasos: async h => { await h.pestana('Compras'); await h.buscarMatricula('0001DMN'); await h.abrir('0001DMN'); await h.verSeccion(/DATOS DE COMPRA/i); } },

  // 07 · Stock
  { id: '07-stock-01-listado', usuario: 'admin', pasos: async h => { await h.pestana('Stock'); } },
  { id: '07-stock-02-incluir-ayvens', usuario: 'admin', pasos: async h => { await h.pestana('Stock'); await h.resaltar(h.p.getByText('INCLUIR AYVENS').first().locator('xpath=..')); } },
  { id: '07-stock-03-mas-filtros', usuario: 'admin', pasos: async h => { await h.pestana('Stock'); await h.boton(/Más filtros/); } },
  { id: '07-stock-04-ficha', usuario: 'admin', pasos: async h => { await h.pestana('Stock'); await h.buscarMatricula('0001DMN'); await h.abrir('0001DMN'); } },
  { id: '07-stock-05-recepcion-en-curso', usuario: 'admin', pasos: async h => { await h.pestana('Stock'); await h.buscarMatricula('0002DMN'); await h.abrir('0002DMN'); await h.boton('Editar Tasación'); await h.resaltar(h.p.getByText('Recepción del Coche').first().locator('xpath=..')); } },
  { id: '07-stock-06-recepcion-formulario', usuario: 'admin', pasos: async h => { await h.pestana('Stock'); await h.buscarMatricula('0002DMN'); await h.abrir('0002DMN'); await h.boton('Editar Tasación'); await h.boton('Continuar recepción'); } },
  { id: '07-stock-07-recepcion-completada', usuario: 'admin', pasos: async h => { await h.pestana('Stock'); await h.buscarMatricula('0001DMN'); await h.abrir('0001DMN'); await h.resaltar(h.p.getByRole('button', { name: 'Corregir recepción' })); } },
  { id: '07-stock-08-datos-venta', usuario: 'admin', pasos: async h => { await h.pestana('Stock'); await h.buscarMatricula('0002DMN'); await h.abrir('0002DMN'); await h.boton('Editar Tasación'); await h.verSeccion('Datos de Venta'); } },
  { id: '07-stock-09-publicacion', usuario: 'admin', pasos: async h => { await h.pestana('Stock'); await h.buscarMatricula('0002DMN'); await h.abrir('0002DMN'); await h.boton('Editar Tasación'); await h.verSeccion('Publicación y Portales'); } },
  { id: '07-stock-10-fotos-exposicion', usuario: 'admin', pasos: async h => { await h.pestana('Stock'); await h.buscarMatricula('0001DMN'); await h.abrir('0001DMN'); await h.boton('FOTOS EXPOSICIÓN'); await h.resaltar(h.p.getByText(/SELECCIONAR FOTOS DE STOCK/i).filter({ visible: true }).first()); } },
  { id: '07-stock-11-reservado', usuario: 'admin', pasos: async h => { await h.pestana('Stock'); await h.buscarMatricula('0003DMN'); } },
  { id: '07-stock-12-matricula-repetida', usuario: 'admin', pasos: async h => { await h.pestana('Stock'); await h.buscarMatricula('0011DMN'); } },
  { id: '07-stock-13-movil', usuario: 'admin', movil: true, pasos: async h => { await h.pestana('Stock'); } },

  // 08 · Logística
  { id: '08-logistica-01-pendientes', usuario: 'logistica', pasos: async h => { await h.pestana('Logística'); } },
  { id: '08-logistica-02-nueva-orden', usuario: 'comercial', pasos: async h => { await h.pestana('Logística'); await h.boton('Nueva orden'); } },
  { id: '08-logistica-03-coche-bloqueado', usuario: 'comercial', pasos: async h => { await h.pestana('Logística'); await h.boton('Nueva orden'); await h.resaltar(h.p.getByText('Ya tiene una orden pendiente').first().locator('xpath=..')); } },
  { id: '08-logistica-04-detalle', usuario: 'logistica', pasos: async h => { await h.pestana('Logística'); await h.abrir('0006DMN'); } },
  { id: '08-logistica-05-asignar', usuario: 'logistica', pasos: async h => { await h.pestana('Logística'); await h.abrir('0008DMN'); await h.boton(/Asignar a viaje/); await h.p.getByText('Nuevo viaje', { exact: true }).click(); await h.esperar(); } },
  { id: '08-logistica-06-comentarios', usuario: 'logistica', pasos: async h => { await h.pestana('Logística'); await h.abrir('0006DMN'); await h.verSeccion('Añadir comentario'); await h.resaltar(h.p.getByRole('button', { name: 'Añadir comentario' })); } },
  { id: '08-logistica-07-confirmar-recepcion', usuario: 'logistica', pasos: async h => { await h.pestana('Logística'); await h.abrir('0006DMN'); await h.boton('Confirmar recepción'); } },
  { id: '08-logistica-08-cancelar', usuario: 'logistica', pasos: async h => { await h.pestana('Logística'); await h.abrir('0008DMN'); await h.boton('Cancelar orden'); } },
  { id: '08-logistica-09-realizados', usuario: 'logistica', pasos: async h => { await h.pestana('Logística'); await h.vista('Realizados'); } },
  { id: '08-logistica-10-canceladas', usuario: 'logistica', pasos: async h => { await h.pestana('Logística'); await h.vista('Canceladas'); } },
  { id: '08-logistica-11-transportistas', usuario: 'logistica', pasos: async h => { await h.pestana('Logística'); await h.vista('Transportistas'); } },
  { id: '08-logistica-12-vista-sin-permiso', usuario: 'comercial', pasos: async h => { await h.pestana('Logística'); await h.abrir('0006DMN'); } },
  { id: '08-logistica-14-viajes', usuario: 'logistica', pasos: async h => { await h.pestana('Logística'); await h.vista('Viajes'); } },
  { id: '08-logistica-15-detalle-viaje', usuario: 'logistica', pasos: async h => { await h.pestana('Logística'); await h.abrir('0006DMN'); await h.p.getByRole('button', { name: /^V-\d{4}-\d{4}$/ }).first().click(); await h.esperar(2500); } },
  { id: '08-logistica-16-aviso-recepcion', usuario: 'logistica', pasos: async h => { await h.pestana('Logística'); await h.abrir('0002DMN'); await h.resaltar(h.p.getByTestId('aviso-recepcion')); } },
  { id: '08-logistica-17-recibir-viaje', usuario: 'logistica', pasos: async h => { await h.pestana('Logística'); await h.abrir('0006DMN'); await h.p.getByRole('button', { name: /^V-\d{4}-\d{4}$/ }).first().click(); await h.esperar(2500); await h.boton(/Recibir viaje/); await h.p.getByLabel('Ha llegado 0006DMN').check(); await h.esperar(); } },
  { id: '08-logistica-18-ida-vuelta', usuario: 'logistica', pasos: async h => { await h.pestana('Logística'); await h.abrir('0008DMN'); await h.boton(/Asignar a viaje/); await h.p.getByText('Nuevo viaje', { exact: true }).click(); await h.esperar(); const dia = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }; await h.p.getByLabel('Fecha del viaje').fill(dia(3)); await h.p.getByLabel('Ida y vuelta').check(); await h.p.getByLabel('Fecha de vuelta').fill(dia(5)); { const sel = h.p.locator('select').filter({ has: h.p.locator('option', { hasText: 'Transportes Demo Norte' }) }).first(); const val = await sel.locator('option', { hasText: 'Transportes Demo Norte' }).first().getAttribute('value'); await sel.selectOption(val || ''); } await h.p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()); await h.esperar(); await h.resaltar(h.p.getByTestId('tramo-orden')); } },
  { id: '08-logistica-19-corregir-recepcion', usuario: 'logistica', pasos: async h => { await h.pestana('Logística'); await h.vista('Realizados'); await h.abrir('0001DMN'); await h.boton('Corregir recepción'); await h.p.getByPlaceholder(/Busca un usuario/).fill('Laura'); await h.p.getByLabel('Cuentakilómetros').or(h.p.locator('input[inputmode=numeric], input[type=number]')).first().fill('38250'); const m = h.p.getByLabel('Motivo de la corrección'); await m.fill('Se tecleó mal el cuentakilómetros: marcaba 38.250 km.'); await m.scrollIntoViewIfNeeded(); await h.p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur()); await h.esperar(); } },
  { id: '08-logistica-13-movil', usuario: 'logistica', movil: true, pasos: async h => { await h.pestana('Logística'); } },

  // 09 · Renting
  { id: '09-renting-01-listado', usuario: 'admin', pasos: async h => { await h.pestana('Renting'); await h.buscarMatricula('DMN', /Buscar por matr/i); } },
  { id: '09-renting-02-detalle', usuario: 'admin', pasos: async h => { await h.pestana('Renting'); await h.buscarMatricula('DMN', /Buscar por matr/i); await h.texto(/YARIS CROSS/); } },

  // 10 · Pólizas
  { id: '10-polizas-01-seguros', usuario: 'financiero', pasos: async h => { await h.pestana('Pólizas'); } },
  { id: '10-polizas-02-nueva-poliza', usuario: 'financiero', pasos: async h => { await h.pestana('Pólizas'); await h.boton('Nueva póliza'); } },
  { id: '10-polizas-03-detalle', usuario: 'financiero', pasos: async h => { await h.pestana('Pólizas'); await h.texto('DEMO-0001'); } },
  { id: '10-polizas-04-por-coche', usuario: 'financiero', pasos: async h => { await h.pestana('Pólizas'); await h.boton('Por coche'); } },
  { id: '10-polizas-05-financiacion', usuario: 'financiero', pasos: async h => { await h.pestana('Pólizas'); await h.boton('Financiación'); } },

  // 11 · Informes
  { id: '11-informes-01-indicadores', usuario: 'responsable', pasos: async h => { await h.pestana('Informes'); } },
  { id: '11-informes-02-configurar', usuario: 'responsable', pasos: async h => { await h.pestana('Informes'); await h.boton('Configurar Informe'); } },

  // 13 · Configuración
  { id: '13-configuracion-01-usuarios', usuario: 'admin', pasos: async h => { await h.pestana('Configuración'); } },
  { id: '13-configuracion-02-ajustes-globales', usuario: 'admin', pasos: async h => { await h.pestana('Configuración'); await h.texto('Ajustes Globales'); } },
  { id: '13-configuracion-03-catalogos', usuario: 'admin', pasos: async h => { await h.pestana('Configuración'); await h.texto('Catálogos'); } },
  { id: '13-configuracion-04-alertas', usuario: 'admin', pasos: async h => { await h.pestana('Configuración'); await h.texto(/^Alertas$/); await h.esperar(2500); } },
  { id: '13-configuracion-05-crear-rol', usuario: 'admin', pasos: async h => { await h.pestana('Configuración'); await h.p.getByTestId('open-create-role-modal').scrollIntoViewIfNeeded(); await h.p.getByTestId('open-create-role-modal').click(); await h.esperar(); } },
];

// ---------- ejecución ----------

async function guardar(p: Page, id: string) {
  await ocultarDatosReales(p);
  const malos = await datosRealesVisibles(p);
  if (malos.length) return `NO GUARDADA: se ve ${malos.slice(0, 4).join(', ')}`;
  const png = await p.screenshot({ type: 'png' });
  await sharp(png).webp({ quality: 82 }).toFile(path.join(DESTINO, `${id}.webp`));
  return 'ok';
}

async function hacer(browser: Browser, c: Captura): Promise<string> {
  const viewport = c.movil ? MOVIL : ESCRITORIO;
  let page: Page;
  if (c.sinSesion) {
    const ctx = await browser.newContext({ viewport, locale: 'es-ES', isMobile: !!c.movil, hasTouch: !!c.movil });
    await ctx.addInitScript('window.__name = (f) => f;');
    page = await ctx.newPage();
    await page.goto(BASE);
    await page.waitForSelector('input[type="password"]');
    await page.waitForTimeout(1000);
  } else {
    page = await entrar(browser, c.usuario, viewport);
  }
  try {
    if (c.pasos) await c.pasos(ayuda(page));
    await page.mouse.move(2, viewport.height - 2); // sin efectos de «ratón encima»
    await page.waitForTimeout(1200);
    return await guardar(page, c.id);
  } finally {
    await page.context().close();
  }
}

async function main() {
  fs.mkdirSync(DESTINO, { recursive: true });
  const lista = CAPTURAS.filter(c => filtro.split(',').some(f => c.id.startsWith(f)));
  console.log(`${lista.length} captura(s) → ${path.relative(process.cwd(), DESTINO)}`);
  const browser = await abrirNavegador();
  const fallos: string[] = [];
  for (const c of lista) {
    let r: string;
    try { r = await hacer(browser, c); } catch (e: any) { r = `ERROR: ${String(e?.message || e).split('\n')[0]}`; }
    if (r !== 'ok') fallos.push(c.id);
    console.log(`${r === 'ok' ? '✔' : '✘'} ${c.id}${r === 'ok' ? '' : ` · ${r}`}`);
  }
  await browser.close();
  console.log(`\n${lista.length - fallos.length}/${lista.length} guardadas.${fallos.length ? ` Revisar: ${fallos.join(', ')}` : ''}`);
}

main().catch(e => { console.error(e); process.exit(1); });
