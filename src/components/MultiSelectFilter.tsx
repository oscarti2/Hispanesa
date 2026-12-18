import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, ChevronUp, Check, Filter } from 'lucide-react';

export interface FilterOption {
  value: string;
  label: string;
}

interface MultiSelectFilterProps {
  label: string;
  options: FilterOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
  exclude: boolean;
  onExcludeChange: (exclude: boolean) => void;
  placeholder?: string;
}

export default function MultiSelectFilter({
  label,
  options,
  selected,
  onChange,
  exclude,
  onExcludeChange,
  placeholder = 'Todos'
}: MultiSelectFilterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleToggleOption = (value: string) => {
    if (selected.includes(value)) {
      onChange(selected.filter(item => item !== value));
    } else {
      onChange([...selected, value]);
    }
  };

  const handleSelectAll = () => {
    onChange(options.map(o => o.value));
  };

  const handleClearAll = () => {
    onChange([]);
  };

  // Determine button text
  let buttonText = placeholder;
  if (selected.length > 0) {
    if (selected.length === options.length) {
      buttonText = exclude ? 'Ninguno' : 'Todos';
    } else if (selected.length === 1) {
      const selectedOption = options.find(o => o.value === selected[0]);
      const name = selectedOption ? selectedOption.label : selected[0];
      buttonText = exclude ? `Todos excepto ${name}` : name;
    } else {
      buttonText = exclude ? `Excluyendo ${selected.length}` : `${selected.length} selec.`;
    }
  }

  const filterId = label.toLowerCase().replace(/\s+/g, '-');

  return (
    <div className="relative" ref={containerRef} data-testid={`multi-select-${filterId}`}>
      <label className="text-[10px] text-gray-400 uppercase font-black tracking-wider block mb-1">
        {label}
      </label>

      <button
        type="button"
        data-testid={`filter-btn-${filterId}`}
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full flex items-center justify-between text-left px-3 py-2 bg-white border rounded-lg shadow-sm text-xs transition-colors hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 ${
          selected.length > 0
            ? 'border-indigo-300 text-indigo-700 font-bold bg-indigo-50/10'
            : 'border-gray-200 text-gray-700'
        }`}
      >
        <span className="truncate flex items-center gap-1">
          {selected.length > 0 && (
            <Filter size={12} className={exclude ? 'text-orange-500 animate-pulse' : 'text-indigo-500'} />
          )}
          {buttonText}
        </span>
        {isOpen ? <ChevronUp size={14} className="text-gray-400" /> : <ChevronDown size={14} className="text-gray-400" />}
      </button>

      {isOpen && (
        <div className="absolute z-50 mt-1 w-full bg-white rounded-xl shadow-xl border border-gray-100 p-3 space-y-3 min-w-[200px] max-h-72 overflow-y-auto animate-in fade-in slide-in-from-top-1 duration-100">
          {/* Header Actions */}
          <div className="flex items-center justify-between pb-2 border-b border-gray-50">
            <span className="text-[10px] font-black text-gray-400 uppercase tracking-wider">
              Opciones
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleSelectAll}
                className="text-[10px] font-black text-indigo-600 hover:text-indigo-800 uppercase"
              >
                Todos
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                className="text-[10px] font-black text-gray-400 hover:text-gray-600 uppercase"
              >
                Limpiar
              </button>
            </div>
          </div>

          {/* Exclusion Mode Toggle */}
          <div className="p-2 bg-gray-50 rounded-lg space-y-1">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={exclude}
                onChange={e => onExcludeChange(e.target.checked)}
                className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 h-4 w-4"
              />
              <span className="text-xs font-bold text-gray-700">Modo Exclusión</span>
            </label>
            <p className="text-[9px] text-gray-400 leading-normal">
              {exclude 
                ? "Excluir los elementos seleccionados de los resultados de búsqueda." 
                : "Mostrar únicamente los elementos que coincidan con la selección."}
            </p>
          </div>

          {/* Options List */}
          <div className="space-y-1 overflow-y-auto max-h-40 pr-1">
            {options.length === 0 ? (
              <div className="text-center py-2 text-xs text-gray-400 font-medium">
                Sin opciones disponibles
              </div>
            ) : (
              options.map(option => {
                const isChecked = selected.includes(option.value);
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => handleToggleOption(option.value)}
                    className={`w-full flex items-center justify-between text-left px-2 py-1.5 rounded-lg text-xs transition-colors ${
                      isChecked
                        ? 'bg-indigo-50 text-indigo-700 font-semibold'
                        : 'text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    <span className="truncate">{option.label}</span>
                    {isChecked ? (
                      <Check size={14} className="text-indigo-600 shrink-0" />
                    ) : (
                      <div className="h-4.5 w-4.5 rounded border border-gray-300 shrink-0" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
