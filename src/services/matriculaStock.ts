// Comprobación en Firestore de que la matrícula no está ya en otra ficha de Stock.
// Las reglas están en src/lib/matriculaUnica.ts.
import { useEffect, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  FichaCoche, fichaStockConMismaMatricula, matriculaComprobable, mensajeMatriculaDuplicada, variantesMatricula,
} from '../lib/matriculaUnica';

// Otra ficha de Stock con esa matrícula, o null. Si la consulta falla (red, permisos) no bloquea.
export async function buscarFichaStockConMatricula(matricula: any, excluirId?: string | null): Promise<FichaCoche | null> {
  if (!matriculaComprobable(matricula)) return null;
  try {
    const variantes = variantesMatricula(matricula);
    const [vehiclesSnap, legacySnap] = await Promise.all([
      getDocs(query(collection(db, 'vehicles'), where('plate', 'in', variantes))).catch(() => ({ docs: [] as any[] })),
      getDocs(query(collection(db, 'appraisals'), where('plate', 'in', variantes))).catch(() => ({ docs: [] as any[] })),
    ]);
    const fichas: FichaCoche[] = [
      ...vehiclesSnap.docs.map(d => ({ id: d.id, _collection: 'vehicles', entity_type: 'vehiculo', ...(d.data() as any) })),
      ...legacySnap.docs.map(d => ({ id: d.id, ...(d.data() as any) })),
    ];
    return fichaStockConMismaMatricula(fichas, matricula, excluirId);
  } catch (err) {
    console.warn('[Matrícula] No se pudo comprobar si la matrícula ya existe:', err);
    return null;
  }
}

// Mensaje de error si la matrícula ya está en otra ficha de Stock; null si se puede guardar.
export async function errorMatriculaStock(matricula: any, excluirId?: string | null): Promise<string | null> {
  const existente = await buscarFichaStockConMatricula(matricula, excluirId);
  return existente ? mensajeMatriculaDuplicada(existente) : null;
}

// Aviso mientras se escribe: devuelve el mensaje si la matrícula ya está en otra ficha de Stock.
// activo = false para no consultar (por ejemplo, si la matrícula no ha cambiado).
export function useAvisoMatriculaStock(matricula: string, excluirId?: string | null, activo = true): string | null {
  const [aviso, setAviso] = useState<string | null>(null);
  useEffect(() => {
    if (!activo || !matriculaComprobable(matricula)) { setAviso(null); return; }
    let vigente = true;
    const t = setTimeout(async () => {
      const msg = await errorMatriculaStock(matricula, excluirId);
      if (vigente) setAviso(msg);
    }, 400);
    return () => { vigente = false; clearTimeout(t); };
  }, [matricula, excluirId, activo]);
  return aviso;
}
