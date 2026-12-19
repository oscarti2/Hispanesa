// Genera el PDF del manual de usuario desde los mismos Markdown que usa la Ayuda (src/manual/contenido).
// Herramientas: marked (Markdown → HTML) y el Chrome instalado en el equipo vía playwright-core (HTML → PDF).
// Uso:  npx tsx scripts/manual/pdf.ts  [--salida ruta.pdf]  [--html]   (--html guarda también el HTML intermedio, que enlaza imágenes temporales)
import fs from 'fs';
import path from 'path';
import { pathToFileURL, fileURLToPath } from 'url';
import { marked } from 'marked';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import os from 'os';
import { cargarManual, separarCabecera } from '../../src/manual/manual';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DIR = path.join(RAIZ, 'src/manual/contenido');
const PUBLICO = path.join(RAIZ, 'public');
const args = process.argv.slice(2);
const SALIDA = path.resolve(args.includes('--salida') ? args[args.indexOf('--salida') + 1] : path.join(RAIZ, 'docs/manual/Manual-de-usuario.pdf'));
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const ficheros: Record<string, string> = {};
for (const f of fs.readdirSync(DIR)) if (/^\d+-.+\.md$/.test(f)) ficheros[f] = fs.readFileSync(path.join(DIR, f), 'utf8');
const capitulos = cargarManual(ficheros);
const portada = separarCabecera(ficheros[capitulos[0].fichero]).datos;
const fechaTexto = String(portada.fecha || '').split('-').reverse().join('/');

const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// Las capturas se pasan a JPEG para que el PDF pese poco (Chrome guarda WebP sin comprimir)
const TMP_IMG = fs.mkdtempSync(path.join(os.tmpdir(), 'manual-pdf-'));
const imagenes = new Set<string>();
const jpgDe = (ruta: string) => path.join(TMP_IMG, path.basename(ruta).replace(/\.\w+$/, '.jpg'));

function aHtml(md: string): string {
  let html = marked.parse(md.replace(/<!--[\s\S]*?-->/g, ''), { async: false, gfm: true }) as string;
  html = html.replace(/<blockquote>\s*<p><strong>(Ejemplo|Consejo|Importante)<\/strong>/g, (_m, t) => `<blockquote class="r-${t.toLowerCase()}"><p><strong>${t}</strong>`);
  // Imágenes: ruta absoluta de /public; las de móvil se muestran más estrechas
  html = html.replace(/<img src="(\/[^"]+)"/g, (_m, src) => {
    const ruta = path.join(PUBLICO, src);
    if (!fs.existsSync(ruta)) throw new Error(`Falta la imagen ${src}`);
    imagenes.add(ruta);
    return `<img class="${/movil/.test(src) ? 'movil' : ''}" src="${pathToFileURL(jpgDe(ruta)).href}"`;
  });
  return html;
}

const cuerpo: string[] = [];
// Portada
cuerpo.push(`<section class="portada">
  <div class="marca">Grupo Bafer · Concesionarios Oficiales Toyota y Lexus</div>
  <h1>Tasación Inteligente VO</h1>
  <div class="sub">Manual de usuario</div>
  <div class="meta">Versión ${escapar(String(portada.version || ''))} · ${escapar(fechaTexto)}</div>
</section>`);
// Índice
cuerpo.push(`<section class="indice"><h1>Índice</h1><ol>${capitulos.slice(1).map((c) => `<li><a href="#${c.id}">${escapar(c.titulo)}</a>${c.resumen ? `<span>${escapar(c.resumen)}</span>` : ''}</li>`).join('')}</ol></section>`);
// Capítulos (la portada aporta su texto como introducción, sin repetir el título)
for (const c of capitulos) {
  const partes = [c.id === 'portada' ? `<h1 id="${c.id}">Presentación</h1>` : `<h1 id="${c.id}">${escapar(c.titulo)}</h1>`];
  if (c.intro) partes.push(aHtml(c.intro));
  for (const s of c.secciones) partes.push(`<section class="apartado" id="${s.id}"><h2>${escapar(s.titulo)}</h2>${aHtml(s.markdown)}</section>`);
  cuerpo.push(`<article class="capitulo">${partes.join('\n')}</article>`);
}
// Enlaces internos de la Ayuda (#id) → anclas del PDF; ya coinciden porque se usan los mismos ids.

const ESTILO = `
@page { size: A4; }
* { box-sizing: border-box; }
body { font-family: "Segoe UI", Arial, sans-serif; color: #1f2937; font-size: 10.5pt; line-height: 1.5; margin: 0; }
h1 { font-size: 20pt; color: #111827; margin: 0 0 10pt; padding-bottom: 6pt; border-bottom: 3px solid #dc2626; }
h2 { font-size: 13.5pt; color: #111827; margin: 14pt 0 6pt; break-after: avoid; }
p { margin: 5pt 0; } ul, ol { margin: 5pt 0; padding-left: 18pt; } li { margin: 2pt 0; }
a { color: #b91c1c; text-decoration: none; }
code { background: #f3f4f6; padding: 0 3pt; border-radius: 3pt; font-size: 9pt; }
strong { color: #111827; }
img { display: block; max-width: 100%; max-height: 120mm; margin: 8pt auto; border: 1px solid #e5e7eb; border-radius: 6pt; break-inside: avoid; }
img.movil { max-width: 62mm; }
table { border-collapse: collapse; width: 100%; font-size: 9pt; margin: 8pt 0; break-inside: auto; }
tr { break-inside: avoid; }
th, td { border: 1px solid #e5e7eb; padding: 3pt 5pt; text-align: left; vertical-align: top; }
th { background: #f9fafb; }
blockquote { margin: 8pt 0; padding: 6pt 10pt; border-radius: 6pt; border: 1px solid #e5e7eb; background: #f9fafb; break-inside: avoid; }
blockquote p { margin: 2pt 0; }
.r-ejemplo { background: #f0fdf4; border-color: #bbf7d0; } .r-ejemplo strong:first-child { color: #15803d; }
.r-consejo { background: #eff6ff; border-color: #bfdbfe; } .r-consejo strong:first-child { color: #1d4ed8; }
.r-importante { background: #fff7ed; border-color: #fed7aa; } .r-importante strong:first-child { color: #c2410c; }
.capitulo { break-before: page; }
.apartado { break-inside: auto; }
.portada { height: 250mm; display: flex; flex-direction: column; justify-content: center; padding: 0 10mm; border-left: 8mm solid #dc2626; }
.portada h1 { font-size: 34pt; border: 0; margin: 6pt 0; }
.portada .marca { font-weight: 700; color: #6b7280; letter-spacing: .5pt; }
.portada .sub { font-size: 20pt; color: #dc2626; font-weight: 700; }
.portada .meta { margin-top: 18pt; color: #6b7280; }
.indice { break-before: page; }
.indice ol { padding-left: 16pt; } .indice li { margin: 5pt 0; font-weight: 600; }
.indice li span { display: block; font-weight: 400; color: #6b7280; font-size: 9pt; }
`;

const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>Manual de usuario · Tasación Inteligente VO</title><style>${ESTILO}</style></head><body>${cuerpo.join('\n')}</body></html>`;

(async () => {
  for (const ruta of imagenes) await sharp(ruta).resize({ width: 1440, withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 80, mozjpeg: true }).toFile(jpgDe(ruta));
  const tmp = path.join(TMP_IMG, 'manual.html');
  fs.writeFileSync(tmp, html);
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(tmp).href, { waitUntil: 'load' });
    await page.pdf({
      path: SALIDA,
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate: `<div style="font-size:7.5pt;color:#9ca3af;width:100%;padding:0 16mm;display:flex;justify-content:space-between;font-family:Segoe UI,Arial"><span>Tasación Inteligente VO · Manual de usuario · v${escapar(String(portada.version || ''))}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
      margin: { top: '16mm', bottom: '18mm', left: '16mm', right: '16mm' },
    });
  } finally {
    await browser.close();
    if (args.includes('--html')) fs.copyFileSync(tmp, SALIDA.replace(/\.pdf$/i, '.html'));
    fs.rmSync(TMP_IMG, { recursive: true, force: true });
  }
  console.log(`PDF generado: ${path.relative(RAIZ, SALIDA)} (${capitulos.length} capítulos)`);
})().catch((e) => { console.error(e); process.exit(1); });
