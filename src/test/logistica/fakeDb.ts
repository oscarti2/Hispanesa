// Firestore en memoria con la interfaz de Admin SDK que usan los servicios del servidor
// (collection/doc/get/set/update/add, where/orderBy/limit y runTransaction).
type Datos = Record<string, any>;

let contador = 0;
const nuevoId = () => `id${++contador}`;

const clonar = (v: any): any => {
  if (v instanceof Date) return new Date(v.getTime());
  if (Array.isArray(v)) return v.map(clonar);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clonar(x)]));
  return v;
};

const valorCampo = (d: Datos, campo: string) => campo.split('.').reduce((o, k) => (o == null ? undefined : o[k]), d as any);

export function crearFakeDb(inicial: Record<string, Record<string, Datos>> = {}) {
  const tablas = new Map<string, Map<string, Datos>>();
  for (const [col, docs] of Object.entries(inicial)) {
    tablas.set(col, new Map(Object.entries(docs).map(([id, d]) => [id, clonar(d)])));
  }
  const tabla = (col: string) => {
    if (!tablas.has(col)) tablas.set(col, new Map());
    return tablas.get(col)!;
  };

  const snapDoc = (col: string, id: string) => {
    const d = tabla(col).get(id);
    return { id, exists: d !== undefined, ref: refDoc(col, id), data: () => (d === undefined ? undefined : clonar(d)) };
  };

  function refDoc(col: string, id: string): any {
    return {
      id,
      path: `${col}/${id}`,
      _col: col,
      get: async () => snapDoc(col, id),
      set: async (datos: Datos, opts?: { merge?: boolean }) => {
        const prev = tabla(col).get(id);
        tabla(col).set(id, opts?.merge && prev ? { ...prev, ...clonar(datos) } : clonar(datos));
      },
      update: async (datos: Datos) => {
        const prev = tabla(col).get(id);
        if (!prev) throw new Error(`NOT_FOUND ${col}/${id}`);
        tabla(col).set(id, { ...prev, ...clonar(datos) });
      },
      collection: (sub: string) => refCol(`${col}/${id}/${sub}`),
    };
  }

  function refCol(col: string, filtros: [string, string, any][] = [], orden: [string, 'asc' | 'desc'][] = [], tope?: number): any {
    const ejecutar = () => {
      let docs = [...tabla(col).keys()].map((id) => snapDoc(col, id));
      for (const [campo, op, valor] of filtros) {
        docs = docs.filter((s) => {
          const v = valorCampo(s.data()!, campo);
          if (op === '==') return v === valor;
          if (op === 'in') return (valor as any[]).includes(v);
          if (op === '!=') return v !== valor;
          throw new Error(`op ${op} no soportado`);
        });
      }
      for (const [campo, dir] of [...orden].reverse()) {
        docs.sort((a, b) => {
          const x = valorCampo(a.data()!, campo), y = valorCampo(b.data()!, campo);
          const r = x < y ? -1 : x > y ? 1 : 0;
          return dir === 'desc' ? -r : r;
        });
      }
      if (tope !== undefined) docs = docs.slice(0, tope);
      return { docs, empty: docs.length === 0, size: docs.length };
    };
    return {
      _consulta: true,
      doc: (id?: string) => refDoc(col, id || nuevoId()),
      add: async (datos: Datos) => { const id = nuevoId(); tabla(col).set(id, clonar(datos)); return refDoc(col, id); },
      where: (campo: string, op: string, valor: any) => refCol(col, [...filtros, [campo, op, valor]], orden, tope),
      orderBy: (campo: string, dir: 'asc' | 'desc' = 'asc') => refCol(col, filtros, [...orden, [campo, dir]], tope),
      limit: (n: number) => refCol(col, filtros, orden, n),
      get: async () => ejecutar(),
    };
  }

  // Transacción: lecturas directas y escrituras acumuladas que se aplican todas juntas al final.
  async function runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    const escrituras: (() => Promise<void>)[] = [];
    const tx = {
      get: async (ref: any) => (ref._consulta ? ref.get() : ref.get()),
      set: (ref: any, datos: Datos, opts?: any) => { escrituras.push(() => ref.set(datos, opts)); return tx; },
      update: (ref: any, datos: Datos) => { escrituras.push(() => ref.update(datos)); return tx; },
    };
    const r = await fn(tx);
    for (const e of escrituras) await e();
    return r;
  }

  return {
    collection: (col: string) => refCol(col),
    runTransaction,
    // Para las aserciones de los tests
    _leer: (col: string, id: string) => clonar(tabla(col).get(id)),
    _todos: (col: string) => [...tabla(col).entries()].map(([id, d]) => ({ id, ...clonar(d) })),
  };
}
