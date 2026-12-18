import React from 'react';

interface Props {
  damages: string[];
  setDamages: (damages: string[]) => void;
}

const ZONES = [
  { id: 'front', label: 'Frontal', x: 50, y: 15 },
  { id: 'hood', label: 'Capó', x: 50, y: 30 },
  { id: 'roof', label: 'Techo', x: 50, y: 50 },
  { id: 'trunk', label: 'Maletero', x: 50, y: 85 },
  { id: 'left_front_door', label: 'Puerta Del. Izq.', x: 25, y: 40 },
  { id: 'left_rear_door', label: 'Puerta Tras. Izq.', x: 25, y: 60 },
  { id: 'right_front_door', label: 'Puerta Del. Der.', x: 75, y: 40 },
  { id: 'right_rear_door', label: 'Puerta Tras. Der.', x: 75, y: 60 },
  { id: 'left_front_wing', label: 'Aleta Del. Izq.', x: 20, y: 25 },
  { id: 'right_front_wing', label: 'Aleta Del. Der.', x: 80, y: 25 },
  { id: 'left_rear_wing', label: 'Aleta Tras. Izq.', x: 20, y: 75 },
  { id: 'right_rear_wing', label: 'Aleta Tras. Der.', x: 80, y: 75 },
];

export default function DamageDiagram({ damages, setDamages }: Props) {
  const toggleZone = (id: string) => {
    if (damages.includes(id)) {
      setDamages(damages.filter(d => d !== id));
    } else {
      setDamages([...damages, id]);
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="section-title">Diagrama de Daños</h2>
      <p className="text-xs text-gray-500">Toca las zonas del vehículo para marcar daños exteriores.</p>
      
      <div className="relative aspect-[2/3] max-w-[300px] mx-auto bg-gray-100 rounded-3xl border-4 border-gray-200 overflow-hidden">
        {/* Simple Car Outline SVG */}
        <svg viewBox="0 0 100 150" className="w-full h-full opacity-20">
          <path d="M30 10 Q50 5 70 10 L80 30 L85 80 L80 140 Q50 145 20 140 L15 80 L20 30 Z" fill="none" stroke="currentColor" strokeWidth="2" />
          <line x1="20" y1="40" x2="80" y2="40" stroke="currentColor" />
          <line x1="20" y1="90" x2="80" y2="90" stroke="currentColor" />
          <line x1="50" y1="10" x2="50" y2="140" stroke="currentColor" strokeDasharray="4" />
        </svg>

        {ZONES.map(zone => (
          <button
            key={zone.id}
            onClick={() => toggleZone(zone.id)}
            className={`absolute w-8 h-8 -ml-4 -mt-4 rounded-full border-2 flex items-center justify-center transition-all
              ${damages.includes(zone.id) 
                ? 'bg-toyota-red border-white text-white scale-110 shadow-lg' 
                : 'bg-white/80 border-gray-300 text-gray-400 hover:border-toyota-red'}
            `}
            style={{ left: `${zone.x}%`, top: `${zone.y}%` }}
            title={zone.label}
          >
            <span className="text-[8px] font-bold uppercase">{zone.id.split('_').map(s => s[0]).join('')}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {damages.map((id, index) => (
          <span key={`damage-badge-${id}-${index}`} className="bg-red-100 text-red-700 text-[10px] font-bold px-2 py-1 rounded uppercase">
            {ZONES.find(z => z.id === id)?.label}
          </span>
        ))}
      </div>
    </div>
  );
}
