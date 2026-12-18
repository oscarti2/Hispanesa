import React, { useState } from 'react';
import { ShieldCheck, Landmark } from 'lucide-react';
import InsuranceModule from './InsuranceModule';
import FinanciacionModule from './FinanciacionModule';

// Sección Pólizas del menú: agrupa los seguros y las pólizas de financiación de los coches.
// Cada pestaña solo aparece con su permiso de ver.
export default function PolizasModule({ verSeguros, gestionarSeguros, verFinanciacion, gestionarFinanciacion }: {
  verSeguros: boolean; gestionarSeguros: boolean; verFinanciacion: boolean; gestionarFinanciacion: boolean;
}) {
  const [pestana, setPestana] = useState<'seguros' | 'financiacion'>(verSeguros ? 'seguros' : 'financiacion');
  const pestanas = [
    verSeguros && { id: 'seguros' as const, titulo: 'Seguros', Icono: ShieldCheck, activa: 'text-teal-700' },
    verFinanciacion && { id: 'financiacion' as const, titulo: 'Financiación', Icono: Landmark, activa: 'text-indigo-700' },
  ].filter(Boolean) as { id: 'seguros' | 'financiacion'; titulo: string; Icono: any; activa: string }[];

  return (
    <div className="space-y-4">
      {pestanas.length > 1 && (
        <div className="flex bg-gray-100 p-1 rounded-xl w-fit">
          {pestanas.map(({ id, titulo, Icono, activa }) => (
            <button key={id} onClick={() => setPestana(id)}
              className={`px-4 py-1.5 text-xs font-bold rounded-lg flex items-center gap-1.5 ${pestana === id ? `bg-white shadow-sm ${activa}` : 'text-gray-500 hover:text-gray-700'}`}>
              <Icono size={14} /> {titulo}
            </button>
          ))}
        </div>
      )}
      {pestana === 'seguros' && verSeguros && <InsuranceModule canManage={gestionarSeguros} />}
      {pestana === 'financiacion' && verFinanciacion && <FinanciacionModule canManage={gestionarFinanciacion} />}
    </div>
  );
}
