import React, { useMemo, useState } from 'react';
import {
  BatteryCharging,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileSpreadsheet,
  Fuel,
  Gauge,
  ListChecks,
  Ruler,
  Search,
  Sparkles,
  Square,
  Tag,
} from 'lucide-react';
import {
  formatJatoSummaryForArgument,
  hasJatoElectricData,
  inferJatoEcoSticker,
  normalizeJatoLookupText,
  type JatoEnrichmentData,
  type JatoSpecsData,
} from '../lib/jato';

export interface JatoTechSheetProps {
  jatoId?: string;
  jatoData?: JatoEnrichmentData | null;
  jatoSpecs?: JatoSpecsData | null;
  selectedOptionIds?: string[];
  isEditing?: boolean;
  onToggleOption?: (optionId: string) => void;
  onInsertIntoArgument?: (summaryText: string) => void;
}

const fmtValue = (val: unknown, suffix = ''): string => {
  if (val === undefined || val === null || String(val).trim() === '') return '—';
  return `${String(val).trim()}${suffix}`;
};

const fmtEur = (val: unknown): string => {
  if (val === undefined || val === null || val === '') return '—';
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return '—';
  return `${Math.round(n).toLocaleString('es-ES')} €`;
};

const SpecRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="flex items-baseline justify-between gap-2 py-1 border-b border-slate-100 last:border-b-0 text-xs">
    <span className="text-slate-500">{label}</span>
    <span className="font-semibold text-slate-800 text-right">{value}</span>
  </div>
);

export const JatoTechSheet: React.FC<JatoTechSheetProps> = ({
  jatoId,
  jatoData,
  jatoSpecs,
  selectedOptionIds = [],
  isEditing = false,
  onToggleOption,
  onInsertIntoArgument,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'specs' | 'standard' | 'options'>('specs');
  const [searchQuery, setSearchQuery] = useState('');
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({});

  const standardCategories = jatoSpecs?.standard ?? [];
  const optionCategories = jatoSpecs?.options ?? [];

  const totalStandardItems = useMemo(
    () => standardCategories.reduce((sum, cat) => sum + cat.items.length, 0),
    [standardCategories]
  );

  const totalOptionItems = useMemo(
    () => optionCategories.reduce((sum, cat) => sum + cat.items.length, 0),
    [optionCategories]
  );

  const filteredStandard = useMemo(() => {
    const q = normalizeJatoLookupText(searchQuery);
    if (!q) return standardCategories;
    return standardCategories
      .map((cat) => {
        const catMatches = normalizeJatoLookupText(cat.category).includes(q);
        const matchedItems = catMatches
          ? cat.items
          : cat.items.filter((item) => normalizeJatoLookupText(item).includes(q));
        return matchedItems.length > 0 ? { ...cat, items: matchedItems } : null;
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);
  }, [standardCategories, searchQuery]);

  if (!jatoData && !jatoSpecs) {
    return null;
  }

  const showElectric = hasJatoElectricData(jatoData);
  const sticker = inferJatoEcoSticker(jatoData);
  const selectedSet = new Set(selectedOptionIds);

  const toggleCategory = (catName: string) => {
    setOpenCategories((prev) => ({ ...prev, [catName]: !prev[catName] }));
  };

  const expandAllCategories = (open: boolean) => {
    const next: Record<string, boolean> = {};
    for (const cat of filteredStandard) next[cat.category] = open;
    setOpenCategories(next);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      {/* Compact KPI Summary Strip (always visible, zero clutter) */}
      <div className="px-4 py-3 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5 text-slate-800">
            <FileSpreadsheet size={16} className="text-indigo-600" />
            <span className="text-xs font-black uppercase tracking-wider">
              Ficha Técnica & Equipamiento JATO
            </span>
          </div>
          {jatoData?.retail_price ? (
            <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
              PVP Nuevo: {fmtEur(jatoData.retail_price)}
            </span>
          ) : null}
          {sticker ? (
            <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-[11px] font-bold text-sky-800">
              DGT {sticker}
            </span>
          ) : null}
          {jatoData?.consumption_combi ? (
            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-semibold text-slate-700">
              {jatoData.consumption_combi} l/100km
            </span>
          ) : null}
          {jatoData?.emissions ? (
            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-semibold text-slate-700">
              {jatoData.emissions} g CO₂
            </span>
          ) : null}
          {jatoData?.volume ? (
            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-semibold text-slate-700">
              Maletero {jatoData.volume} L
            </span>
          ) : null}
          {totalStandardItems > 0 && (
            <span className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-[11px] font-semibold text-indigo-800">
              {totalStandardItems} equip. serie
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isEditing && onInsertIntoArgument && jatoData && (
            <button
              type="button"
              onClick={() => {
                const text = formatJatoSummaryForArgument(jatoData, jatoSpecs, selectedOptionIds);
                if (text) onInsertIntoArgument(text);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition-colors cursor-pointer"
              title="Añadir resumen técnico y equipamiento destacado al argumento comercial"
            >
              <Sparkles size={12} />
              <span>Añadir al argumento</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 transition-colors cursor-pointer"
          >
            <span>{expanded ? 'Contraer ficha' : 'Ver ficha completa'}</span>
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {/* Expandable Full View */}
      {expanded && (
        <div className="border-t border-slate-200">
          {/* Sub-tabs */}
          <div className="flex flex-wrap items-center gap-1 px-4 pt-3 pb-2 bg-white border-b border-slate-100">
            <button
              type="button"
              onClick={() => setActiveSubTab('specs')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeSubTab === 'specs'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Gauge size={13} />
              Datos Técnicos
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('standard')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeSubTab === 'standard'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <ListChecks size={13} />
              Equipamiento de Serie ({standardCategories.length} cat. · {totalStandardItems})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('options')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeSubTab === 'options'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Tag size={13} />
              Extras Opcionales ({totalOptionItems}
              {selectedOptionIds.length > 0 ? ` · ${selectedOptionIds.length} sel.` : ''})
            </button>
          </div>

          <div className="p-4">
            {/* TAB 1: Full 67 Technical Fields */}
            {activeSubTab === 'specs' && jatoData && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Identificación y PVP */}
                <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-100 space-y-2">
                  <h4 className="text-[11px] font-black uppercase tracking-wider text-indigo-800 flex items-center gap-1.5">
                    <Tag size={13} /> Identificación y PVP Oficial
                  </h4>
                  <div>
                    <SpecRow label="Código JATO" value={fmtValue(jatoId || jatoData.vehicle_id)} />
                    <SpecRow label="Catálogo" value={jatoData.catalog === 'discover1i' ? 'Industrial (Discover1i)' : 'Turismo (Discover1)'} />
                    <SpecRow label="Marca / Modelo" value={fmtValue(`${jatoData.brand_local || jatoData.make || ''} ${jatoData.model_local || jatoData.model || ''}`.trim())} />
                    <SpecRow label="Versión comercial" value={fmtValue(jatoData.version_name_local || jatoData.version_name)} />
                    <SpecRow label="Año modelo" value={fmtValue(jatoData.model_year)} />
                    <SpecRow label="Comercialización" value={`${fmtValue(jatoData.model_from_date)} → ${fmtValue(jatoData.model_to_date)}`} />
                    <SpecRow label="PVP Nuevo oficial" value={fmtEur(jatoData.retail_price)} />
                    <SpecRow label="Carrocería oficial" value={fmtValue(jatoData.body_type)} />
                    <SpecRow label="Tapicería de serie" value={fmtValue(jatoData.upholstery)} />
                  </div>
                </div>

                {/* Motorización y Transmisión */}
                <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-100 space-y-2">
                  <h4 className="text-[11px] font-black uppercase tracking-wider text-indigo-800 flex items-center gap-1.5">
                    <Cpu size={13} /> Motorización y Transmisión
                  </h4>
                  <div>
                    <SpecRow label="Potencia" value={jatoData.max_power_hp ? `${jatoData.max_power_hp} CV (${fmtValue(jatoData.max_power_kw, ' kW')})` : fmtValue(jatoData.max_power_kw, ' kW')} />
                    <SpecRow label="Potencia fiscal" value={fmtValue(jatoData.fiscal_hp, ' CVF')} />
                    <SpecRow label="Cilindrada / Litros" value={jatoData.cc ? `${jatoData.cc} cc${jatoData.litres ? ` (${jatoData.litres} L)` : ''}` : fmtValue(jatoData.litres, ' L')} />
                    <SpecRow label="Cilindros" value={fmtValue(jatoData.cylinders)} />
                    <SpecRow label="Tipo motor" value={fmtValue(jatoData.engine_type)} />
                    <SpecRow label="Hibridación" value={fmtValue(jatoData.hybrid_type)} />
                    <SpecRow label="Combustible principal" value={fmtValue(jatoData.fuel_type || jatoData.fuel)} />
                    {jatoData.second_fuel_type ? <SpecRow label="Combustible secundario" value={fmtValue(jatoData.second_fuel_type)} /> : null}
                    <SpecRow label="Cambio" value={fmtValue(jatoData.gearbox_type)} />
                    <SpecRow label="Marchas / Descripción" value={[jatoData.gear_count, jatoData.gear_description].filter(Boolean).join(' · ') || '—'} />
                  </div>
                </div>

                {/* Consumos, Emisiones y Prestaciones */}
                <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-100 space-y-2">
                  <h4 className="text-[11px] font-black uppercase tracking-wider text-indigo-800 flex items-center gap-1.5">
                    <Fuel size={13} /> Consumos, Emisiones y Prestaciones
                  </h4>
                  <div>
                    <SpecRow label="Etiqueta DGT" value={fmtValue(jatoData.eco_sticker || sticker)} />
                    <SpecRow label="Normativa Euro" value={fmtValue(jatoData.emissions_standard)} />
                    <SpecRow label="Emisiones CO₂" value={fmtValue(jatoData.emissions, ' g/km')} />
                    <SpecRow label="Consumo combinado" value={fmtValue(jatoData.consumption_combi, ' l/100km')} />
                    <SpecRow label="Consumo urbano" value={fmtValue(jatoData.consumption_urban, ' l/100km')} />
                    <SpecRow label="Consumo carretera" value={fmtValue(jatoData.consumption_road, ' l/100km')} />
                    <SpecRow label="Aceleración 0–100 km/h" value={fmtValue(jatoData.acceleration, ' s')} />
                    <SpecRow label="Velocidad máxima" value={fmtValue(jatoData.max_speed, ' km/h')} />
                  </div>
                </div>

                {/* Dimensiones, Pesos y Capacidades */}
                <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-100 space-y-2">
                  <h4 className="text-[11px] font-black uppercase tracking-wider text-indigo-800 flex items-center gap-1.5">
                    <Ruler size={13} /> Dimensiones, Pesos y Capacidades
                  </h4>
                  <div>
                    <SpecRow label="Largo × Ancho × Alto" value={jatoData.length || jatoData.width || jatoData.height ? `${fmtValue(jatoData.length)} × ${fmtValue(jatoData.width)} × ${fmtValue(jatoData.height)} mm` : '—'} />
                    <SpecRow label="Maletero" value={fmtValue(jatoData.volume, ' L')} />
                    <SpecRow label="Depósito combustible" value={fmtValue(jatoData.fuel_deposit_capacity, ' L')} />
                    <SpecRow label="Puertas / Plazas" value={`${fmtValue(jatoData.number_of_doors)} puertas / ${fmtValue(jatoData.seating_capacity)} plazas`} />
                    <SpecRow label="Peso en orden de marcha" value={fmtValue(jatoData.kerb_weight, ' kg')} />
                    <SpecRow label="MMA (Peso bruto)" value={fmtValue(jatoData.gross_weight, ' kg')} />
                    <SpecRow label="Tara" value={fmtValue(jatoData.tare, ' kg')} />
                  </div>
                </div>

                {/* Eléctrico / Híbrido Enchufable (solo si aplica) */}
                {showElectric && (
                  <div className="md:col-span-2 p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-2">
                    <h4 className="text-[11px] font-black uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                      <BatteryCharging size={14} /> Datos Eléctricos / Híbrido Enchufable
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6">
                      <div>
                        <SpecRow label="Capacidad batería" value={fmtValue(jatoData.max_batery, ' kWh')} />
                        <SpecRow label="Autonomía eléctrica (WLTP)" value={fmtValue(jatoData.comb_km, ' km')} />
                        <SpecRow label="Consumo eléctrico WLTP" value={fmtValue(jatoData.electric_consumption_wltp, ' kWh/100km')} />
                        <SpecRow label="Nº motores eléctricos" value={fmtValue(jatoData.num_motors)} />
                        <SpecRow label="Potencia máx. carga" value={fmtValue(jatoData.charge_max, ' kW')} />
                      </div>
                      <div>
                        <SpecRow label="Tiempo carga estándar" value={fmtValue(jatoData.charge_duration)} />
                        <SpecRow label="Tiempo carga AC / DC" value={`${fmtValue(jatoData.charge_duration_ac)} / ${fmtValue(jatoData.charge_duration_dc)}`} />
                        <SpecRow label="Conectores AC / DC" value={`${fmtValue(jatoData.socket_ac_available)} / ${fmtValue(jatoData.socket_dc_available)}`} />
                        <SpecRow label="Garantía batería" value={[jatoData.battery_warranty_duration, jatoData.battery_warranty_distance].filter(Boolean).join(' · ') || '—'} />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: Equipamiento de Serie (28 categorías buscables) */}
            {activeSubTab === 'standard' && (
              <div className="space-y-3">
                {standardCategories.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">
                    No hay equipamiento de serie cargado para esta versión.
                  </p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2 justify-between">
                      <div className="relative flex-1 min-w-[200px]">
                        <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Buscar en equipamiento (ej: cámara, LED, CarPlay, clima...)"
                          className="input-field text-xs pl-8 py-1.5 w-full"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => expandAllCategories(true)}
                          className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        >
                          Expandir todo
                        </button>
                        <button
                          type="button"
                          onClick={() => expandAllCategories(false)}
                          className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        >
                          Contraer todo
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5 max-h-96 overflow-y-auto pr-1">
                      {filteredStandard.length === 0 ? (
                        <p className="text-xs text-slate-500 text-center py-4">
                          Sin resultados para «{searchQuery}».
                        </p>
                      ) : (
                        filteredStandard.map((cat) => {
                          const isOpen = Boolean(searchQuery.trim()) || Boolean(openCategories[cat.category]);
                          return (
                            <div key={cat.category} className="rounded-lg border border-slate-200 overflow-hidden">
                              <button
                                type="button"
                                onClick={() => toggleCategory(cat.category)}
                                className="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-left transition-colors cursor-pointer"
                              >
                                <span className="text-xs font-bold text-slate-800">{cat.category}</span>
                                <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 font-semibold">
                                  {cat.items.length}
                                  {isOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                </span>
                              </button>
                              {isOpen && (
                                <ul className="px-3 py-2 bg-white space-y-1 text-xs text-slate-700">
                                  {cat.items.map((item, idx) => (
                                    <li key={`${cat.category}-${idx}`} className="flex items-start gap-2 leading-snug">
                                      <span className="text-indigo-500 font-bold mt-0.5">•</span>
                                      <span>{item}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* TAB 3: Extras Opcionales de Fábrica */}
            {activeSubTab === 'options' && (
              <div className="space-y-3">
                {optionCategories.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">
                    Esta versión no tiene extras opcionales catalogados en JATO.
                  </p>
                ) : (
                  <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                    {optionCategories.map((cat) => (
                      <div key={cat.category} className="rounded-lg border border-slate-200 overflow-hidden">
                        <div className="px-3 py-2 bg-slate-50 text-xs font-bold text-slate-800 border-b border-slate-100">
                          {cat.category} ({cat.items.length})
                        </div>
                        <div className="divide-y divide-slate-100">
                          {cat.items.map((opt) => {
                            const checked = selectedSet.has(opt.option_id);
                            return (
                              <div
                                key={opt.option_id}
                                onClick={() => isEditing && onToggleOption?.(opt.option_id)}
                                className={`px-3 py-2 flex items-center justify-between gap-3 text-xs ${
                                  isEditing && onToggleOption ? 'cursor-pointer hover:bg-indigo-50/40' : ''
                                } ${checked ? 'bg-indigo-50/50' : 'bg-white'}`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  {checked ? (
                                    <CheckSquare size={15} className="text-indigo-600 shrink-0" />
                                  ) : (
                                    <Square size={15} className="text-slate-300 shrink-0" />
                                  )}
                                  <span className={`leading-snug ${checked ? 'font-bold text-indigo-950' : 'text-slate-700'}`}>
                                    {opt.option}
                                  </span>
                                </div>
                                <span className="text-xs font-bold text-slate-700 shrink-0">
                                  {fmtEur(opt.retail_price ?? opt.base_price)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                    {!isEditing && (
                      <p className="text-[11px] text-slate-500">
                        Pulsa «Editar» en la ficha para marcar los extras opcionales que incluye esta unidad concreta.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default JatoTechSheet;
