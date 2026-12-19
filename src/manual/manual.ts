// Lectura del manual de usuario (src/manual/contenido/*.md): capítulos, apartados con id estable,
// filtrado por rol, búsqueda y novedades. Sin dependencias: se usa en la Ayuda y en las pruebas.

export interface Seccion {
  id: string;
  titulo: string;
  capituloId: string;
  roles: string[] | null; // null = las del capítulo
  markdown: string;
  texto: string; // texto plano para buscar
  fecha?: string; // solo en el historial (<!-- fecha: AAAA-MM-DD -->)
}

export interface Capitulo {
  id: string;
  titulo: string;
  orden: number;
  roles: string[];
  resumen: string;
  intro: string; // markdown antes del primer apartado (sin el título #)
  secciones: Seccion[];
  fichero: string;
}

export const ROL_TODOS = 'todos';
export const ROL_RESPONSABLE_LOGISTICO = 'responsable-logistico';

const RE_APARTADO = /^##\s+(.+?)\s*\{#([a-z0-9-]+)\}\s*$/;

function parsearValor(v: string): any {
  const t = v.trim();
  if (t.startsWith('[') && t.endsWith(']')) return t.slice(1, -1).split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
  if (/^-?\d+$/.test(t)) return Number(t);
  return t.replace(/^["']|["']$/g, '');
}

export function separarCabecera(raw: string): { datos: Record<string, any>; cuerpo: string } {
  const texto = raw.replace(/\r\n/g, '\n');
  const m = texto.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { datos: {}, cuerpo: texto };
  const datos: Record<string, any> = {};
  for (const linea of m[1].split('\n')) {
    const i = linea.indexOf(':');
    if (i > 0) datos[linea.slice(0, i).trim()] = parsearValor(linea.slice(i + 1));
  }
  return { datos, cuerpo: texto.slice(m[0].length) };
}

export function textoPlano(md: string): string {
  return md
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`>#|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parsearCapitulo(fichero: string, raw: string): Capitulo {
  const { datos, cuerpo } = separarCabecera(raw);
  const id = String(datos.id || fichero.replace(/^\d+-|\.md$/g, ''));
  const lineas = cuerpo.split('\n');
  const intro: string[] = [];
  const secciones: Seccion[] = [];
  let actual: { id: string; titulo: string; lineas: string[] } | null = null;
  const cerrar = () => {
    if (!actual) return;
    let md = actual.lineas.join('\n');
    let roles: string[] | null = null;
    const r = md.match(/^\s*<!--\s*roles:\s*([^>]*?)\s*-->/);
    if (r) roles = r[1].split(',').map((x) => x.trim()).filter(Boolean);
    const f = md.match(/<!--\s*fecha:\s*(\d{4}-\d{2}-\d{2})\s*-->/);
    md = md.trim();
    secciones.push({ id: actual.id, titulo: actual.titulo, capituloId: id, roles, markdown: md, texto: textoPlano(`${actual.titulo} ${md}`), ...(f ? { fecha: f[1] } : {}) });
  };
  for (const linea of lineas) {
    const m = linea.match(RE_APARTADO);
    if (m) {
      cerrar();
      actual = { titulo: m[1], id: m[2], lineas: [] };
    } else if (actual) actual.lineas.push(linea);
    else if (!/^#\s/.test(linea)) intro.push(linea);
  }
  cerrar();
  return {
    id,
    titulo: String(datos.titulo || id),
    orden: Number(datos.orden ?? 99),
    roles: Array.isArray(datos.roles) ? datos.roles : [ROL_TODOS],
    resumen: String(datos.resumen || ''),
    intro: intro.join('\n').trim(),
    secciones,
    fichero,
  };
}

/** Recibe { 'ruta/05-tasaciones.md': contenido } y devuelve los capítulos ordenados. */
export function cargarManual(ficheros: Record<string, string>): Capitulo[] {
  return Object.entries(ficheros)
    .filter(([ruta]) => /\/\d+-[^/]+\.md$/.test(ruta.replace(/\\/g, '/')) || /^\d+-[^/]+\.md$/.test(ruta))
    .map(([ruta, raw]) => parsearCapitulo(ruta.replace(/\\/g, '/').split('/').pop()!, raw))
    .sort((a, b) => a.orden - b.orden);
}

// ---------- roles ----------

/** Roles de un usuario a efectos de la Ayuda: su rol, su rol base (en roles personalizados, nunca admin) y la casilla de responsable logístico. */
export function rolesDeUsuario(
  usuario: { role?: string; base_role?: string | null; responsable_logistico?: boolean } | null | undefined
): string[] {
  if (!usuario?.role) return [];
  const roles = [usuario.role];
  const base = typeof usuario.base_role === 'string' ? usuario.base_role.trim() : '';
  if (base && base !== 'admin' && !roles.includes(base)) {
    roles.push(base);
  }
  if (usuario.responsable_logistico) roles.push(ROL_RESPONSABLE_LOGISTICO);
  return roles;
}

/** El Súper-Admin lo ve todo; «todos» es para cualquiera. */
export function rolesPermiten(roles: string[] | null | undefined, rolesUsuario: string[]): boolean {
  if (!roles || roles.length === 0 || roles.includes(ROL_TODOS)) return true;
  if (rolesUsuario.includes('admin')) return true;
  return roles.some((r) => rolesUsuario.includes(r));
}

export function seccionVisible(cap: Capitulo, sec: Seccion, rolesUsuario: string[]): boolean {
  return rolesPermiten(cap.roles, rolesUsuario) && rolesPermiten(sec.roles, rolesUsuario);
}

/** Capítulos filtrados por rol (null = sin filtro, «Ver todo el manual»). */
export function filtrarPorRol(capitulos: Capitulo[], rolesUsuario: string[] | null): Capitulo[] {
  if (!rolesUsuario) return capitulos;
  return capitulos
    .filter((c) => rolesPermiten(c.roles, rolesUsuario))
    .map((c) => ({ ...c, secciones: c.secciones.filter((s) => rolesPermiten(s.roles, rolesUsuario)) }));
}

// ---------- búsqueda ----------

export const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export interface Resultado { seccion: Seccion; capitulo: Capitulo; fragmento: string; puntos: number }

export function buscar(capitulos: Capitulo[], consulta: string, max = 30): Resultado[] {
  const palabras = normalizar(consulta).split(/\s+/).filter((p) => p.length > 1);
  if (!palabras.length) return [];
  const res: Resultado[] = [];
  for (const cap of capitulos) {
    for (const sec of cap.secciones) {
      const titulo = normalizar(sec.titulo);
      const texto = normalizar(sec.texto);
      if (!palabras.every((p) => texto.includes(p))) continue;
      const puntos = palabras.reduce((n, p) => n + (titulo.includes(p) ? 10 : 0) + (normalizar(cap.titulo).includes(p) ? 3 : 0) + texto.split(p).length - 1, 0);
      const i = texto.indexOf(palabras[0]);
      const inicio = Math.max(0, i - 60);
      const fragmento = (inicio > 0 ? '…' : '') + sec.texto.slice(inicio, inicio + 170).trim() + '…';
      res.push({ seccion: sec, capitulo: cap, fragmento, puntos });
    }
  }
  return res.sort((a, b) => b.puntos - a.puntos).slice(0, max);
}

// ---------- utilidades ----------

export function buscarSeccion(capitulos: Capitulo[], id: string): { capitulo: Capitulo; seccion?: Seccion } | null {
  for (const c of capitulos) {
    if (c.id === id) return { capitulo: c };
    const s = c.secciones.find((x) => x.id === id);
    if (s) return { capitulo: c, seccion: s };
  }
  return null;
}

/** Fecha de la última versión del historial (AAAA-MM-DD) a partir del markdown del capítulo de historial. */
export function ultimaFechaHistorial(rawHistorial: string): string {
  const fechas = [...rawHistorial.matchAll(/<!--\s*fecha:\s*(\d{4}-\d{2}-\d{2})\s*-->/g)].map((m) => m[1]).sort();
  return fechas[fechas.length - 1] || '';
}

/** Apartados del historial posteriores a una fecha (las novedades que el usuario aún no ha visto). */
export function novedadesDesde(capitulos: Capitulo[], fechaVista: string | null): Seccion[] {
  const hist = capitulos.find((c) => c.id === 'historial');
  if (!hist) return [];
  return hist.secciones.filter((s) => s.fecha && (!fechaVista || s.fecha > fechaVista));
}

export const claveAyudaVista = (uid: string) => `ayuda_vista_${uid}`;
