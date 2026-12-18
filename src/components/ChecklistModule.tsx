import React from 'react';
import { Checklist } from '../types';

interface Props {
  checklist: Checklist;
  setChecklist: (checklist: Checklist) => void;
}

const MECHANICAL_ITEMS = [
  { id: 'engine', label: 'Motor / Ruidos' },
  { id: 'clutch', label: 'Embrague' },
  { id: 'gearbox', label: 'Caja de Cambios' },
  { id: 'brakes', label: 'Frenos' },
  { id: 'steering', label: 'Dirección' },
  { id: 'lights', label: 'Luces / Faros' },
  { id: 'ac', label: 'Aire Acondicionado' },
  { id: 'battery', label: 'Batería / Arranque' },
];

const BODYWORK_ITEMS = [
  { id: 'windshield', label: 'Lunas / Parabrisas' },
  { id: 'seats', label: 'Asientos / Tapicería' },
  { id: 'paint', label: 'Pintura General' },
  { id: 'dents', label: 'Abolladuras' },
  { id: 'scratches', label: 'Arañazos' },
  { id: 'mirrors', label: 'Retrovisores' },
];

export default function ChecklistModule({ checklist, setChecklist }: Props) {
  const toggleItem = (section: 'mechanical' | 'bodywork', id: string) => {
    setChecklist({
      ...checklist,
      [section]: {
        ...checklist[section],
        [id]: !checklist[section][id]
      }
    });
  };

  const updateTire = (wheel: keyof Checklist['tires'], value: number) => {
    setChecklist({
      ...checklist,
      tires: {
        ...checklist.tires,
        [wheel]: value
      }
    });
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="section-title">Estado Mecánico / Eléctrico</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {MECHANICAL_ITEMS.map(item => (
            <label key={`mech-item-${item.id}`} className="flex items-center justify-between p-3 bg-white border rounded-lg cursor-pointer hover:bg-gray-50">
              <span className="text-sm font-medium">{item.label}</span>
              <input 
                type="checkbox" 
                checked={checklist.mechanical[item.id] || false}
                onChange={() => toggleItem('mechanical', item.id)}
                className="w-5 h-5 accent-toyota-red"
              />
            </label>
          ))}
        </div>
      </div>

      <div>
        <h2 className="section-title">Carrocería e Interior</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {BODYWORK_ITEMS.map(item => (
            <label key={`body-item-${item.id}`} className="flex items-center justify-between p-3 bg-white border rounded-lg cursor-pointer hover:bg-gray-50">
              <span className="text-sm font-medium">{item.label}</span>
              <input 
                type="checkbox" 
                checked={checklist.bodywork[item.id] || false}
                onChange={() => toggleItem('bodywork', item.id)}
                className="w-5 h-5 accent-toyota-red"
              />
            </label>
          ))}
        </div>
      </div>

      <div>
        <h2 className="section-title">Estado de Neumáticos (% de vida útil)</h2>
        <div className="grid grid-cols-2 gap-6">
          {(['frontLeft', 'frontRight', 'rearLeft', 'rearRight'] as const).map((wheel, index) => (
            <div key={`tire-${wheel}-${index}`} className="space-y-2">
              <label className="text-xs font-bold uppercase text-gray-500">
                {wheel === 'frontLeft' ? 'Delantero Izq.' : 
                 wheel === 'frontRight' ? 'Delantero Der.' :
                 wheel === 'rearLeft' ? 'Trasero Izq.' : 'Trasero Der.'}
              </label>
              <input 
                type="range" 
                min="0" 
                max="100" 
                value={checklist.tires[wheel]}
                onChange={(e) => updateTire(wheel, parseInt(e.target.value) || 0)}
                className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-toyota-red"
              />
              <div className="flex justify-between text-[10px] font-bold">
                <span className="text-gray-400">0% (Para tirar)</span>
                <span className={
                  checklist.tires[wheel] > 70 ? 'text-green-600' :
                  checklist.tires[wheel] > 30 ? 'text-orange-500' :
                  'text-toyota-red'
                }>
                  {checklist.tires[wheel]}%
                </span>
                <span className="text-gray-400">100% (Nuevo)</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h2 className="section-title">Observaciones del Vehículo</h2>
        <textarea 
          className="input-field h-32 resize-none" 
          placeholder="Desperfectos observados, ruidos, etc..."
          value={checklist.observations || ''}
          onChange={(e) => setChecklist({ ...checklist, observations: e.target.value })}
        />
      </div>
    </div>
  );
}
