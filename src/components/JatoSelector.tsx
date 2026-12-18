import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Loader2,
  Sparkles,
  Truck,
  Car,
  Wand2,
} from 'lucide-react';
import type { Appraisal } from '../types';
import {
  buildAppraisalPatchFromJato,
  type JatoAutoMatchCandidate,
  type JatoBodyTypeItem,
  type JatoCatalog,
  type JatoEngineItem,
  type JatoEnrichmentData,
  type JatoGearBoxItem,
  type JatoMakeItem,
  type JatoModelItem,
  type JatoSpecsData,
  type JatoVersionItem,
} from '../lib/jato';
import {
  autoMatchJatoVehicle,
  fetchJatoBodyTypes,
  fetchJatoEngines,
  fetchJatoGearBoxes,
  fetchJatoMakes,
  fetchJatoModels,
  fetchJatoVehicleEnrichment,
  fetchJatoVersions,
  fetchJatoYears,
} from '../services/jatoApi';

export interface JatoSelectorProps {
  vehicle: Partial<Appraisal>;
  mode?: 'create' | 'edit';
  defaultExpanded?: boolean;
  onApply: (
    patch: Partial<Appraisal>,
    meta: { data: JatoEnrichmentData; specs: JatoSpecsData | null; method: 'manual' | 'auto' }
  ) => void | Promise<void>;
}

const fmtEur = (val: number | null | undefined) =>
  typeof val === 'number' && Number.isFinite(val) && val > 0
    ? `${Math.round(val).toLocaleString('es-ES')} €`
    : null;

const isRegDateInRange = (regDate?: string, fromDate?: string | null, toDate?: string | null): boolean => {
  if (!regDate || !fromDate) return false;
  const regMs = Date.parse(regDate);
  const fromMs = Date.parse(fromDate);
  const toMs = toDate ? Date.parse(toDate) : Date.now() + 365 * 24 * 60 * 60 * 1000;
  if (!Number.isFinite(regMs) || !Number.isFinite(fromMs) || !Number.isFinite(toMs)) return false;
  return regMs >= fromMs && regMs <= toMs;
};

export const JatoSelector: React.FC<JatoSelectorProps> = ({
  vehicle,
  mode = 'edit',
  defaultExpanded = false,
  onApply,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [catalog, setCatalog] = useState<JatoCatalog>(
    vehicle.jato_data?.catalog === 'discover1i' ? 'discover1i' : 'discover1'
  );
  const [overwriteExisting, setOverwriteExisting] = useState(mode === 'create');

  // Cascade lists
  const [makes, setMakes] = useState<JatoMakeItem[]>([]);
  const [models, setModels] = useState<JatoModelItem[]>([]);
  const [years, setYears] = useState<number[]>([]);
  const [engines, setEngines] = useState<JatoEngineItem[]>([]);
  const [gearBoxes, setGearBoxes] = useState<JatoGearBoxItem[]>([]);
  const [bodyTypes, setBodyTypes] = useState<JatoBodyTypeItem[]>([]);
  const [versions, setVersions] = useState<JatoVersionItem[]>([]);

  // Selected cascade values
  const [selectedMake, setSelectedMake] = useState('');
  const [selectedModel, setSelectedModel] = useState('');
  const [selectedYear, setSelectedYear] = useState('');
  const [selectedEngine, setSelectedEngine] = useState('');
  const [selectedGearBox, setSelectedGearBox] = useState('');
  const [selectedBodyType, setSelectedBodyType] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState('');

  // Loading & feedback states
  const [loadingStep, setLoadingStep] = useState<string | null>(null);
  const [autoMatching, setAutoMatching] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<JatoAutoMatchCandidate[]>([]);
  const [autoMatchRan, setAutoMatchRan] = useState(false);

  // Cargar marcas cuando se abre el selector o cambia el catálogo
  useEffect(() => {
    if (!expanded) return;
    let cancelled = false;
    setLoadingStep('makes');
    setErrorMsg(null);
    fetchJatoMakes(catalog)
      .then((list) => {
        if (!cancelled) setMakes(list);
      })
      .catch((err: any) => {
        if (!cancelled) {
          setErrorMsg(err?.message || 'No se pudieron cargar las marcas de JATO');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingStep((prev) => (prev === 'makes' ? null : prev));
      });
    return () => {
      cancelled = true;
    };
  }, [expanded, catalog]);

  const handleCatalogChange = (next: JatoCatalog) => {
    if (next === catalog) return;
    setCatalog(next);
    setSelectedMake('');
    setSelectedModel('');
    setSelectedYear('');
    setSelectedEngine('');
    setSelectedGearBox('');
    setSelectedBodyType('');
    setSelectedVehicleId('');
    setModels([]);
    setYears([]);
    setEngines([]);
    setGearBoxes([]);
    setBodyTypes([]);
    setVersions([]);
    setCandidates([]);
    setAutoMatchRan(false);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleMakeChange = async (make: string) => {
    setSelectedMake(make);
    setSelectedModel('');
    setSelectedYear('');
    setSelectedEngine('');
    setSelectedGearBox('');
    setSelectedBodyType('');
    setSelectedVehicleId('');
    setModels([]);
    setYears([]);
    setEngines([]);
    setGearBoxes([]);
    setBodyTypes([]);
    setVersions([]);
    setErrorMsg(null);
    if (!make) return;

    setLoadingStep('models');
    try {
      const list = await fetchJatoModels(catalog, make);
      setModels(list);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al cargar modelos de JATO');
    } finally {
      setLoadingStep(null);
    }
  };

  const handleModelChange = async (model: string) => {
    setSelectedModel(model);
    setSelectedYear('');
    setSelectedEngine('');
    setSelectedGearBox('');
    setSelectedBodyType('');
    setSelectedVehicleId('');
    setYears([]);
    setEngines([]);
    setGearBoxes([]);
    setBodyTypes([]);
    setVersions([]);
    setErrorMsg(null);
    if (!model || !selectedMake) return;

    setLoadingStep('years');
    try {
      const list = await fetchJatoYears(catalog, selectedMake, model);
      setYears(list);
      // Preseleccionar año si coincide con reg_date
      const regYearMatch = String(vehicle.reg_date || '').match(/(19|20)\d{2}/);
      if (regYearMatch) {
        const regYear = Number(regYearMatch[0]);
        if (list.includes(regYear)) {
          await handleYearChange(String(regYear), selectedMake, model);
          return;
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al cargar años de JATO');
    } finally {
      setLoadingStep(null);
    }
  };

  const handleYearChange = async (year: string, makeOverride?: string, modelOverride?: string) => {
    const mk = makeOverride ?? selectedMake;
    const md = modelOverride ?? selectedModel;
    setSelectedYear(year);
    setSelectedEngine('');
    setSelectedGearBox('');
    setSelectedBodyType('');
    setSelectedVehicleId('');
    setEngines([]);
    setGearBoxes([]);
    setBodyTypes([]);
    setVersions([]);
    setErrorMsg(null);
    if (!year || !mk || !md) return;

    setLoadingStep('engines');
    try {
      const list = await fetchJatoEngines(catalog, mk, md, year);
      setEngines(list);
      if (list.length === 1) {
        await handleEngineChange(list[0].fuel, mk, md, year);
        return;
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al cargar combustibles de JATO');
    } finally {
      setLoadingStep(null);
    }
  };

  const handleEngineChange = async (
    engine: string,
    makeOverride?: string,
    modelOverride?: string,
    yearOverride?: string
  ) => {
    const mk = makeOverride ?? selectedMake;
    const md = modelOverride ?? selectedModel;
    const yr = yearOverride ?? selectedYear;
    setSelectedEngine(engine);
    setSelectedGearBox('');
    setSelectedBodyType('');
    setSelectedVehicleId('');
    setGearBoxes([]);
    setBodyTypes([]);
    setVersions([]);
    setErrorMsg(null);
    if (!engine || !mk || !md || !yr) return;

    setLoadingStep('gearBoxes');
    try {
      const list = await fetchJatoGearBoxes(catalog, mk, md, yr, engine);
      setGearBoxes(list);
      if (list.length === 1) {
        await handleGearBoxChange(list[0].gear_box_value, mk, md, yr, engine);
        return;
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al cargar cambios de JATO');
    } finally {
      setLoadingStep(null);
    }
  };

  const handleGearBoxChange = async (
    gearBox: string,
    makeOverride?: string,
    modelOverride?: string,
    yearOverride?: string,
    engineOverride?: string
  ) => {
    const mk = makeOverride ?? selectedMake;
    const md = modelOverride ?? selectedModel;
    const yr = yearOverride ?? selectedYear;
    const eng = engineOverride ?? selectedEngine;
    setSelectedGearBox(gearBox);
    setSelectedBodyType('');
    setSelectedVehicleId('');
    setBodyTypes([]);
    setVersions([]);
    setErrorMsg(null);
    if (!gearBox || !mk || !md || !yr || !eng) return;

    setLoadingStep('bodyTypes');
    try {
      const list = await fetchJatoBodyTypes(catalog, mk, md, yr, eng, gearBox);
      setBodyTypes(list);
      if (list.length === 1) {
        await handleBodyTypeChange(list[0].body_type_value, mk, md, yr, eng, gearBox);
        return;
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al cargar carrocerías de JATO');
    } finally {
      setLoadingStep(null);
    }
  };

  const handleBodyTypeChange = async (
    bodyType: string,
    makeOverride?: string,
    modelOverride?: string,
    yearOverride?: string,
    engineOverride?: string,
    gearBoxOverride?: string
  ) => {
    const mk = makeOverride ?? selectedMake;
    const md = modelOverride ?? selectedModel;
    const yr = yearOverride ?? selectedYear;
    const eng = engineOverride ?? selectedEngine;
    const gb = gearBoxOverride ?? selectedGearBox;
    setSelectedBodyType(bodyType);
    setSelectedVehicleId('');
    setVersions([]);
    setErrorMsg(null);
    if (!bodyType || !mk || !md || !yr || !eng || !gb) return;

    setLoadingStep('versions');
    try {
      const list = await fetchJatoVersions(catalog, mk, md, yr, eng, gb, bodyType);
      setVersions(list);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al cargar versiones de JATO');
    } finally {
      setLoadingStep(null);
    }
  };

  const applyVehicleId = async (
    targetCatalog: JatoCatalog,
    vehicleId: string,
    method: 'manual' | 'auto',
    confidence?: number
  ) => {
    if (!vehicleId) return;
    setApplyingId(vehicleId);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const { data, specs } = await fetchJatoVehicleEnrichment(targetCatalog, vehicleId);
      const patch = buildAppraisalPatchFromJato(vehicle, data, specs, {
        overwriteExisting,
        respectManualFields: mode === 'edit' && !overwriteExisting,
        matchMethod: method,
        matchConfidence: confidence,
      });
      await onApply(patch, { data, specs, method });
      const label = data.version_name_local || data.version_name || vehicleId;
      const specsCount = specs?.standard?.reduce((sum, c) => sum + c.items.length, 0) ?? 0;
      setSuccessMsg(
        `Versión aplicada: ${label}${specsCount > 0 ? ` · ${specsCount} ítems de equipamiento de serie cargados` : ''}`
      );
      setCandidates([]);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al descargar ficha técnica y equipamiento de JATO');
    } finally {
      setApplyingId(null);
    }
  };

  const handleAutoMatch = async () => {
    setExpanded(true);
    setAutoMatching(true);
    setAutoMatchRan(false);
    setErrorMsg(null);
    setSuccessMsg(null);
    setCandidates([]);
    try {
      const res = await autoMatchJatoVehicle({
        brand: vehicle.car_features?.brand,
        model: vehicle.car_features?.model,
        brand_model: vehicle.brand_model,
        trim_level: vehicle.trim_level,
        reg_date: vehicle.reg_date,
        fuel: vehicle.fuel,
        transmission: vehicle.transmission || vehicle.car_features?.transmission,
        carroceria: vehicle.carroceria || vehicle.car_features?.bodytype,
        cv: vehicle.cv || vehicle.car_features?.cv || vehicle.car_features?.power,
        doors: vehicle.doors || vehicle.car_features?.doors,
      });
      setCatalog(res.catalog);
      setCandidates(res.candidates);
      setAutoMatchRan(true);
      if (res.candidates.length === 0 && res.diagnostics?.length) {
        setErrorMsg(res.diagnostics.join(' · '));
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo autoidentificar el vehículo en JATO');
    } finally {
      setAutoMatching(false);
    }
  };

  // Ordenar versiones priorizando las que encajan con `reg_date`
  const sortedVersions = useMemo(() => {
    return [...versions].sort((a, b) => {
      const aMatch = isRegDateInRange(vehicle.reg_date, a.from_date, a.to_date) ? 1 : 0;
      const bMatch = isRegDateInRange(vehicle.reg_date, b.from_date, b.to_date) ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      return (a.version_name_local || a.version_name).localeCompare(b.version_name_local || b.version_name);
    });
  }, [versions, vehicle.reg_date]);

  const currentJatoId = vehicle.jato_id || vehicle.jato_data?.vehicle_id || '';
  const currentJatoLabel =
    vehicle.jato_data?.version_name_local ||
    vehicle.jato_data?.version_name ||
    '';

  const hasSearchHints = Boolean(
    (vehicle.brand_model && vehicle.brand_model.trim()) ||
      vehicle.car_features?.brand ||
      vehicle.car_features?.model
  );

  return (
    <div className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-slate-50/60 shadow-sm overflow-hidden">
      {/* Compact Header */}
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Database size={16} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-black uppercase tracking-wider text-indigo-950">
                Catálogo Oficial JATO
              </span>
              {currentJatoId ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  <CheckCircle2 size={11} />
                  Casado · {currentJatoId}
                </span>
              ) : (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                  Pendiente de identificar
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600 truncate">
              {currentJatoLabel
                ? `${vehicle.jato_data?.brand_local || vehicle.jato_data?.make || ''} ${vehicle.jato_data?.model_local || vehicle.jato_data?.model || ''} · ${currentJatoLabel}`.trim()
                : 'Autorrellena ficha técnica, 67 campos oficiales y equipamiento de serie con 1 clic'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasSearchHints && (
            <button
              type="button"
              onClick={handleAutoMatch}
              disabled={autoMatching || Boolean(applyingId)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
            >
              {autoMatching ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />}
              <span>Autoidentificar</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-white hover:bg-indigo-50 text-indigo-800 border border-indigo-200 transition-colors cursor-pointer"
          >
            <span>{expanded ? 'Ocultar selector' : currentJatoId ? 'Cambiar versión' : 'Buscar versión'}</span>
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {/* Body */}
      {expanded && (
        <div className="px-4 pb-4 pt-2 border-t border-indigo-100 space-y-4">
          {/* Catalog Switch + Overwrite Option */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-indigo-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => handleCatalogChange('discover1')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                  catalog === 'discover1'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-indigo-700'
                }`}
              >
                <Car size={13} />
                Turismos / SUV
              </button>
              <button
                type="button"
                onClick={() => handleCatalogChange('discover1i')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                  catalog === 'discover1i'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-indigo-700'
                }`}
              >
                <Truck size={13} />
                Industriales / Furgonetas
              </button>
            </div>

            {mode === 'edit' && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  className="rounded accent-indigo-600"
                  checked={overwriteExisting}
                  onChange={(e) => setOverwriteExisting(e.target.checked)}
                />
                <span>Sobrescribir especificaciones técnicas existentes</span>
              </label>
            )}
          </div>

          {/* Alerts */}
          {errorMsg && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
              <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-600" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Auto-match candidates */}
          {candidates.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-black uppercase tracking-wider text-indigo-800 flex items-center gap-1.5">
                  <Sparkles size={13} />
                  Coincidencias sugeridas por JATO ({candidates.length})
                </p>
                <button
                  type="button"
                  onClick={() => setCandidates([])}
                  className="text-[11px] text-slate-500 hover:text-slate-800 underline cursor-pointer"
                >
                  Limpiar sugerencias
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                {candidates.map((cand) => {
                  const priceStr = fmtEur(cand.suggested_retail_price);
                  const badgeClass =
                    cand.score >= 85
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                      : cand.score >= 65
                      ? 'bg-amber-100 text-amber-800 border-amber-200'
                      : 'bg-slate-100 text-slate-700 border-slate-200';
                  const isApplyingThis = applyingId === cand.vehicle_id;
                  return (
                    <button
                      key={cand.vehicle_id}
                      type="button"
                      disabled={Boolean(applyingId)}
                      onClick={() => applyVehicleId(cand.catalog, cand.vehicle_id, 'auto', cand.score)}
                      className="text-left p-2.5 rounded-lg bg-white border border-indigo-100 hover:border-indigo-400 hover:bg-indigo-50/40 transition-all shadow-xs flex flex-col gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 leading-snug">
                          {cand.version_name_local || cand.version_name}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-black border shrink-0 ${badgeClass}`}>
                          {cand.score}%
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500">
                        <span>{cand.make} {cand.model} ({cand.year})</span>
                        {cand.number_of_doors ? <span>· {cand.number_of_doors}p</span> : null}
                        {priceStr ? <span className="font-bold text-slate-700">· PVP nuevo {priceStr}</span> : null}
                      </div>
                      {(cand.from_date || cand.to_date) && (
                        <div className="text-[10px] text-slate-400">
                          Comercialización: {cand.from_date || '—'} → {cand.to_date || 'Actual'}
                        </div>
                      )}
                      {cand.reasons.length > 0 && (
                        <div className="text-[10px] text-indigo-700 truncate">
                          {cand.reasons.join(' · ')}
                        </div>
                      )}
                      {isApplyingThis && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 mt-0.5">
                          <Loader2 size={11} className="animate-spin" /> Descargando ficha y equipamiento...
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {autoMatchRan && candidates.length === 0 && !errorMsg && (
            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
              No se encontró una coincidencia automática directa. Selecciona la versión manualmente abajo.
            </p>
          )}

          {/* Cascade Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-0.5">
                1. Marca {loadingStep === 'makes' && <Loader2 size={10} className="inline animate-spin ml-1" />}
              </label>
              <select
                aria-label="Marca JATO"
                className="input-field bg-white text-xs py-1.5 w-full"
                value={selectedMake}
                onChange={(e) => void handleMakeChange(e.target.value)}
                disabled={loadingStep === 'makes' || makes.length === 0}
              >
                <option value="">Selecciona marca...</option>
                {makes.map((m) => (
                  <option key={m.make} value={m.make}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-0.5">
                2. Modelo {loadingStep === 'models' && <Loader2 size={10} className="inline animate-spin ml-1" />}
              </label>
              <select
                aria-label="Modelo JATO"
                className="input-field bg-white text-xs py-1.5 w-full"
                value={selectedModel}
                onChange={(e) => void handleModelChange(e.target.value)}
                disabled={!selectedMake || loadingStep === 'models'}
              >
                <option value="">Selecciona modelo...</option>
                {models.map((m) => (
                  <option key={m.model} value={m.model}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-0.5">
                3. Año {loadingStep === 'years' && <Loader2 size={10} className="inline animate-spin ml-1" />}
              </label>
              <select
                aria-label="Año JATO"
                className="input-field bg-white text-xs py-1.5 w-full"
                value={selectedYear}
                onChange={(e) => void handleYearChange(e.target.value)}
                disabled={!selectedModel || loadingStep === 'years'}
              >
                <option value="">Selecciona año...</option>
                {years.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-0.5">
                4. Combustible {loadingStep === 'engines' && <Loader2 size={10} className="inline animate-spin ml-1" />}
              </label>
              <select
                aria-label="Combustible JATO"
                className="input-field bg-white text-xs py-1.5 w-full"
                value={selectedEngine}
                onChange={(e) => void handleEngineChange(e.target.value)}
                disabled={!selectedYear || loadingStep === 'engines'}
              >
                <option value="">Selecciona combustible...</option>
                {engines.map((eng) => (
                  <option key={eng.fuel} value={eng.fuel}>
                    {eng.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-0.5">
                5. Cambio {loadingStep === 'gearBoxes' && <Loader2 size={10} className="inline animate-spin ml-1" />}
              </label>
              <select
                aria-label="Cambio JATO"
                className="input-field bg-white text-xs py-1.5 w-full"
                value={selectedGearBox}
                onChange={(e) => void handleGearBoxChange(e.target.value)}
                disabled={!selectedEngine || loadingStep === 'gearBoxes'}
              >
                <option value="">Selecciona cambio...</option>
                {gearBoxes.map((gb) => (
                  <option key={gb.gear_box_value} value={gb.gear_box_value}>
                    {gb.gear_box_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-0.5">
                6. Carrocería {loadingStep === 'bodyTypes' && <Loader2 size={10} className="inline animate-spin ml-1" />}
              </label>
              <select
                aria-label="Carrocería JATO"
                className="input-field bg-white text-xs py-1.5 w-full"
                value={selectedBodyType}
                onChange={(e) => void handleBodyTypeChange(e.target.value)}
                disabled={!selectedGearBox || loadingStep === 'bodyTypes'}
              >
                <option value="">Selecciona carrocería...</option>
                {bodyTypes.map((bt) => (
                  <option key={bt.body_type_value} value={bt.body_type_value}>
                    {bt.body_type_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Step 7: Version Picker + Apply */}
          <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
            <div className="flex-1">
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-0.5">
                7. Versión exacta JATO {loadingStep === 'versions' && <Loader2 size={10} className="inline animate-spin ml-1" />}
              </label>
              <select
                aria-label="Versión JATO"
                className="input-field bg-white text-xs py-1.5 w-full"
                value={selectedVehicleId}
                onChange={(e) => setSelectedVehicleId(e.target.value)}
                disabled={!selectedBodyType || loadingStep === 'versions' || sortedVersions.length === 0}
              >
                <option value="">
                  {sortedVersions.length > 0
                    ? `Selecciona versión (${sortedVersions.length} disponibles)...`
                    : 'Completa los pasos anteriores...'}
                </option>
                {sortedVersions.map((ver) => {
                  const inDate = isRegDateInRange(vehicle.reg_date, ver.from_date, ver.to_date);
                  const price = fmtEur(ver.suggested_retail_price);
                  const dates = ver.from_date ? ` [${ver.from_date} → ${ver.to_date || 'Actual'}]` : '';
                  return (
                    <option key={ver.vehicle_id} value={ver.vehicle_id}>
                      {inDate ? '★ ' : ''}
                      {ver.version_name_local || ver.version_name}
                      {ver.number_of_doors ? ` · ${ver.number_of_doors}p` : ''}
                      {price ? ` · ${price}` : ''}
                      {dates}
                    </option>
                  );
                })}
              </select>
            </div>

            <button
              type="button"
              disabled={!selectedVehicleId || Boolean(applyingId)}
              onClick={() => void applyVehicleId(catalog, selectedVehicleId, 'manual')}
              className="px-4 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors disabled:opacity-40 inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 h-[34px]"
            >
              {applyingId && applyingId === selectedVehicleId ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Cargando...
                </>
              ) : (
                <>
                  <CheckCircle2 size={14} />
                  Aplicar datos JATO
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default JatoSelector;
