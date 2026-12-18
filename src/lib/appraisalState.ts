import { Appraisal } from '../types';
import { getEntityCollection } from './entityModel';

/**
 * Identidad de un registro en las listas: colección + id. Un vehículo comprado a partir de una
 * tasación comparte el id con ella (`appraisals/{id}` y `vehicles/{id}`), así que el id solo
 * no basta: si se usa, uno de los dos se pierde (p. ej. el coche desaparece de Informes).
 */
export function claveRegistro(a: Partial<Appraisal> | null | undefined): string {
  return a?.id ? `${getEntityCollection(a)}:${a.id}` : '';
}

export function toIsoDateString(value: any): string | null {
  if (!value) return null;
  if (typeof value === 'string') {
    const t = new Date(value).getTime();
    return isNaN(t) ? null : value;
  }
  if (value instanceof Date) {
    return isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (typeof value?.toDate === 'function') {
    try {
      const d = value.toDate();
      return d instanceof Date && !isNaN(d.getTime()) ? d.toISOString() : null;
    } catch {
      return null;
    }
  }
  if (typeof value === 'object') {
    const seconds = typeof value.seconds === 'number'
      ? value.seconds
      : (typeof value._seconds === 'number' ? value._seconds : null);
    if (seconds !== null) {
      const nanos = typeof value.nanoseconds === 'number'
        ? value.nanoseconds
        : (typeof value._nanoseconds === 'number' ? value._nanoseconds : 0);
      const d = new Date(seconds * 1000 + Math.floor(nanos / 1_000_000));
      return isNaN(d.getTime()) ? null : d.toISOString();
    }
  }
  return null;
}

export function normalizeAppraisalRecord(item: any): Appraisal {
  const createdAt = toIsoDateString(item?.created_at) || new Date().toISOString();
  const assignedAt = toIsoDateString(item?.appraiser_assigned_at);
  return {
    ...item,
    created_at: createdAt,
    appraiser_assigned_at: assignedAt,
  } as Appraisal;
}

function getCreatedAtMs(a: Partial<Appraisal>): number {
  const t = a.created_at ? new Date(a.created_at as any).getTime() : 0;
  return isNaN(t) ? 0 : t;
}

export function sortAppraisalsByCreatedDesc(list: Appraisal[]): Appraisal[] {
  return [...list].sort((a, b) => getCreatedAtMs(b) - getCreatedAtMs(a));
}

export function upsertAppraisalSorted(list: Appraisal[], record: Appraisal): Appraisal[] {
  const normalized = normalizeAppraisalRecord(record);
  const byId = new Map<string, Appraisal>();
  for (const item of list) {
    if (item?.id) byId.set(claveRegistro(item), item);
  }
  if (normalized.id) {
    byId.set(claveRegistro(normalized), normalized);
    return sortAppraisalsByCreatedDesc(Array.from(byId.values()));
  }
  return sortAppraisalsByCreatedDesc([normalized, ...list]);
}

export function mergeAppraisalsWithPending(fetched: Appraisal[], pending: Appraisal[]): Appraisal[] {
  const byId = new Map<string, Appraisal>();
  for (const item of fetched) {
    const norm = normalizeAppraisalRecord(item);
    if (norm.id) byId.set(claveRegistro(norm), norm);
  }
  for (const p of pending) {
    const norm = normalizeAppraisalRecord(p);
    if (norm.id && !byId.has(claveRegistro(norm))) {
      byId.set(claveRegistro(norm), norm);
    }
  }
  return sortAppraisalsByCreatedDesc(Array.from(byId.values()));
}
