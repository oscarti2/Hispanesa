import React, { useEffect, useState } from 'react';
import { getCatalogItems } from '../services/catalogService';

// Desplegable para datos del vehículo que vienen de un catálogo de Configuración
// (combustibles, cambios, carrocerías, etiquetas). Opciones y valor en MAYÚSCULAS,
// como se guardan; si el coche tiene un valor que no está en la lista, se muestra igual.

const cache: Record<string, Promise<string[]>> = {};

export function opcionesCatalogo(catalogo: string): Promise<string[]> {
  if (!cache[catalogo]) {
    cache[catalogo] = getCatalogItems(catalogo)
      .then(items => items.map(i => i.name.toLocaleUpperCase('es-ES')))
      .catch(() => { delete cache[catalogo]; return []; });
  }
  return cache[catalogo];
}

// Tras añadir, corregir o borrar opciones en Configuración
export function invalidarCatalogo(catalogo: string) {
  delete cache[catalogo];
}

interface Props {
  catalogo: string;
  value: string | null | undefined;
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  className?: string;
  placeholder?: string;
  required?: boolean;
}

export default function SelectCatalogo({ catalogo, value, onChange, className, placeholder = 'Selecciona...', required }: Props) {
  const [opciones, setOpciones] = useState<string[]>([]);

  useEffect(() => {
    let vivo = true;
    opcionesCatalogo(catalogo).then(o => { if (vivo) setOpciones(o); });
    return () => { vivo = false; };
  }, [catalogo]);

  const actual = String(value ?? '').toLocaleUpperCase('es-ES');
  const lista = actual && !opciones.includes(actual) ? [...opciones, actual] : opciones;

  return (
    <select className={className} value={actual} onChange={onChange} required={required}>
      <option value="">{placeholder}</option>
      {lista.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}
