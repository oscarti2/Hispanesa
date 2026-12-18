import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Plus, X, Trash2, Edit2, Settings2, Check, ChevronDown, Search, Filter } from 'lucide-react';
import { ReportIndicator, Appraisal, IndicatorFilterRule } from '../types';
import { DEFAULT_FIELDS } from './ReportCustomizer';
import { formatoMiles } from '../lib/formato';
import { REPORT_NUMERIC_KEYS, parseReportNumber } from '../utils/reportNumbers';

interface IndicatorProps {
  indicators: ReportIndicator[];
  data: any[]; // The filtered data rows
  allData: any[]; // All rows before filtering
  onUpdate: (newIndicators: ReportIndicator[]) => void;
  getFieldValue: (key: string, a: Appraisal) => any;
  availableFields?: { key: string; label: string; [k: string]: any }[];
  allowEdit?: boolean;
}

const COLORS = [
  { id: 'blue', name: 'Azul', hex: 'bg-blue-500', text: 'text-blue-500', border: 'border-l-blue-500' },
  { id: 'green', name: 'Verde', hex: 'bg-green-500', text: 'text-green-500', border: 'border-l-green-500' },
  { id: 'indigo', name: 'Índigo', hex: 'bg-indigo-500', text: 'text-indigo-500', border: 'border-l-indigo-500' },
  { id: 'amber', name: 'Ámbar', hex: 'bg-amber-500', text: 'text-amber-500', border: 'border-l-amber-500' },
  { id: 'red', name: 'Rojo', hex: 'bg-red-500', text: 'text-red-500', border: 'border-l-red-500' },
  { id: 'purple', name: 'Púrpura', hex: 'bg-purple-500', text: 'text-purple-500', border: 'border-l-purple-500' },
  { id: 'emerald', name: 'Esmeralda', hex: 'bg-emerald-500', text: 'text-emerald-500', border: 'border-l-emerald-500' },
];

export const defaultIndicators: ReportIndicator[] = [
  { id: 'ind-total', label: 'Vehículos', field: '_all', aggregation: 'count', color: 'blue' },
  { 
    id: 'ind-compras', 
    label: 'Compras', 
    field: 'filter_status', 
    aggregation: 'count', 
    color: 'emerald',
    staticFilters: [
      { id: 'rule-compras-status', field: 'filter_status', operator: 'in', value: 'Comprado, Vendido' }
    ]
  },
  { 
    id: 'ind-avg-compra', 
    label: 'Media Compra', 
    field: 'precio_compra_entrada', 
    aggregation: 'avg', 
    color: 'indigo',
    staticFilters: [
      { id: 'rule-avg-status', field: 'filter_status', operator: 'in', value: 'Comprado, Vendido' }
    ]
  },
  { id: 'ind-avg-offer', label: 'Media Oferta', field: 'final_offer', aggregation: 'avg', color: 'amber' }
];

export const calculateIndicatorValue = (
  ind: ReportIndicator,
  data: any[],
  allData: any[],
  getFieldValue: (k: string, a: any) => any
): number => {
  let targetData = ind.isStatic ? allData : data;

  if (ind.staticFilters && ind.staticFilters.length > 0) {
    targetData = targetData.filter(a => {
      return ind.staticFilters!.every(rule => {
        const val = getFieldValue(rule.field, a);
        const normalizeStr = (s: any) =>
          String(s ?? '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .trim();

        const normVal = normalizeStr(val);
        const normRuleVal = normalizeStr(rule.value);

        let numVal: number | null = null;
        let dateVal: Date | null = null;
        let ruleDateVal: Date | null = null;

        if (typeof val === 'number') {
          numVal = val;
        } else if (typeof val === 'string') {
          const parsed = parseReportNumber(val) ?? NaN;
          if (!isNaN(parsed)) numVal = parsed;
          const d = new Date(val);
          if (!isNaN(d.getTime())) dateVal = d;
        }

        const ruleNumVal = parseReportNumber(rule.value) ?? NaN;
        const rd = new Date(String(rule.value || ''));
        if (!isNaN(rd.getTime())) ruleDateVal = rd;

        const isCarTypeField = rule.field === 'car_type' || rule.field === 'filter_car_type';
        const isStatusField = rule.field === 'status' || rule.field === 'filter_status';

        // Helper to check match for a single car_type value token
        const matchCarTypeToken = (token: string): boolean => {
          const t = normalizeStr(token);
          if (t === 'renting' || t === 'renting_gmail') {
            return a.car_type === 'RENTING' || a.source === 'renting_gmail' || normVal === 'renting';
          }
          if (t === 'stock' || t === 'ald') {
            return a.car_type === 'ALD' || normVal === 'stock';
          }
          if (t === 'compra' || t === 'comprado') {
            return (
              a.car_type === 'COMPRA' ||
              a.car_type === 'DEMO' ||
              a.car_type === 'COMPRA_EXTERNA' ||
              a.bought === true ||
              a.status === 'comprado' ||
              normVal === 'compra'
            );
          }
          if (t === 'tasacion' || t === 'tasaciones') {
            return normVal === 'tasacion' || a.car_type === 'TASACION';
          }
          return normVal === t;
        };

        let match = false;

        switch (rule.operator) {
          case 'equals': {
            if (isCarTypeField) {
              match = matchCarTypeToken(normRuleVal);
            } else {
              match =
                normVal === normRuleVal ||
                (dateVal !== null &&
                  ruleDateVal !== null &&
                  dateVal.toISOString().split('T')[0] === ruleDateVal.toISOString().split('T')[0]);
            }
            break;
          }
          case 'not_equals': {
            if (isCarTypeField) {
              match = !matchCarTypeToken(normRuleVal);
            } else {
              match =
                normVal !== normRuleVal &&
                (dateVal === null ||
                  ruleDateVal === null ||
                  dateVal.toISOString().split('T')[0] !== ruleDateVal.toISOString().split('T')[0]);
            }
            break;
          }
          case 'contains': {
            match = normVal.includes(normRuleVal);
            break;
          }
          case 'not_contains': {
            match = !normVal.includes(normRuleVal);
            break;
          }
          case 'gt': {
            if (dateVal && ruleDateVal) match = dateVal > ruleDateVal;
            else match = numVal !== null && !isNaN(ruleNumVal) && numVal > ruleNumVal;
            break;
          }
          case 'lt': {
            if (dateVal && ruleDateVal) match = dateVal < ruleDateVal;
            else match = numVal !== null && !isNaN(ruleNumVal) && numVal < ruleNumVal;
            break;
          }
          case 'gte': {
            if (dateVal && ruleDateVal) match = dateVal >= ruleDateVal;
            else match = numVal !== null && !isNaN(ruleNumVal) && numVal >= ruleNumVal;
            break;
          }
          case 'lte': {
            if (dateVal && ruleDateVal) match = dateVal <= ruleDateVal;
            else match = numVal !== null && !isNaN(ruleNumVal) && numVal <= ruleNumVal;
            break;
          }
          case 'in': {
            const list = normRuleVal.split(',').map(s => s.trim()).filter(Boolean);
            if (list.length === 0) {
              match = true;
            } else if (isCarTypeField) {
              match = list.some(item => matchCarTypeToken(item));
            } else {
              match = list.includes(normVal);
            }
            break;
          }
          case 'not_in': {
            const list = normRuleVal.split(',').map(s => s.trim()).filter(Boolean);
            if (list.length === 0) {
              match = true;
            } else if (isCarTypeField) {
              match = !list.some(item => matchCarTypeToken(item));
            } else {
              match = !list.includes(normVal);
            }
            break;
          }
          default:
            match = true;
        }

        if (rule.exclude) {
          match = !match;
        }

        return match;
      });
    });
  }

  if (ind.aggregation === 'count') {
    if (ind.field === '_all') return targetData.length;
    return targetData.filter(a => {
      const val = getFieldValue(ind.field, a);
      return val !== null && val !== undefined && val !== '';
    }).length;
  }

  const numericValues = targetData.map(a => {
    let val = getFieldValue(ind.field, a);
    if (typeof val === 'string') val = parseReportNumber(val);
    return typeof val === 'number' && !isNaN(val) ? val : null;
  }).filter(v => v !== null) as number[];

  if (numericValues.length === 0) return 0;

  switch (ind.aggregation) {
    case 'sum':
      return numericValues.reduce((a, b) => a + b, 0);
    case 'avg':
      return Math.round(numericValues.reduce((a, b) => a + b, 0) / numericValues.length);
    case 'min':
      return Math.min(...numericValues);
    case 'max':
      return Math.max(...numericValues);
    default:
      return 0;
  }
};

export const formatIndicatorDisplay = (ind: ReportIndicator, val: number): string => {
  if (ind.aggregation === 'count') return val.toString();

  const formatted = formatoMiles(val);

  if (ind.suffix) return formatted + ' ' + ind.suffix;

  // Smart fallback if no custom suffix is defined
  const isMoney = ['precio', 'pvp', 'oferta', 'descuento', 'gastos', 'danos', 'offer', 'compra'].some(kw => ind.field.includes(kw));
  const isKm = ind.field === 'km';

  if (isMoney) return formatted + ' €';
  if (isKm) return formatted + ' km';
  return formatted;
};

export function ReportIndicatorsList({ indicators, data, allData, onUpdate, getFieldValue, availableFields, allowEdit = true }: IndicatorProps) {
  const [showConfig, setShowConfig] = useState(false);

  const calculateIndicator = (ind: ReportIndicator) => {
    return calculateIndicatorValue(ind, data, allData, getFieldValue);
  };

  const formatValue = (ind: ReportIndicator, val: number) => {
    return formatIndicatorDisplay(ind, val);
  };

  return (
    <>
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Indicadores</h3>
        {allowEdit && (
          <button 
            onClick={() => setShowConfig(true)}
            className="text-[10px] flex items-center gap-1 font-bold bg-white border border-gray-200 px-2 py-1 rounded-md text-gray-600 hover:bg-gray-50 transition-colors"
          >
            <Settings2 size={12} />
            Configurar Indicadores
          </button>
        )}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {indicators.map(ind => {
          const val = calculateIndicator(ind);
          const colorCfg = COLORS.find(c => c.id === ind.color) || COLORS[0];
          return (
            <div key={ind.id} className={`card border-l-4 ${colorCfg.border} hover:shadow-md transition-all`}>
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-[10px] text-gray-400 uppercase font-bold tracking-wider">{ind.label}</p>
                  <h3 className="text-2xl font-bold text-gray-700">{formatValue(ind, val)}</h3>
                </div>
              </div>
            </div>
          );
        })}
        {indicators.length === 0 && (
          <div className="col-span-full p-4 border border-dashed border-gray-300 rounded-xl text-center text-gray-500 text-xs font-medium">
            No hay indicadores configurados.
          </div>
        )}
      </div>

      {showConfig && (
        <IndicatorConfigModal 
          indicators={indicators} 
          data={data}
          allData={allData}
          getFieldValue={getFieldValue}
          availableFields={availableFields}
          onSave={(newInds) => {
            onUpdate(newInds);
            setShowConfig(false);
          }}
          onClose={() => setShowConfig(false)}
        />
      )}
    </>
  );
}

interface MultiSelectRuleValueProps {
  options: string[];
  value: string;
  exclude?: boolean;
  onChangeValue: (value: string) => void;
  onToggleExclude: (exclude: boolean) => void;
}

function MultiSelectRuleValue({
  options,
  value,
  exclude = false,
  onChangeValue,
  onToggleExclude
}: MultiSelectRuleValueProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedValues = useMemo(() => {
    if (!value) return [];
    return value.split(',').map(s => s.trim()).filter(Boolean);
  }, [value]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isOpen]);

  const filteredOptions = useMemo(() => {
    if (!search.trim()) return options;
    const s = search.toLowerCase();
    return options.filter(opt => opt.toLowerCase().includes(s));
  }, [options, search]);

  const toggleOption = (opt: string) => {
    let next: string[];
    // Case-insensitive match check
    const existingIndex = selectedValues.findIndex(v => v.toLowerCase() === opt.toLowerCase());
    if (existingIndex >= 0) {
      next = selectedValues.filter((_, idx) => idx !== existingIndex);
    } else {
      next = [...selectedValues, opt];
    }
    onChangeValue(next.join(', '));
  };

  const isOptionSelected = (opt: string) => {
    return selectedValues.some(v => v.toLowerCase() === opt.toLowerCase());
  };

  const selectAll = () => {
    const union = Array.from(new Set([...selectedValues, ...filteredOptions]));
    onChangeValue(union.join(', '));
  };

  const clearAll = () => {
    onChangeValue('');
  };

  const removeTag = (opt: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = selectedValues.filter(v => v.toLowerCase() !== opt.toLowerCase());
    onChangeValue(next.join(', '));
  };

  return (
    <div className="relative flex-1 min-w-[170px]" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full flex items-center justify-between gap-1.5 text-xs p-1.5 rounded-lg border text-left transition-all ${
          exclude
            ? 'bg-orange-50/80 border-orange-300 text-orange-950 ring-1 ring-orange-200'
            : selectedValues.length > 0
            ? 'bg-indigo-50/70 border-indigo-200 text-indigo-950'
            : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
        }`}
      >
        <span className="truncate font-medium flex items-center gap-1">
          {exclude && (
            <span className="text-[10px] font-bold uppercase text-orange-700 px-1 py-0.2 bg-orange-100/90 rounded">
              Excluir
            </span>
          )}
          {selectedValues.length === 0 ? (
            <span className="text-gray-400 font-normal">-- Seleccionar ({options.length}) --</span>
          ) : selectedValues.length === 1 ? (
            <span>{selectedValues[0]}</span>
          ) : (
            <span>{selectedValues.length} seleccionados</span>
          )}
        </span>
        <ChevronDown size={14} className={`text-gray-400 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {/* Selected tags chip preview */}
      {selectedValues.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-1">
          {selectedValues.map(item => (
            <span
              key={item}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold shadow-2xs ${
                exclude
                  ? 'bg-orange-100 text-orange-900 border border-orange-200'
                  : 'bg-indigo-100 text-indigo-900 border border-indigo-200'
              }`}
            >
              <span className="truncate max-w-[130px]">{item}</span>
              <button
                type="button"
                onClick={(e) => removeTag(item, e)}
                className="hover:text-red-600 rounded-full"
                title="Quitar opción"
              >
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}

      {isOpen && (
        <div className="absolute z-50 mt-1 left-0 min-w-[240px] max-w-xs bg-white rounded-xl shadow-2xl border border-gray-200 p-2.5 text-xs animate-in fade-in zoom-in-95 duration-100">
          <div className="space-y-2 mb-2 pb-2 border-b border-gray-100">
            {options.length > 5 && (
              <div className="relative">
                <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="Filtrar opciones..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-7 pr-2 py-1 text-xs bg-gray-50 border border-gray-200 rounded-md outline-none focus:bg-white focus:border-indigo-400"
                  autoFocus
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={selectAll}
                  className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 hover:underline px-1 py-0.5"
                >
                  Todos
                </button>
                <span className="text-gray-300">•</span>
                <button
                  type="button"
                  onClick={clearAll}
                  className="text-[11px] font-semibold text-gray-500 hover:text-gray-700 hover:underline px-1 py-0.5"
                >
                  Limpiar
                </button>
              </div>

              <label className="flex items-center gap-1 cursor-pointer select-none bg-orange-50 hover:bg-orange-100/70 border border-orange-200 text-orange-800 px-2 py-0.5 rounded text-[11px] font-bold transition-colors">
                <input
                  type="checkbox"
                  checked={exclude}
                  onChange={(e) => onToggleExclude(e.target.checked)}
                  className="rounded text-orange-600 focus:ring-orange-500 w-3.5 h-3.5"
                />
                <span>Modo Exclusión</span>
              </label>
            </div>
          </div>

          <div className="max-h-48 overflow-y-auto space-y-0.5 pr-1">
            {filteredOptions.length === 0 ? (
              <div className="py-3 text-center text-gray-400 text-xs italic">
                No hay opciones disponibles
              </div>
            ) : (
              filteredOptions.map(opt => {
                const isChecked = isOptionSelected(opt);
                return (
                  <label
                    key={opt}
                    onClick={() => toggleOption(opt)}
                    className={`flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer select-none transition-colors ${
                      isChecked
                        ? exclude
                          ? 'bg-orange-50 text-orange-900 font-medium'
                          : 'bg-indigo-50 text-indigo-900 font-medium'
                        : 'hover:bg-gray-50 text-gray-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => {}} // handled by click on label
                      className={`rounded w-3.5 h-3.5 ${
                        exclude
                          ? 'text-orange-600 focus:ring-orange-400'
                          : 'text-indigo-600 focus:ring-indigo-400'
                      }`}
                    />
                    <span className="truncate flex-1">{opt}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface SingleSelectRuleValueProps {
  options: string[];
  value: string;
  onChangeValue: (value: string) => void;
}

function SingleSelectRuleValue({
  options,
  value,
  onChangeValue
}: SingleSelectRuleValueProps) {
  // Case-insensitive match from options
  const matchedValue = options.find(o => o.toLowerCase() === (value || '').toLowerCase()) || value;

  return (
    <select
      value={matchedValue}
      onChange={(e) => onChangeValue(e.target.value)}
      className="text-xs p-1.5 border border-gray-200 rounded-lg outline-none flex-1 min-w-[140px] bg-white font-medium focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red"
    >
      <option value="">-- Seleccionar ({options.length}) --</option>
      {options.map(opt => (
        <option key={opt} value={opt}>{opt}</option>
      ))}
      {value && !options.some(o => o.toLowerCase() === value.toLowerCase()) && (
        <option value={value}>{value}</option>
      )}
    </select>
  );
}

function IndicatorConfigModal({
  indicators,
  data = [],
  allData,
  getFieldValue,
  availableFields,
  onSave,
  onClose
}: {
  indicators: ReportIndicator[];
  data?: any[];
  allData: any[];
  getFieldValue: (k: string, a: any) => any;
  availableFields?: { key: string; label: string; [k: string]: any }[];
  onSave: (inds: ReportIndicator[]) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState<ReportIndicator[]>(JSON.parse(JSON.stringify(indicators)));

  const sortedDefaultFields = useMemo(() => {
    const base = availableFields && availableFields.length > 0 ? availableFields : DEFAULT_FIELDS;
    return [...base].sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));
  }, [availableFields]);

  const numericFields = useMemo(() => {
    return sortedDefaultFields.filter(f =>
      REPORT_NUMERIC_KEYS.has(f.key) ||
      ['precio', 'pvp', 'oferta', 'km', 'cuota', 'gastos', 'descuento', 'danos', 'garantia', 'cv', 'engine_cc', 'reconditioning', 'other_expenses', 'final_offer', 'doors', 'seats', 'margen', 'iva', 'dias_'].some(
        kw => f.key.includes(kw) || f.label.toLowerCase().includes(kw)
      )
    );
  }, [sortedDefaultFields]);

  const handleAdd = () => {
    setEditing([
      ...editing,
      {
        id: `ind-${Date.now()}`,
        label: 'Nuevo Indicador',
        field: '_all',
        aggregation: 'count',
        color: 'blue',
        isStatic: false
      }
    ]);
  };

  const handleRemove = (id: string) => {
    setEditing(editing.filter(i => i.id !== id));
  };

  const handleUpdate = (id: string, updates: Partial<ReportIndicator>) => {
    setEditing(editing.map(i => (i.id === id ? { ...i, ...updates } : i)));
  };

  const handleAddRule = (indId: string) => {
    setEditing(
      editing.map(i => {
        if (i.id === indId) {
          const currentRules = i.staticFilters || [];
          return {
            ...i,
            staticFilters: [
              ...currentRules,
              {
                id: `rule-${Date.now()}`,
                field: 'filter_car_type',
                operator: 'equals',
                value: 'Renting',
                exclude: false
              }
            ]
          };
        }
        return i;
      })
    );
  };

  const getFieldType = (key: string): 'date' | 'number' | 'select' => {
    if (
      ['created_at', 'vn_delivery_date', 'fecha_entrada_instalacion', 'fecha_pago', 'updated_at', 'fecha_entrada', 'fecha_factura_venta', 'reg_date', 'itv_date', 'reservation_date'].some(
        kw => key.includes(kw)
      )
    ) {
      return 'date';
    }
    if (
      [
        'precio',
        'pvp',
        'oferta',
        'km',
        'cuotas',
        'gastos',
        'descuento',
        'danos',
        'garantia',
        'cv',
        'engine_cc',
        'reconditioning',
        'other_expenses',
        'final_offer',
        'doors',
        'seats'
      ].some(kw => key.includes(kw))
    ) {
      return 'number';
    }
    return 'select';
  };

  const getValidOperators = (type: 'date' | 'number' | 'select') => {
    if (type === 'number' || type === 'date') {
      return [
        { value: 'equals', label: 'Igual a (=)' },
        { value: 'not_equals', label: 'Distinto a (!=)' },
        { value: 'gt', label: 'Mayor que (>)' },
        { value: 'lt', label: 'Menor que (<)' },
        { value: 'gte', label: 'Mayor o igual (>=)' },
        { value: 'lte', label: 'Menor o igual (<=)' }
      ];
    }
    return [
      { value: 'equals', label: 'Es exactamente' },
      { value: 'not_equals', label: 'Distinto a (Excluir)' },
      { value: 'in', label: 'En lista (seleccionar varios)' },
      { value: 'not_in', label: 'No en lista (excluir varios)' },
      { value: 'contains', label: 'Contiene texto' },
      { value: 'not_contains', label: 'No contiene texto' }
    ];
  };

  const getUniqueValuesForField = (fieldKey: string): string[] => {
    if (fieldKey === 'filter_car_type' || fieldKey === 'car_type') {
      const set = new Set<string>(['Compra', 'Renting', 'Stock', 'Tasación']);
      allData.forEach(a => {
        const v = getFieldValue(fieldKey, a);
        if (v) set.add(v);
      });
      return Array.from(set).sort();
    }
    if (fieldKey === 'filter_status' || fieldKey === 'status') {
      const set = new Set<string>(['Comprado', 'Pendiente', 'Renting', 'Stock', 'Tasado', 'Vendido']);
      allData.forEach(a => {
        const v = getFieldValue(fieldKey, a);
        if (v) set.add(v);
      });
      return Array.from(set).sort();
    }
    if (['has_iva', 'tested', 'publish_in_portals', 'bought'].includes(fieldKey)) {
      return ['SÍ', 'NO'];
    }
    if (fieldKey === 'vehicle_condition') {
      return ['Nuevo', 'Ocasión'];
    }
    const raw = allData
      .map(a => getFieldValue(fieldKey, a))
      .filter(v => v !== null && v !== undefined && v !== '');
    return Array.from(new Set(raw)).map(String).sort();
  };

  const handleUpdateRule = (indId: string, ruleId: string, updates: Partial<IndicatorFilterRule>) => {
    setEditing(
      editing.map(i => {
        if (i.id === indId && i.staticFilters) {
          return {
            ...i,
            staticFilters: i.staticFilters.map(r => {
              if (r.id === ruleId) {
                const updatedRule = { ...r, ...updates };
                if (updates.field) {
                  const newType = getFieldType(updates.field);
                  const validOps = getValidOperators(newType).map(op => op.value);
                  if (!validOps.includes(updatedRule.operator)) {
                    updatedRule.operator = validOps[0] as any;
                  }
                  // Reset value to first available option or empty
                  const newOptions = getUniqueValuesForField(updates.field);
                  if (newOptions.length > 0) {
                    updatedRule.value = newOptions[0];
                  } else {
                    updatedRule.value = '';
                  }
                }
                return updatedRule;
              }
              return r;
            })
          };
        }
        return i;
      })
    );
  };

  const handleRemoveRule = (indId: string, ruleId: string) => {
    setEditing(
      editing.map(i => {
        if (i.id === indId && i.staticFilters) {
          return {
            ...i,
            staticFilters: i.staticFilters.filter(r => r.id !== ruleId)
          };
        }
        return i;
      })
    );
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between p-4 border-b border-gray-100 bg-gray-50/50">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-toyota-red/10 text-toyota-red rounded-lg">
              <Settings2 size={18} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-gray-800">Configuración de Indicadores</h2>
              <p className="text-[10px] text-gray-400">
                Personaliza las tarjetas superiores y las reglas de filtrado estático.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-gray-400 hover:text-gray-600 rounded-lg">
            <X size={18} />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 flex-1">
          {editing.map(ind => (
            <div
              key={ind.id}
              className="p-4 border border-gray-200 rounded-xl relative flex flex-col md:flex-row gap-4 items-start bg-gray-50/30"
            >
              <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-4 w-full">
                <div>
                  <label className="text-[10px] text-gray-500 uppercase font-bold mb-1 block">Etiqueta</label>
                  <input
                    type="text"
                    value={ind.label}
                    onChange={e => handleUpdate(ind.id, { label: e.target.value })}
                    className="w-full text-xs p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-toyota-red/20 outline-none bg-white font-medium"
                  />
                </div>

                <div>
                  <label className="text-[10px] text-gray-500 uppercase font-bold mb-1 block">Operación</label>
                  <select
                    value={ind.aggregation}
                    onChange={e => handleUpdate(ind.id, { aggregation: e.target.value as any })}
                    className="w-full text-xs p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-toyota-red/20 outline-none bg-white font-medium"
                  >
                    <option value="count">Recuento (Count)</option>
                    <option value="sum">Suma (Sum)</option>
                    <option value="avg">Media (Avg)</option>
                    <option value="min">Mínimo (Min)</option>
                    <option value="max">Máximo (Max)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] text-gray-500 uppercase font-bold mb-1 block">Campo de Datos</label>
                  <select
                    value={ind.field}
                    onChange={e => handleUpdate(ind.id, { field: e.target.value })}
                    className="w-full text-xs p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-toyota-red/20 outline-none bg-white font-medium"
                  >
                    {ind.aggregation === 'count' && <option value="_all">Todos los Registros</option>}
                    <optgroup label="Campos Disponibles">
                      {(ind.aggregation === 'count' ? sortedDefaultFields : numericFields).map(f => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] text-gray-500 uppercase font-bold mb-1 block">Sufijo / Unidad</label>
                  <input
                    type="text"
                    placeholder="Ej. €, km, meses..."
                    value={ind.suffix || ''}
                    onChange={e => handleUpdate(ind.id, { suffix: e.target.value })}
                    className="w-full text-xs p-2 border border-gray-200 rounded-lg focus:ring-2 focus:ring-toyota-red/20 outline-none bg-white font-medium"
                  />
                </div>

                <div className="flex items-center gap-2 mt-4">
                  <input
                    type="checkbox"
                    id={`static-${ind.id}`}
                    checked={ind.isStatic || false}
                    onChange={e => handleUpdate(ind.id, { isStatic: e.target.checked })}
                    className="w-3.5 h-3.5 text-toyota-red rounded border-gray-300 focus:ring-toyota-red cursor-pointer"
                  />
                  <label
                    htmlFor={`static-${ind.id}`}
                    className="text-[10px] text-gray-600 font-bold uppercase cursor-pointer select-none"
                  >
                    Estático (Ignorar filtros globales)
                  </label>
                </div>

                {ind.isStatic && (
                  <div className="col-span-full mt-2 p-3 bg-white border border-gray-200 rounded-xl space-y-3 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold text-gray-700 uppercase tracking-wide">
                          Reglas del Indicador Estático
                        </span>
                        <span className="text-[10px] text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded font-medium">
                          {ind.staticFilters?.length || 0} reglas
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddRule(ind.id)}
                        className="text-[11px] text-toyota-red font-bold flex items-center gap-1 hover:underline px-2 py-0.5 rounded bg-red-50 hover:bg-red-100 transition-colors"
                      >
                        <Plus size={13} /> Añadir Regla
                      </button>
                    </div>

                    {(!ind.staticFilters || ind.staticFilters.length === 0) && (
                      <p className="text-[11px] text-gray-400 italic bg-gray-50 p-2.5 rounded-lg border border-dashed border-gray-200 text-center">
                        No hay reglas activas. El indicador calculará sobre todos los registros sin restricciones.
                      </p>
                    )}

                    {ind.staticFilters &&
                      ind.staticFilters.map(rule => {
                        const fType = getFieldType(rule.field);
                        const validOps = getValidOperators(fType);
                        const uniqueValues = getUniqueValuesForField(rule.field);

                        return (
                          <div
                            key={rule.id}
                            className="flex flex-wrap gap-2 items-center bg-gray-50/70 p-2.5 rounded-xl border border-gray-200/80"
                          >
                            {/* Field Selector */}
                            <select
                              value={rule.field}
                              onChange={e => handleUpdateRule(ind.id, rule.id, { field: e.target.value })}
                              className="text-xs p-1.5 border border-gray-200 rounded-lg outline-none flex-1 min-w-[130px] bg-white font-medium focus:ring-2 focus:ring-toyota-red/20"
                            >
                              {sortedDefaultFields.map(f => (
                                <option key={f.key} value={f.key}>
                                  {f.label}
                                </option>
                              ))}
                            </select>

                            {/* Operator Selector */}
                            <select
                              value={rule.operator}
                              onChange={e =>
                                handleUpdateRule(ind.id, rule.id, { operator: e.target.value as any })
                              }
                              className="text-xs p-1.5 border border-gray-200 rounded-lg outline-none min-w-[130px] bg-white font-medium focus:ring-2 focus:ring-toyota-red/20"
                            >
                              {validOps.map(op => (
                                <option key={op.value} value={op.value}>
                                  {op.label}
                                </option>
                              ))}
                            </select>

                            {/* Exclusion Mode Toggle Button */}
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateRule(ind.id, rule.id, { exclude: !rule.exclude })
                              }
                              className={`px-2 py-1 text-[11px] rounded-lg border font-bold flex items-center gap-1 transition-all ${
                                rule.exclude
                                  ? 'bg-orange-50 text-orange-700 border-orange-300 ring-1 ring-orange-200'
                                  : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-100 hover:text-gray-700'
                              }`}
                              title={
                                rule.exclude
                                  ? 'Modo exclusión activo: se excluirán los vehículos que coincidan con la regla'
                                  : 'Activar modo exclusión para esta regla'
                              }
                            >
                              <Filter
                                size={11}
                                className={rule.exclude ? 'text-orange-500' : 'text-gray-400'}
                              />
                              {rule.exclude ? 'Excluyendo' : 'Excluir'}
                            </button>

                            {/* Value input / dropdown based on operator & field type */}
                            {fType === 'date' ? (
                              <input
                                type="date"
                                value={rule.value}
                                onChange={e =>
                                  handleUpdateRule(ind.id, rule.id, { value: e.target.value })
                                }
                                className="text-xs p-1.5 border border-gray-200 rounded-lg outline-none flex-1 min-w-[130px] bg-white font-medium"
                              />
                            ) : rule.operator === 'in' || rule.operator === 'not_in' ? (
                              <MultiSelectRuleValue
                                options={uniqueValues}
                                value={rule.value}
                                exclude={rule.exclude || rule.operator === 'not_in'}
                                onChangeValue={val =>
                                  handleUpdateRule(ind.id, rule.id, { value: val })
                                }
                                onToggleExclude={ex =>
                                  handleUpdateRule(ind.id, rule.id, { exclude: ex })
                                }
                              />
                            ) : (rule.operator === 'equals' || rule.operator === 'not_equals') &&
                              uniqueValues.length > 0 ? (
                              <SingleSelectRuleValue
                                options={uniqueValues}
                                value={rule.value}
                                onChangeValue={val =>
                                  handleUpdateRule(ind.id, rule.id, { value: val })
                                }
                              />
                            ) : fType === 'number' ? (
                              <input
                                type="number"
                                step="any"
                                placeholder="Valor numérico..."
                                value={rule.value}
                                onChange={e =>
                                  handleUpdateRule(ind.id, rule.id, { value: e.target.value })
                                }
                                className="text-xs p-1.5 border border-gray-200 rounded-lg outline-none flex-1 min-w-[130px] bg-white font-medium"
                              />
                            ) : (
                              <input
                                type="text"
                                placeholder="Valor a filtrar..."
                                value={rule.value}
                                onChange={e =>
                                  handleUpdateRule(ind.id, rule.id, { value: e.target.value })
                                }
                                className="text-xs p-1.5 border border-gray-200 rounded-lg outline-none flex-1 min-w-[130px] bg-white font-medium"
                              />
                            )}

                            {/* Remove rule button */}
                            <button
                              type="button"
                              onClick={() => handleRemoveRule(ind.id, rule.id)}
                              className="text-gray-400 hover:text-red-500 p-1.5 rounded-lg hover:bg-red-50 transition-colors ml-auto"
                              title="Eliminar regla"
                            >
                              <X size={15} />
                            </button>
                          </div>
                        );
                      })}
                  </div>
                )}

                <div>
                  <label className="text-[10px] text-gray-500 uppercase font-bold mb-1 block">Color</label>
                  <div className="flex gap-2 items-center">
                    {COLORS.map(c => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleUpdate(ind.id, { color: c.id })}
                        className={`w-6 h-6 rounded-full ${c.hex} flex items-center justify-center transition-transform hover:scale-110 ${
                          ind.color === c.id ? 'ring-2 ring-offset-2 ring-gray-400 scale-110' : ''
                        }`}
                        title={c.name}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleRemove(ind.id)}
                className="absolute top-2 right-2 p-1.5 bg-red-50 text-red-500 rounded-lg hover:bg-red-100 transition-colors md:relative md:top-0 md:right-0 md:mt-6"
                title="Eliminar Indicador"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}

          <button
            type="button"
            onClick={handleAdd}
            className="w-full py-3 border-2 border-dashed border-gray-300 rounded-xl text-gray-500 text-xs font-bold hover:bg-gray-50 hover:border-gray-400 transition-colors flex items-center justify-center gap-2"
          >
            <Plus size={14} />
            Añadir Nuevo Indicador
          </button>
        </div>

        <div className="p-4 border-t border-gray-100 flex justify-end gap-2 bg-white">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-gray-600 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onSave(editing)}
            className="px-4 py-2 text-xs font-bold text-white bg-toyota-red rounded-lg hover:bg-red-700 transition-colors flex items-center gap-2 shadow-sm"
          >
            <Check size={14} />
            Guardar Indicadores
          </button>
        </div>
      </div>
    </div>
  );
}
