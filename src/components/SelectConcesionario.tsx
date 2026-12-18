import React, { useEffect, useState } from 'react';
import { getCatalogItems } from '../services/catalogService';
import { concesionarioEnMayusculas } from '../utils/vehicleFilters';

// Desplegable del Concesionario de un coche. Las opciones salen SOLO de Configuración > Concesionarios
// (catálogo "delegaciones"), en MAYÚSCULAS como se guardan. No es nunca texto libre y no deduce el valor de
// otros campos (ubicación, tienda...): muestra el concesionario guardado en el coche. Si un coche tiene un
// valor antiguo que ya no está en el catálogo, se muestra marcado para que se corrija eligiendo uno válido.

let cache: Promise<string[]> | null = null;

export function opcionesConcesionario(): Promise<string[]> {
  if (!cache) {
    cache = getCatalogItems('delegaciones')
      .then(items => Array.from(new Set(items.map(i => concesionarioEnMayusculas(i.name)).filter(Boolean))))
      .catch(() => { cache = null; return []; });
  }
  return cache;
}

// Tras añadir, corregir o borrar concesionarios en Configuración
export function invalidarConcesionarios() {
  cache = null;
}

interface Props {
  value: string | null | undefined;
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  className?: string;
  placeholder?: string;
  required?: boolean;
}

export default function SelectConcesionario({ value, onChange, className, placeholder = 'Selecciona...', required }: Props) {
  const [opciones, setOpciones] = useState<string[]>([]);

  useEffect(() => {
    let vivo = true;
    opcionesConcesionario().then(o => { if (vivo) setOpciones(o); });
    return () => { vivo = false; };
  }, []);

  const actual = value ? concesionarioEnMayusculas(String(value)) : '';
  const fueraDeCatalogo = !!actual && opciones.length > 0 && !opciones.includes(actual);

  return (
    <select className={className} value={actual} onChange={onChange} required={required} data-testid="select-concesionario">
      <option value="">{placeholder}</option>
      {opciones.map(o => <option key={o} value={o}>{o}</option>)}
      {fueraDeCatalogo && <option value={actual}>{actual} (no está en Concesionarios)</option>}
      {!!actual && opciones.length === 0 && <option value={actual}>{actual}</option>}
    </select>
  );
}
