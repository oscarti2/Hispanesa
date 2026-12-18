import * as XLSX from 'xlsx';

// Exportación a Excel de un listado: importes y contadores como números (se pueden sumar y
// ordenar) y fechas como fechas de Excel. Las celdas sin valor quedan vacías.
export type FormatoColumna = 'texto' | 'euros' | 'entero' | 'fecha';

export interface ColumnaExcel<T> {
  titulo: string;
  valor: (fila: T) => string | number | null | undefined;
  formato?: FormatoColumna;
}

const FORMATOS: Record<Exclude<FormatoColumna, 'texto'>, string> = {
  euros: '#,##0.00',
  entero: '0',
  fecha: 'dd/mm/yyyy',
};

// 'YYYY-MM-DD' -> fecha de Excel (sin hora ni desfase de zona horaria)
const aFecha = (v: unknown): Date | null => {
  const m = typeof v === 'string' ? v.match(/^(\d{4})-(\d{2})-(\d{2})/) : null;
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
};

export function hojaExcel<T>(columnas: ColumnaExcel<T>[], filas: T[]): XLSX.WorkSheet {
  const datos = filas.map(f => columnas.map(c => {
    const v = c.valor(f);
    if (v === null || v === undefined || v === '') return null;
    if (c.formato === 'fecha') return aFecha(v) ?? String(v);
    if (c.formato === 'euros' || c.formato === 'entero') {
      const n = typeof v === 'number' ? v : Number(v);
      return Number.isFinite(n) ? n : String(v);
    }
    return v;
  }));
  const hoja = XLSX.utils.aoa_to_sheet([columnas.map(c => c.titulo), ...datos], { cellDates: true });
  columnas.forEach((c, col) => {
    if (!c.formato || c.formato === 'texto') return;
    for (let fila = 1; fila <= datos.length; fila++) {
      const celda = hoja[XLSX.utils.encode_cell({ r: fila, c: col })];
      if (celda && (celda.t === 'n' || celda.t === 'd')) celda.z = FORMATOS[c.formato];
    }
  });
  hoja['!cols'] = columnas.map(c => ({ wch: Math.max(c.titulo.length, c.formato === 'fecha' ? 11 : 12) + 2 }));
  return hoja;
}

export function exportarExcel<T>(nombre: string, hoja: string, columnas: ColumnaExcel<T>[], filas: T[]) {
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hojaExcel(columnas, filas), hoja);
  XLSX.writeFile(libro, `${nombre}_${new Date().toISOString().split('T')[0]}.xlsx`);
}
