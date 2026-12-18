export interface MaquetacionExecution {
  id: string;
  appraisal_id?: string;
  plate?: string;
  brand_model?: string;
  user_id?: string;
  user_name?: string;
  execution_type: 'stock_photos' | 'single_photo' | 'plate_replacement' | 'manual';
  photos_count: number;
  with_plate_replacement?: boolean;
  year: number;
  month: number; // 1 - 12
  created_at: string;
}

export interface MaquetacionStats {
  totalExecutions: number;
  filteredCount: number;
  totalPhotosCount: number;
  selectedYear: number | 'all';
  selectedMonth: number | 'all';
  availableYears: number[];
  availableMonths: number[];
  byYear: Record<number, number>;
  byMonth: Record<string, number>; // formato 'YYYY-MM'
  byType: Record<string, number>;
  executions: MaquetacionExecution[];
}

/**
 * Función pura para filtrar y calcular métricas de ejecuciones de maquetación por mes y año.
 */
export function calculateMaquetacionStats(
  executions: MaquetacionExecution[],
  selectedYear: number | 'all' = 'all',
  selectedMonth: number | 'all' = 'all'
): MaquetacionStats {
  const byYear: Record<number, number> = {};
  const byMonth: Record<string, number> = {};
  const byType: Record<string, number> = {};
  let totalPhotosCount = 0;

  const yearSet = new Set<number>();
  const monthSet = new Set<number>();

  for (const exec of executions) {
    const y = Number(exec.year) || new Date(exec.created_at).getFullYear() || new Date().getFullYear();
    const m = Number(exec.month) || (new Date(exec.created_at).getMonth() + 1) || 1;

    yearSet.add(y);
    monthSet.add(m);

    byYear[y] = (byYear[y] || 0) + 1;

    const monthKey = `${y}-${String(m).padStart(2, '0')}`;
    byMonth[monthKey] = (byMonth[monthKey] || 0) + 1;

    const t = exec.execution_type || 'stock_photos';
    byType[t] = (byType[t] || 0) + 1;

    totalPhotosCount += Number(exec.photos_count) || 0;
  }

  const filtered = executions.filter((exec) => {
    const y = Number(exec.year) || new Date(exec.created_at).getFullYear();
    const m = Number(exec.month) || (new Date(exec.created_at).getMonth() + 1);

    if (selectedYear !== 'all' && y !== Number(selectedYear)) {
      return false;
    }
    if (selectedMonth !== 'all' && m !== Number(selectedMonth)) {
      return false;
    }
    return true;
  });

  const sortedExecutions = [...filtered].sort((a, b) => {
    const tA = new Date(a.created_at).getTime() || 0;
    const tB = new Date(b.created_at).getTime() || 0;
    return tB - tA;
  });

  const currentYear = new Date().getFullYear();
  yearSet.add(currentYear);
  const availableYears = Array.from(yearSet).sort((a, b) => b - a);
  const availableMonths = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

  return {
    totalExecutions: executions.length,
    filteredCount: sortedExecutions.length,
    totalPhotosCount,
    selectedYear,
    selectedMonth,
    availableYears,
    availableMonths,
    byYear,
    byMonth,
    byType,
    executions: sortedExecutions,
  };
}

/**
 * Convierte un documento de tasación con fotos maquetadas en una ejecución histórica.
 */
export function buildExecutionFromAppraisal(docId: string, data: any): MaquetacionExecution {
  let dateStr: string;
  if (data?.updated_at?.toDate) {
    dateStr = data.updated_at.toDate().toISOString();
  } else if (data?.created_at?.toDate) {
    dateStr = data.created_at.toDate().toISOString();
  } else if (typeof data?.updated_at === 'string') {
    dateStr = data.updated_at;
  } else if (typeof data?.created_at === 'string') {
    dateStr = data.created_at;
  } else {
    dateStr = new Date().toISOString();
  }

  const d = new Date(dateStr);
  const year = isNaN(d.getFullYear()) ? new Date().getFullYear() : d.getFullYear();
  const month = isNaN(d.getMonth()) ? new Date().getMonth() + 1 : d.getMonth() + 1;
  const count = Array.isArray(data?.maquetadas) ? data.maquetadas.length : 0;

  return {
    id: `appraisal-${docId}`,
    appraisal_id: docId,
    plate: data?.plate || '',
    brand_model: data?.brand_model || '',
    user_id: data?.user_id || data?.userId || 'system',
    user_name: data?.appraiser_name || data?.user_name || 'Personal Bafer',
    execution_type: 'stock_photos',
    photos_count: count,
    with_plate_replacement: true,
    year,
    month,
    created_at: isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString(),
  };
}
