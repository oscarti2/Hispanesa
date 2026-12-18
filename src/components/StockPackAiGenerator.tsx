import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Sparkles,
  Search,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  Trash2,
  Save,
  Palette,
  Car,
  ShieldCheck,
  X,
  StopCircle,
  Globe,
  ImagePlus,
  Upload,
} from 'lucide-react';
import {
  StockPhotoPack,
  StockPhotoItem,
  AiStudioStyle,
  AiVehicleVisualSpec,
  AiReferencePhotoCandidate,
  AiFidelityAudit,
  fetchStockPackPhotos,
  searchAiReferencePhotos,
  generateAiStockPackPhoto,
  uploadStockPhotosPack,
} from '../services/stockPhotosApi';

export const ALL_16_STOCK_ANGLES = [
  'DIAGONAL DELANTERA DERECHA',
  'FRONTAL',
  'DIAGONAL DELANTERA IZQUIERDA',
  'LATERAL DERECHO',
  'LATERAL IZQUIERDO',
  'TRASERA',
  'DIAGONAL TRASERA DERECHA',
  'DIAGONAL TRASERA IZQUIERDA',
  'INTERIOR / SALPICADERO',
  'ASIENTOS DELANTEROS',
  'ASIENTOS TRASEROS',
  'MALETERO',
  'DETALLE LLANTA',
  'DETALLE',
  'CUENTAKILÓMETROS',
  'OTRA',
] as const;

const PACK_PRESET_4 = [
  'DIAGONAL DELANTERA DERECHA',
  'LATERAL IZQUIERDO',
  'TRASERA',
  'INTERIOR / SALPICADERO',
];

const PACK_PRESET_8 = [
  'DIAGONAL DELANTERA DERECHA',
  'FRONTAL',
  'LATERAL IZQUIERDO',
  'TRASERA',
  'DIAGONAL TRASERA IZQUIERDA',
  'INTERIOR / SALPICADERO',
  'ASIENTOS TRASEROS',
  'MALETERO',
];

const INTERIOR_TAG_RE = /INTERIOR|SALPICADERO|ASIENTOS|MALETERO|CUENTAKIL|ODOMET|VOLANTE/i;

const SYMMETRIC_ANGLE_PAIR: Record<string, string> = {
  'DIAGONAL DELANTERA DERECHA': 'DIAGONAL DELANTERA IZQUIERDA',
  'DIAGONAL DELANTERA IZQUIERDA': 'DIAGONAL DELANTERA DERECHA',
  'DIAGONAL TRASERA DERECHA': 'DIAGONAL TRASERA IZQUIERDA',
  'DIAGONAL TRASERA IZQUIERDA': 'DIAGONAL TRASERA DERECHA',
  'LATERAL DERECHO': 'LATERAL IZQUIERDO',
  'LATERAL IZQUIERDO': 'LATERAL DERECHO',
};

export interface GeneratedDraftPhoto {
  id: string;
  fileName: string;
  base64: string;
  contentType: string;
  tag: string;
  modelUsed: string;
  copiedWithoutAi: boolean;
  audit?: AiFidelityAudit | null;
  elapsedMs: number;
  sourcePhotoPath?: string;
  deterministicHeaderApplied?: boolean;
}

interface LibraryReference extends AiReferencePhotoCandidate {
  isLocalUpload?: boolean;
}

interface StockPackAiGeneratorProps {
  packs: StockPhotoPack[];
  initialRepaintPack?: StockPhotoPack | null;
  onPackSaved: (savedDirPath: string) => Promise<void> | void;
  onPreviewPhoto?: (url: string) => void;
}

function defaultPlateForStyle(style: AiStudioStyle): string {
  if (style === 'lexus_select') return 'Lexus Select';
  if (style === 'neutro') return 'Grupo Bafer';
  return 'Toyota Ocasión';
}

interface MatchedTemplatePhoto {
  path?: string;
  headerPath?: string;
  flipFloor: boolean;
}

function findMatchingTemplatePhoto(
  templatePhotos: StockPhotoItem[],
  targetAngle: string
): MatchedTemplatePhoto {
  if (!templatePhotos.length) return { flipFloor: false };
  const upperTarget = targetAngle.toUpperCase();

  if (INTERIOR_TAG_RE.test(upperTarget)) {
    const interiorTpl = templatePhotos.find((p) =>
      INTERIOR_TAG_RE.test(`${p.tag || ''} ${p.fileName}`)
    );
    return { path: interiorTpl?.path, flipFloor: false };
  }

  if (/^DETALLE/i.test(upperTarget)) {
    return { flipFloor: false };
  }

  const exteriorPhotos = templatePhotos.filter(
    (p) => !INTERIOR_TAG_RE.test(`${p.tag || ''} ${p.fileName}`)
  );
  const headerPath = exteriorPhotos[0]?.path || templatePhotos[0]?.path;

  const exact = exteriorPhotos.find((p) => (p.tag || '').toUpperCase() === upperTarget);
  if (exact) return { path: exact.path, headerPath, flipFloor: false };

  const symmetricTag = SYMMETRIC_ANGLE_PAIR[upperTarget];
  if (symmetricTag) {
    const symmetric = exteriorPhotos.find((p) => (p.tag || '').toUpperCase() === symmetricTag);
    if (symmetric) return { path: symmetric.path, headerPath, flipFloor: true };
  }

  if (upperTarget.includes('TRASERA')) {
    const rear = exteriorPhotos.find((p) => /TRASERA/i.test(p.tag || ''));
    if (rear) {
      const rearTag = (rear.tag || '').toUpperCase();
      const flipFloor =
        (upperTarget.includes('DERECHA') && rearTag.includes('IZQUIERDA')) ||
        (upperTarget.includes('IZQUIERDA') && rearTag.includes('DERECHA'));
      return { path: rear.path, headerPath, flipFloor };
    }
  }
  if (upperTarget.includes('LATERAL')) {
    const side = exteriorPhotos.find((p) => /LATERAL/i.test(p.tag || ''));
    if (side) {
      const sideTag = (side.tag || '').toUpperCase();
      const flipFloor =
        (upperTarget.includes('DERECHO') && sideTag.includes('IZQUIERDO')) ||
        (upperTarget.includes('IZQUIERDO') && sideTag.includes('DERECHO'));
      return { path: side.path, headerPath, flipFloor };
    }
  }
  if (upperTarget.includes('FRONTAL') || upperTarget.includes('DELANTERA')) {
    const front =
      exteriorPhotos.find((p) => /DELANTERA|FRONTAL/i.test(p.tag || '')) || exteriorPhotos[0];
    return { path: front?.path, headerPath, flipFloor: false };
  }
  return { path: headerPath, headerPath, flipFloor: false };
}

function guessAngleFromFileName(fileName: string): string {
  const lower = fileName.toLowerCase();
  if (/cuentakil|odomet|cuadro|cluster|km/i.test(lower)) return 'CUENTAKILÓMETROS';
  if (/maletero|boot|trunk/i.test(lower)) return 'MALETERO';
  if (/asientos?.?tras|rear.?seat/i.test(lower)) return 'ASIENTOS TRASEROS';
  if (/asientos?.?del|front.?seat/i.test(lower)) return 'ASIENTOS DELANTEROS';
  if (/interior|salpicadero|cockpit|dash/i.test(lower)) return 'INTERIOR / SALPICADERO';
  if (/llanta|wheel|rim/i.test(lower)) return 'DETALLE LLANTA';
  if (/detalle|detail/i.test(lower)) return 'DETALLE';
  if (/diag.*tras.*izq/i.test(lower)) return 'DIAGONAL TRASERA IZQUIERDA';
  if (/diag.*tras.*der/i.test(lower)) return 'DIAGONAL TRASERA DERECHA';
  if (/trasera|rear|back/i.test(lower)) return 'TRASERA';
  if (/lateral.*der|right.?side/i.test(lower)) return 'LATERAL DERECHO';
  if (/lateral|side/i.test(lower)) return 'LATERAL IZQUIERDO';
  if (/diag.*del.*izq/i.test(lower)) return 'DIAGONAL DELANTERA IZQUIERDA';
  if (/frontal|front/i.test(lower)) return 'FRONTAL';
  return 'DIAGONAL DELANTERA DERECHA';
}

export const StockPackAiGenerator: React.FC<StockPackAiGeneratorProps> = ({
  packs,
  initialRepaintPack = null,
  onPackSaved,
  onPreviewPhoto,
}) => {
  const [mode, setMode] = useState<'new_vehicle' | 'repaint_pack'>(
    initialRepaintPack ? 'repaint_pack' : 'new_vehicle'
  );

  // Common metadata for target pack
  const [marca, setMarca] = useState(initialRepaintPack?.marca || '');
  const [modelo, setModelo] = useState(initialRepaintPack?.modelo || '');
  const [anio, setAnio] = useState(initialRepaintPack?.anio || '');
  const [version, setVersion] = useState(initialRepaintPack?.version || '');
  const [color, setColor] = useState('');

  // Mode A (New vehicle) options
  const [transmision, setTransmision] = useState<'AUTOMÁTICO' | 'MANUAL'>('AUTOMÁTICO');
  const [studioStyle, setStudioStyle] = useState<AiStudioStyle>('toyota_ocasion');
  const [plateText, setPlateText] = useState('Toyota Ocasión');
  const [notasAdicionales, setNotasAdicionales] = useState('');
  const [selectedAngles, setSelectedAngles] = useState<string[]>(PACK_PRESET_4);

  // Studio template photos loaded automatically from a real catalog pack matching studioStyle
  const [studioTemplatePhotos, setStudioTemplatePhotos] = useState<StockPhotoItem[]>([]);

  // Reference library (web per-angle + local uploads) & 1:1 per-slot assignment map (angle -> refId)
  const [searchingRefs, setSearchingRefs] = useState(false);
  const [searchingSlotAngle, setSearchingSlotAngle] = useState<string | null>(null);
  const [searchProgressText, setSearchProgressText] = useState<string | null>(null);
  const [references, setReferences] = useState<LibraryReference[]>([]);
  const [slotReferenceIds, setSlotReferenceIds] = useState<Record<string, string>>({});
  const [selectedNewVehicleColorRefId, setSelectedNewVehicleColorRefId] = useState<string | null>(null);
  const [searchedSources, setSearchedSources] = useState<string[]>([]);
  const [resolvedVehicleSpec, setResolvedVehicleSpec] = useState<AiVehicleVisualSpec | null>(null);
  const batchRefInputRef = useRef<HTMLInputElement>(null);
  const singleSlotRefInputRef = useRef<HTMLInputElement>(null);
  const singleSlotUploadTargetRef = useRef<string | null>(null);
  const searchCancelRequestedRef = useRef(false);

  // Mode B (Repaint existing pack) state
  const [sourcePackDir, setSourcePackDir] = useState<string>(initialRepaintPack?.dirPath || '');
  const [sourcePackPhotos, setSourcePackPhotos] = useState<StockPhotoItem[]>([]);
  const [loadingSourcePack, setLoadingSourcePack] = useState(false);
  const [preserveInteriorWithoutAi, setPreserveInteriorWithoutAi] = useState(true);
  const [searchingRepaintColor, setSearchingRepaintColor] = useState(false);
  const [repaintColorCandidates, setRepaintColorCandidates] = useState<LibraryReference[]>([]);
  const [selectedRepaintColorRefId, setSelectedRepaintColorRefId] = useState<string | null>(null);
  const [repaintColorSources, setRepaintColorSources] = useState<string[]>([]);
  const repaintColorUploadInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setResolvedVehicleSpec(null);
    setSelectedNewVehicleColorRefId(null);
    setRepaintColorCandidates([]);
    setSelectedRepaintColorRefId(null);
    setRepaintColorSources([]);
  }, [marca, modelo, anio, version, color, transmision, notasAdicionales, sourcePackDir]);

  // Generation & review state
  const [generating, setGenerating] = useState(false);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [generatedPhotos, setGeneratedPhotos] = useState<GeneratedDraftPhoto[]>([]);
  const [photoFeedbacks, setPhotoFeedbacks] = useState<Record<string, string>>({});
  const [savingPack, setSavingPack] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const cancelRequestedRef = useRef(false);

  const referenceById = useMemo(() => {
    const map = new Map<string, LibraryReference>();
    for (const r of references) map.set(r.id, r);
    return map;
  }, [references]);

  const effectiveNewVehicleColorRef = useMemo(() => {
    if (selectedNewVehicleColorRefId) {
      const explicit = referenceById.get(selectedNewVehicleColorRefId);
      if (explicit) return explicit;
    }
    const exactColorExteriors = references
      .filter(
        (r) =>
          !INTERIOR_TAG_RE.test(r.suggestedAngle || '') &&
          (r.colorMatches === true || (typeof r.matchesColor === 'number' && r.matchesColor >= 75))
      )
      .sort((a, b) => {
        const cDiff = (b.matchesColor ?? 0) - (a.matchesColor ?? 0);
        if (cDiff !== 0) return cDiff;
        const qDiff = (b.maquetacionQuality ?? 70) - (a.maquetacionQuality ?? 70);
        if (qDiff !== 0) return qDiff;
        return (b.matchScore ?? 0) - (a.matchScore ?? 0);
      });
    return exactColorExteriors[0] || null;
  }, [references, referenceById, selectedNewVehicleColorRefId]);

  const selectedRepaintColorRef = useMemo(
    () => repaintColorCandidates.find((c) => c.id === selectedRepaintColorRefId) || null,
    [repaintColorCandidates, selectedRepaintColorRefId]
  );

  // Sync when user clicks "Cambiar color (IA)" from catalog
  useEffect(() => {
    if (initialRepaintPack) {
      setMode('repaint_pack');
      setSourcePackDir(initialRepaintPack.dirPath);
      setMarca(initialRepaintPack.marca || '');
      setModelo(initialRepaintPack.modelo || '');
      setAnio(initialRepaintPack.anio || '');
      setVersion(initialRepaintPack.version || '');
      setColor('');
      setGeneratedPhotos([]);
      setError(null);
      setInfoMsg(null);
    }
  }, [initialRepaintPack]);

  const selectedSourcePack = useMemo(
    () => packs.find((p) => p.dirPath === sourcePackDir) || null,
    [packs, sourcePackDir]
  );

  useEffect(() => {
    if (mode !== 'repaint_pack' || !sourcePackDir) {
      setSourcePackPhotos([]);
      return;
    }
    let cancelled = false;
    setLoadingSourcePack(true);
    fetchStockPackPhotos(sourcePackDir, false)
      .then((photos) => {
        if (!cancelled) setSourcePackPhotos(photos);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err?.message || 'Error al cargar las fotos del lote origen');
      })
      .finally(() => {
        if (!cancelled) setLoadingSourcePack(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, sourcePackDir]);

  useEffect(() => {
    if (mode !== 'new_vehicle' || studioStyle === 'neutro' || packs.length === 0) {
      setStudioTemplatePhotos([]);
      return;
    }
    const targetBrand = studioStyle === 'lexus_select' ? 'LEXUS' : 'TOYOTA';
    const candidatePack =
      packs.find((p) => p.marca.toUpperCase() === targetBrand && p.photoCount >= 4) ||
      packs.find((p) => p.photoCount >= 4);
    if (!candidatePack) return;

    let cancelled = false;
    fetchStockPackPhotos(candidatePack.dirPath, true)
      .then((photos) => {
        if (!cancelled) setStudioTemplatePhotos(photos);
      })
      .catch(() => {
        if (!cancelled) setStudioTemplatePhotos([]);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, studioStyle, packs]);

  const handleSelectSourcePack = (dirPath: string) => {
    setSourcePackDir(dirPath);
    const pack = packs.find((p) => p.dirPath === dirPath);
    if (pack) {
      setMarca(pack.marca || '');
      setModelo(pack.modelo || '');
      setAnio(pack.anio || '');
      setVersion(pack.version || '');
    }
    setGeneratedPhotos([]);
    setError(null);
  };

  const handleStudioStyleChange = (nextStyle: AiStudioStyle) => {
    setStudioStyle(nextStyle);
    setPlateText(defaultPlateForStyle(nextStyle));
  };

  const toggleAngle = (angle: string) => {
    setSelectedAngles((prev) =>
      prev.includes(angle) ? prev.filter((a) => a !== angle) : [...prev, angle]
    );
  };

  const handleAssignSlotReference = (angle: string, refId: string) => {
    setSlotReferenceIds((prev) => {
      const next = { ...prev };
      if (!refId) {
        delete next[angle];
      } else {
        next[angle] = refId;
      }
      return next;
    });
  };

  const handleRemoveLibraryReference = (refId: string) => {
    setReferences((prev) => prev.filter((r) => r.id !== refId));
    setSlotReferenceIds((prev) => {
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (v !== refId) next[k] = v;
      }
      return next;
    });
  };

  const isExactColorRef = (ref?: Pick<LibraryReference, 'isLocalUpload' | 'colorMatches' | 'matchesColor'>): boolean =>
    Boolean(ref && (ref.isLocalUpload || ref.colorMatches === true || (typeof ref.matchesColor === 'number' && ref.matchesColor >= 75)));

  const isKnownWrongColorRef = (ref?: Pick<LibraryReference, 'isLocalUpload' | 'colorMatches' | 'matchesColor'>): boolean =>
    Boolean(ref && !ref.isLocalUpload && (ref.colorMatches === false || (typeof ref.matchesColor === 'number' && ref.matchesColor < 75)));

  const mergeSearchCandidates = (
    targetAngle: string,
    incoming: AiReferencePhotoCandidate[],
    sources: string[],
    stateRef: {
      refs: LibraryReference[];
      slots: Record<string, string>;
      sources: Set<string>;
      exactMatchedAngles: Set<string>;
      vehicleSpec: AiVehicleVisualSpec | null;
    },
    forceAssignTarget: boolean,
    incomingSpec?: AiVehicleVisualSpec | null
  ): number => {
    for (const s of sources) stateRef.sources.add(s);
    if (incomingSpec && !stateRef.vehicleSpec) {
      stateRef.vehicleSpec = incomingSpec;
      setResolvedVehicleSpec(incomingSpec);
    }

    const existingUrls = new Set(stateRef.refs.map((r) => r.sourceUrl));
    const added: LibraryReference[] = [];
    for (const c of incoming) {
      if (existingUrls.has(c.sourceUrl)) continue;
      existingUrls.add(c.sourceUrl);
      added.push({ ...c });
    }

    if (added.length > 0) {
      stateRef.refs = [...stateRef.refs, ...added];
    }

    const hasRequestedColor = Boolean(color.trim());
    const compareExteriorAware = (
      a: AiReferencePhotoCandidate,
      b: AiReferencePhotoCandidate,
      isInterior: boolean
    ): number => {
      if (!isInterior && hasRequestedColor) {
        const colorTierA = isExactColorRef(a) ? 0 : isKnownWrongColorRef(a) ? 2 : 1;
        const colorTierB = isExactColorRef(b) ? 0 : isKnownWrongColorRef(b) ? 2 : 1;
        if (colorTierA !== colorTierB) return colorTierA - colorTierB;
      }
      return (b.matchScore ?? 0) - (a.matchScore ?? 0);
    };

    const targetIsInterior = INTERIOR_TAG_RE.test(targetAngle);
    if (targetAngle) {
      const poolForAngle = (added.length > 0 ? added : incoming).filter(
        (c) => INTERIOR_TAG_RE.test(c.suggestedAngle) === targetIsInterior
      );
      const sortedExact = poolForAngle
        .filter((c) => c.suggestedAngle.toUpperCase() === targetAngle)
        .sort((a, b) => compareExteriorAware(a, b, targetIsInterior));
      const exactMatch = sortedExact[0];
      const COMPATIBLE_ANGLE_FALLBACKS: Record<string, string[]> = {
        'DIAGONAL DELANTERA DERECHA': ['FRONTAL', 'DIAGONAL DELANTERA IZQUIERDA'],
        FRONTAL: ['DIAGONAL DELANTERA DERECHA', 'DIAGONAL DELANTERA IZQUIERDA'],
        'DIAGONAL DELANTERA IZQUIERDA': ['DIAGONAL DELANTERA DERECHA', 'FRONTAL'],
        'LATERAL DERECHO': ['LATERAL IZQUIERDO'],
        'LATERAL IZQUIERDO': ['LATERAL DERECHO'],
        TRASERA: ['DIAGONAL TRASERA DERECHA', 'DIAGONAL TRASERA IZQUIERDA'],
        'DIAGONAL TRASERA DERECHA': ['TRASERA', 'DIAGONAL TRASERA IZQUIERDA'],
        'DIAGONAL TRASERA IZQUIERDA': ['TRASERA', 'DIAGONAL TRASERA DERECHA'],
        'INTERIOR / SALPICADERO': ['ASIENTOS DELANTEROS', 'CUENTAKILÓMETROS'],
        'ASIENTOS DELANTEROS': ['INTERIOR / SALPICADERO', 'ASIENTOS TRASEROS'],
        'ASIENTOS TRASEROS': ['ASIENTOS DELANTEROS', 'INTERIOR / SALPICADERO'],
        'DETALLE LLANTA': ['DETALLE', 'LATERAL IZQUIERDO', 'LATERAL DERECHO'],
        CUENTAKILÓMETROS: ['INTERIOR / SALPICADERO'],
      };
      const compatList = COMPATIBLE_ANGLE_FALLBACKS[targetAngle] || [];
      const bestCompatible = poolForAngle
        .filter((c) => compatList.includes(c.suggestedAngle.toUpperCase()))
        .sort((a, b) => compareExteriorAware(a, b, targetIsInterior))[0];
      const bestSameDomain = [...poolForAngle].sort((a, b) =>
        compareExteriorAware(a, b, targetIsInterior)
      )[0];
      const bestForTarget = exactMatch || (forceAssignTarget ? bestCompatible || bestSameDomain : undefined);

      if (bestForTarget) {
        const storedRef = stateRef.refs.find((r) => r.sourceUrl === bestForTarget.sourceUrl);
        const currentId = stateRef.slots[targetAngle];
        const currentRef = currentId ? stateRef.refs.find((r) => r.id === currentId) : undefined;
        const wouldDowngradeColor =
          !targetIsInterior &&
          hasRequestedColor &&
          Boolean(currentRef && isExactColorRef(currentRef)) &&
          Boolean(storedRef && isKnownWrongColorRef(storedRef));
        const upgradesWrongColor =
          !targetIsInterior &&
          hasRequestedColor &&
          Boolean(currentRef && isKnownWrongColorRef(currentRef)) &&
          Boolean(storedRef && isExactColorRef(storedRef));
        const shouldUpgradeExisting =
          Boolean(exactMatch) &&
          Boolean(currentRef) &&
          !wouldDowngradeColor &&
          (upgradesWrongColor ||
            currentRef!.suggestedAngle.toUpperCase() !== targetAngle ||
            (storedRef?.matchScore ?? 0) > (currentRef!.matchScore ?? 0) + 5);

        if (storedRef && !wouldDowngradeColor && (forceAssignTarget || !currentId || shouldUpgradeExisting)) {
          stateRef.slots = { ...stateRef.slots, [targetAngle]: storedRef.id };
          const exactColorOk = targetIsInterior || !hasRequestedColor || !isKnownWrongColorRef(storedRef);
          if (exactMatch && exactColorOk) {
            stateRef.exactMatchedAngles.add(targetAngle);
          }
        }
      }
    }

    // Global pool reassignment: opportunistically fill unassigned slots OR upgrade non-exact / wrong-color slots when a better exact match arrives
    const refMap = new Map(stateRef.refs.map((r) => [r.id, r]));
    const usedIds = new Set(Object.values(stateRef.slots).filter(Boolean));
    const sortedAdded = [...added].sort((a, b) => {
      const aInt = INTERIOR_TAG_RE.test(a.suggestedAngle || '');
      const bInt = INTERIOR_TAG_RE.test(b.suggestedAngle || '');
      if (!aInt && !bInt && hasRequestedColor) {
        const cA = isExactColorRef(a) ? 0 : isKnownWrongColorRef(a) ? 2 : 1;
        const cB = isExactColorRef(b) ? 0 : isKnownWrongColorRef(b) ? 2 : 1;
        if (cA !== cB) return cA - cB;
      }
      return (b.matchScore ?? 0) - (a.matchScore ?? 0);
    });
    for (const ref of sortedAdded) {
      if (usedIds.has(ref.id)) continue;
      const matchedAngle = ALL_16_STOCK_ANGLES.find((a) => a === ref.suggestedAngle.toUpperCase());
      if (!matchedAngle || matchedAngle === 'OTRA') continue;
      const angleIsInterior = INTERIOR_TAG_RE.test(matchedAngle);
      const existingId = stateRef.slots[matchedAngle];
      const existingRef = existingId ? refMap.get(existingId) : undefined;
      const wouldDowngradeColor =
        !angleIsInterior &&
        hasRequestedColor &&
        Boolean(existingRef && isExactColorRef(existingRef)) &&
        isKnownWrongColorRef(ref);
      const upgradesWrongColor =
        !angleIsInterior &&
        hasRequestedColor &&
        Boolean(existingRef && isKnownWrongColorRef(existingRef)) &&
        isExactColorRef(ref);
      const canFillOrUpgrade =
        !wouldDowngradeColor &&
        (!existingRef ||
          upgradesWrongColor ||
          existingRef.suggestedAngle.toUpperCase() !== matchedAngle ||
          (!existingRef.isLocalUpload && (ref.matchScore ?? 0) > (existingRef.matchScore ?? 0) + 10));

      if (canFillOrUpgrade) {
        if (existingId) usedIds.delete(existingId);
        stateRef.slots = { ...stateRef.slots, [matchedAngle]: ref.id };
        const exactColorOk = angleIsInterior || !hasRequestedColor || !isKnownWrongColorRef(ref);
        if (exactColorOk) {
          stateRef.exactMatchedAngles.add(matchedAngle);
        }
        usedIds.add(ref.id);
      }
    }

    setReferences([...stateRef.refs]);
    setSlotReferenceIds({ ...stateRef.slots });
    setSearchedSources(Array.from(stateRef.sources));
    return added.length;
  };

  const handleSearchReferences = async () => {
    if (!marca.trim() || !modelo.trim()) {
      setError('Introduce al menos Marca y Modelo antes de buscar fotos de referencia.');
      return;
    }

    const activeOrdered = ALL_16_STOCK_ANGLES.filter((a) => selectedAngles.includes(a));
    if (activeOrdered.length === 0) {
      setError('Selecciona al menos un ángulo abajo antes de buscar referencias por posición.');
      return;
    }

    // Search missing active angles first; if all active angles already have a ref, re-search all active angles for fresh options
    const missingAngles = activeOrdered.filter(
      (a) => !(slotReferenceIds[a] && referenceById.has(slotReferenceIds[a]))
    );
    const queue = missingAngles.length > 0 ? missingAngles : activeOrdered;
    const isFreshRefresh = missingAngles.length === 0;

    searchCancelRequestedRef.current = false;
    setSearchingRefs(true);
    setError(null);
    setInfoMsg(null);

    const stateRef = {
      refs: [...references],
      slots: { ...slotReferenceIds },
      sources: new Set<string>(searchedSources),
      exactMatchedAngles: new Set<string>(),
      vehicleSpec: resolvedVehicleSpec,
    };

    let completed = 0;
    let totalNewAdded = 0;
    let failedCount = 0;
    const CONCURRENCY = 2;

    try {
      // Stage 0: When a target color is set and exterior angles are requested, seed with a dedicated colorFocus search
      // so real exact-color listings & OEM color galleries immediately lock the paint shade and cover multiple exterior angles
      const hasExteriorInQueue = queue.some((a) => !INTERIOR_TAG_RE.test(a));
      if (color.trim() && hasExteriorInQueue && !searchCancelRequestedRef.current) {
        setSearchProgressText(`Buscando fotos reales en color "${color.trim()}"...`);
        try {
          const excludeUrls = stateRef.refs
            .filter((r) => !r.isLocalUpload && r.sourceUrl.startsWith('http'))
            .map((r) => r.sourceUrl);
          const colorSeedRes = await searchAiReferencePhotos({
            marca: marca.trim(),
            modelo: modelo.trim(),
            anio: anio.trim() || undefined,
            version: version.trim() || undefined,
            color: color.trim(),
            transmision,
            notasAdicionales: notasAdicionales.trim() || undefined,
            colorFocus: true,
            maxResults: 10,
            excludeUrls,
            vehicleSpec: stateRef.vehicleSpec || undefined,
          });
          totalNewAdded += mergeSearchCandidates(
            '',
            colorSeedRes.candidates,
            colorSeedRes.searchedSources,
            stateRef,
            false,
            colorSeedRes.vehicleSpec
          );
        } catch {
          // Best-effort color seed; continue with per-angle searches
        }
      }

      for (let i = 0; i < queue.length; i += CONCURRENCY) {
        if (searchCancelRequestedRef.current) break;
        const batch = queue.slice(i, i + CONCURRENCY).filter((angle) => {
          // Skip if an earlier gallery or Stage 0 color seed already gave us an exact (and color-matched) hit for this angle
          if (!isFreshRefresh && stateRef.exactMatchedAngles.has(angle)) {
            completed++;
            return false;
          }
          return true;
        });

        if (batch.length === 0) continue;

        setSearchProgressText(
          `Buscando referencias (${Math.min(completed + 1, queue.length)}/${queue.length}): ${batch.join(' + ')}...`
        );

        await Promise.all(
          batch.map(async (angle) => {
            if (searchCancelRequestedRef.current) return;
            try {
              const excludeUrls = stateRef.refs
                .filter((r) => !r.isLocalUpload && r.sourceUrl.startsWith('http'))
                .map((r) => r.sourceUrl);
              const res = await searchAiReferencePhotos({
                marca: marca.trim(),
                modelo: modelo.trim(),
                anio: anio.trim() || undefined,
                version: version.trim() || undefined,
                color: color.trim() || undefined,
                transmision,
                notasAdicionales: notasAdicionales.trim() || undefined,
                targetAngle: angle,
                maxResults: 4,
                excludeUrls,
                vehicleSpec: stateRef.vehicleSpec || undefined,
              });
              totalNewAdded += mergeSearchCandidates(
                angle,
                res.candidates,
                res.searchedSources,
                stateRef,
                isFreshRefresh,
                res.vehicleSpec
              );
            } catch {
              failedCount++;
            } finally {
              completed++;
            }
          })
        );
      }

      const assignedActive = activeOrdered.filter((a) => Boolean(stateRef.slots[a])).length;
      if (searchCancelRequestedRef.current) {
        setInfoMsg(
          `Búsqueda detenida. Conservadas ${stateRef.refs.length} referencias (${assignedActive}/${activeOrdered.length} posiciones seleccionadas cubiertas).`
        );
      } else if (totalNewAdded === 0 && stateRef.refs.length === 0) {
        setInfoMsg(
          'No se encontraron fotos de prensa descargables para esa búsqueda exacta. Puedes buscar en un ángulo concreto o subir referencias propias.'
        );
      } else {
        setInfoMsg(
          `Búsqueda por posición completada: ${assignedActive}/${activeOrdered.length} ángulos seleccionados con referencia (${totalNewAdded} nuevas fotos reales añadidas). Puedes pulsar la lupa en cualquier ángulo concreto para buscar más opciones.`
        );
      }
      if (failedCount > 0 && totalNewAdded === 0) {
        setError('Algunas búsquedas por posición fallaron temporalmente. Puedes reintentar ángulo a ángulo con el botón de lupa.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error al buscar fotos de referencia en la web.');
    } finally {
      setSearchingRefs(false);
      setSearchProgressText(null);
    }
  };

  const handleSearchSingleSlot = async (angle: string) => {
    if (!marca.trim() || !modelo.trim()) {
      setError('Introduce al menos Marca y Modelo antes de buscar una referencia para este ángulo.');
      return;
    }
    setSearchingSlotAngle(angle);
    setError(null);
    setInfoMsg(null);
    try {
      const stateRef = {
        refs: [...references],
        slots: { ...slotReferenceIds },
        sources: new Set<string>(searchedSources),
        exactMatchedAngles: new Set<string>(),
        vehicleSpec: resolvedVehicleSpec,
      };
      const excludeUrls = stateRef.refs
        .filter((r) => !r.isLocalUpload && r.sourceUrl.startsWith('http'))
        .map((r) => r.sourceUrl);

      const res = await searchAiReferencePhotos({
        marca: marca.trim(),
        modelo: modelo.trim(),
        anio: anio.trim() || undefined,
        version: version.trim() || undefined,
        color: color.trim() || undefined,
        transmision,
        notasAdicionales: notasAdicionales.trim() || undefined,
        targetAngle: angle,
        maxResults: 5,
        excludeUrls,
        vehicleSpec: stateRef.vehicleSpec || undefined,
      });

      const addedCount = mergeSearchCandidates(
        angle,
        res.candidates,
        res.searchedSources,
        stateRef,
        true,
        res.vehicleSpec
      );
      setSelectedAngles((prev) => (prev.includes(angle) ? prev : [...prev, angle]));

      if (addedCount === 0 && res.candidates.length === 0) {
        setInfoMsg(
          `No se encontraron fotos nuevas específicas para "${angle}". Puedes elegir otra de la galería o subir una propia en ese hueco.`
        );
      } else {
        setInfoMsg(
          `Encontradas ${addedCount || res.candidates.length} referencias nuevas para "${angle}" y asignada la mejor coincidencia.`
        );
      }
    } catch (err: any) {
      setError(err?.message || `Error al buscar referencia para ${angle}.`);
    } finally {
      setSearchingSlotAngle(null);
    }
  };

  const handleUploadBatchReferences = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const limitedFiles = Array.from(files).slice(0, 16);

    limitedFiles.forEach((file, idx) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        if (!dataUrl) return;
        const guess = guessAngleFromFileName(file.name);
        const newRef: LibraryReference = {
          id: `local-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          sourceUrl: file.name,
          sourceDomain: 'Subida local',
          dataUrl,
          contentType: file.type || 'image/jpeg',
          suggestedAngle: guess,
          description: file.name,
          matchesVehicle: true,
          isLocalUpload: true,
        };
        setReferences((prev) => [newRef, ...prev]);
        setSlotReferenceIds((prev) => {
          if (!prev[guess]) {
            return { ...prev, [guess]: newRef.id };
          }
          // Find first unassigned slot among the 16 canonical angles
          const freeSlot = ALL_16_STOCK_ANGLES.find((a) => !prev[a]);
          return freeSlot ? { ...prev, [freeSlot]: newRef.id } : prev;
        });
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const triggerSingleSlotUpload = (angle: string) => {
    singleSlotUploadTargetRef.current = angle;
    singleSlotRefInputRef.current?.click();
  };

  const handleSingleSlotFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetAngle = singleSlotUploadTargetRef.current;
    e.target.value = '';
    if (!file || !targetAngle) return;

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      const newRef: LibraryReference = {
        id: `slot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sourceUrl: file.name,
        sourceDomain: 'Subida local',
        dataUrl,
        contentType: file.type || 'image/jpeg',
        suggestedAngle: targetAngle,
        description: file.name,
        matchesVehicle: true,
        isLocalUpload: true,
      };
      setReferences((prev) => [newRef, ...prev]);
      setSlotReferenceIds((prev) => ({ ...prev, [targetAngle]: newRef.id }));
      setSelectedAngles((prev) => (prev.includes(targetAngle) ? prev : [...prev, targetAngle]));
    };
    reader.readAsDataURL(file);
  };

  const handleSearchRepaintColorReferences = async () => {
    const cleanMarca = marca.trim();
    const cleanModelo = modelo.trim();
    const cleanColor = color.trim();
    if (!cleanMarca || !cleanModelo || !cleanColor) {
      setError('Introduce Marca, Modelo y Nuevo Color antes de buscar fotos de referencia del color.');
      return;
    }

    setSearchingRepaintColor(true);
    setError(null);
    setInfoMsg(null);
    try {
      const excludeUrls = repaintColorCandidates
        .filter((r) => !r.isLocalUpload && r.sourceUrl.startsWith('http'))
        .map((r) => r.sourceUrl);

      const res = await searchAiReferencePhotos({
        marca: cleanMarca,
        modelo: cleanModelo,
        anio: anio.trim() || undefined,
        version: version.trim() || undefined,
        color: cleanColor,
        colorFocus: true,
        maxResults: 8,
        excludeUrls,
        vehicleSpec: resolvedVehicleSpec || undefined,
      });

      if (res.vehicleSpec) {
        setResolvedVehicleSpec(res.vehicleSpec);
      }

      const exteriorIncoming = (res.candidates || [])
        .filter((c) => !INTERIOR_TAG_RE.test(c.suggestedAngle || ''))
        .sort((a, b) => {
          const colorDiff = (b.matchesColor ?? b.matchScore ?? 0) - (a.matchesColor ?? a.matchScore ?? 0);
          if (colorDiff !== 0) return colorDiff;
          return (b.matchScore ?? 0) - (a.matchScore ?? 0);
        });

      const existingUrls = new Set(repaintColorCandidates.map((c) => c.sourceUrl));
      const fresh = exteriorIncoming.filter((c) => !existingUrls.has(c.sourceUrl));
      const merged = [...repaintColorCandidates, ...fresh];
      setRepaintColorCandidates(merged);
      setRepaintColorSources((prev) => Array.from(new Set([...prev, ...(res.searchedSources || [])])));

      if (fresh.length === 0 && merged.length === 0) {
        setInfoMsg(
          `No se encontraron fotos exteriores en "${cleanColor}". Prueba a afinar el nombre del color o sube una foto real del coche en ese color.`
        );
      } else {
        setInfoMsg(
          `Encontradas ${fresh.length || merged.length} foto(s) exteriores en "${cleanColor}". Selecciona obligatoriamente la que muestre el tono exacto que quieres aplicar.`
        );
      }
    } catch (err: any) {
      setError(err?.message || 'Error al buscar fotos de referencia para el nuevo color.');
    } finally {
      setSearchingRepaintColor(false);
    }
  };

  const handleRepaintColorFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      const localRef: LibraryReference = {
        id: `color-local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sourceUrl: file.name,
        sourceDomain: 'Subida local',
        dataUrl,
        contentType: file.type || 'image/jpeg',
        suggestedAngle: 'DIAGONAL DELANTERA DERECHA',
        description: `Referencia de color (${file.name})`,
        matchesVehicle: true,
        matchesColor: 100,
        matchScore: 100,
        colorMatches: true,
        isLocalUpload: true,
      };
      setRepaintColorCandidates((prev) => [localRef, ...prev]);
      setSelectedRepaintColorRefId(localRef.id);
      setError(null);
      setInfoMsg(`Foto "${file.name}" fijada como referencia exacta del nuevo color.`);
    };
    reader.readAsDataURL(file);
  };

  const resolveReferenceForSlot = (angle: string): LibraryReference | undefined => {
    const assignedId = slotReferenceIds[angle];
    if (assignedId) {
      return referenceById.get(assignedId);
    }
    return undefined;
  };

  const handleGeneratePack = async () => {
    const cleanMarca = marca.trim().toUpperCase();
    const cleanModelo = modelo.trim().toUpperCase();
    const cleanVersion = version.trim().toUpperCase();
    const cleanColor = color.trim().toUpperCase();

    if (!cleanMarca || !cleanModelo || !cleanVersion || !cleanColor) {
      setError('Marca, Modelo, Versión y Color son obligatorios para generar el lote.');
      return;
    }

    if (mode === 'repaint_pack') {
      if (!selectedSourcePack || sourcePackPhotos.length === 0) {
        setError('Selecciona un lote origen con fotos para cambiar de color.');
        return;
      }
      if (exteriorRepaintCount > 0 && !selectedRepaintColorRef) {
        setError(
          'Debes buscar y seleccionar obligatoriamente una foto de referencia del nuevo color antes de generar el lote.'
        );
        return;
      }
    } else if (selectedAngles.length === 0) {
      setError('Selecciona al menos un ángulo para generar.');
      return;
    }

    cancelRequestedRef.current = false;
    setGenerating(true);
    setError(null);
    setInfoMsg(null);
    setGeneratedPhotos([]);

    const drafts: GeneratedDraftPhoto[] = [];

    try {
      if (mode === 'repaint_pack') {
        const repaintColorRefPayload = selectedRepaintColorRef
          ? [
              {
                base64: selectedRepaintColorRef.dataUrl,
                contentType: selectedRepaintColorRef.contentType,
                role: 'color_ref' as const,
              },
            ]
          : undefined;

        for (let i = 0; i < sourcePackPhotos.length; i++) {
          if (cancelRequestedRef.current) break;
          const srcPhoto = sourcePackPhotos[i];
          const tag = (srcPhoto.tag || 'OTRA').toUpperCase();
          setProgressText(`Procesando ${i + 1} de ${sourcePackPhotos.length}: ${tag}...`);

          const res = await generateAiStockPackPhoto({
            mode: 'repaint_pack',
            marca: cleanMarca,
            modelo: cleanModelo,
            anio: anio.trim().toUpperCase() || 'TODOS',
            version: cleanVersion,
            color: cleanColor,
            angleTag: tag,
            sourcePhotoPath: srcPhoto.path,
            preserveInteriorWithoutAi,
            vehicleSpec: resolvedVehicleSpec || undefined,
            referenceImages: repaintColorRefPayload,
          });

          const item: GeneratedDraftPhoto = {
            id: `gen-${Date.now()}-${i}`,
            fileName: `${String(i + 1).padStart(2, '0')}_${tag.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.jpg`,
            base64: res.base64,
            contentType: res.contentType || 'image/jpeg',
            tag: res.tag || tag,
            modelUsed: res.modelUsed,
            copiedWithoutAi: res.copiedWithoutAi,
            audit: res.audit,
            elapsedMs: res.elapsedMs,
            sourcePhotoPath: srcPhoto.path,
            deterministicHeaderApplied: res.deterministicHeaderApplied,
          };
          drafts.push(item);
          setGeneratedPhotos([...drafts]);
        }
      } else {
        // Order angles in canonical order, ensuring DIAGONAL DELANTERA DERECHA / FRONTAL generates first as consistency anchor
        const orderedAngles = ALL_16_STOCK_ANGLES.filter((a) => selectedAngles.includes(a));

        let frontAnchorBase64: string | null = null;

        for (let i = 0; i < orderedAngles.length; i++) {
          if (cancelRequestedRef.current) break;
          const angle = orderedAngles[i];
          setProgressText(`Generando ${i + 1} de ${orderedAngles.length} en 2K: ${angle}...`);

          const refImages: Array<{ base64: string; contentType?: string; role?: 'angle_ref' | 'anchor_front' | 'color_ref' }> = [];
          const slotRef = resolveReferenceForSlot(angle);
          const isExteriorOrDetailAngle = !INTERIOR_TAG_RE.test(angle);
          if (slotRef) {
            refImages.push({
              base64: slotRef.dataUrl,
              contentType: slotRef.contentType,
              role: 'angle_ref',
            });
          }
          if (
            isExteriorOrDetailAngle &&
            effectiveNewVehicleColorRef &&
            (!slotRef || slotRef.id !== effectiveNewVehicleColorRef.id)
          ) {
            refImages.push({
              base64: effectiveNewVehicleColorRef.dataUrl,
              contentType: effectiveNewVehicleColorRef.contentType,
              role: 'color_ref',
            });
          }
          if (frontAnchorBase64 && isExteriorOrDetailAngle) {
            refImages.push({
              base64: frontAnchorBase64,
              contentType: 'image/jpeg',
              role: 'anchor_front',
            });
          }

          const matchedTemplate =
            studioStyle !== 'neutro'
              ? findMatchingTemplatePhoto(studioTemplatePhotos, angle)
              : { flipFloor: false };

          const res = await generateAiStockPackPhoto({
            mode: 'new_vehicle',
            marca: cleanMarca,
            modelo: cleanModelo,
            anio: anio.trim().toUpperCase() || 'TODOS',
            version: cleanVersion,
            color: cleanColor,
            angleTag: angle,
            transmision,
            notasAdicionales: notasAdicionales.trim() || undefined,
            studioStyle,
            plateText: plateText.trim() || defaultPlateForStyle(studioStyle),
            templatePhotoPath: matchedTemplate.path,
            headerTemplatePhotoPath: matchedTemplate.headerPath,
            flipTemplateFloor: matchedTemplate.flipFloor,
            vehicleSpec: resolvedVehicleSpec || undefined,
            referenceImages: refImages,
          });

          if (!frontAnchorBase64 && /DELANTERA|FRONTAL/i.test(angle)) {
            frontAnchorBase64 = res.base64;
          }

          const item: GeneratedDraftPhoto = {
            id: `gen-${Date.now()}-${i}`,
            fileName: `${String(i + 1).padStart(2, '0')}_${angle.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.jpg`,
            base64: res.base64,
            contentType: res.contentType || 'image/jpeg',
            tag: res.tag || angle,
            modelUsed: res.modelUsed,
            copiedWithoutAi: res.copiedWithoutAi,
            audit: res.audit,
            elapsedMs: res.elapsedMs,
            deterministicHeaderApplied: res.deterministicHeaderApplied,
          };
          drafts.push(item);
          setGeneratedPhotos([...drafts]);
        }
      }

      if (cancelRequestedRef.current) {
        setInfoMsg(`Generación detenida. Conservadas ${drafts.length} fotos generadas hasta el momento.`);
      } else {
        setInfoMsg(
          `Lote de ${drafts.length} foto(s) generado en 2K. Revisa cada ángulo (puedes regenerar o descartar cualquiera) y pulsa "Guardar Lote en Catálogo".`
        );
      }
    } catch (err: any) {
      setError(err?.message || 'Error durante la generación del lote con IA.');
    } finally {
      setGenerating(false);
      setProgressText(null);
    }
  };

  const handleRegenerateSingle = async (target: GeneratedDraftPhoto) => {
    setRegeneratingId(target.id);
    setError(null);
    const feedback = (photoFeedbacks[target.id] || '').trim() || undefined;
    try {
      const cleanMarca = marca.trim().toUpperCase();
      const cleanModelo = modelo.trim().toUpperCase();
      const cleanVersion = version.trim().toUpperCase();
      const cleanColor = color.trim().toUpperCase();

      if (mode === 'repaint_pack' && target.sourcePhotoPath) {
        const res = await generateAiStockPackPhoto({
          mode: 'repaint_pack',
          marca: cleanMarca,
          modelo: cleanModelo,
          anio: anio.trim().toUpperCase() || 'TODOS',
          version: cleanVersion,
          color: cleanColor,
          angleTag: target.tag,
          sourcePhotoPath: target.sourcePhotoPath,
          preserveInteriorWithoutAi,
          vehicleSpec: resolvedVehicleSpec || undefined,
          referenceImages: selectedRepaintColorRef
            ? [
                {
                  base64: selectedRepaintColorRef.dataUrl,
                  contentType: selectedRepaintColorRef.contentType,
                  role: 'color_ref',
                },
              ]
            : undefined,
          regenerationFeedback: feedback,
          previousGeneratedBase64: feedback ? target.base64 : undefined,
        });
        setGeneratedPhotos((prev) =>
          prev.map((p) =>
            p.id === target.id
              ? {
                  ...p,
                  base64: res.base64,
                  contentType: res.contentType,
                  modelUsed: res.modelUsed,
                  audit: res.audit,
                  elapsedMs: res.elapsedMs,
                  deterministicHeaderApplied: res.deterministicHeaderApplied,
                }
              : p
          )
        );
      } else {
        const refImages: Array<{ base64: string; contentType?: string; role?: 'angle_ref' | 'anchor_front' | 'color_ref' }> = [];
        const slotRef = resolveReferenceForSlot(target.tag);
        const isExteriorOrDetailAngle = !INTERIOR_TAG_RE.test(target.tag);
        if (slotRef) {
          refImages.push({ base64: slotRef.dataUrl, contentType: slotRef.contentType, role: 'angle_ref' });
        }
        if (
          isExteriorOrDetailAngle &&
          effectiveNewVehicleColorRef &&
          (!slotRef || slotRef.id !== effectiveNewVehicleColorRef.id)
        ) {
          refImages.push({
            base64: effectiveNewVehicleColorRef.dataUrl,
            contentType: effectiveNewVehicleColorRef.contentType,
            role: 'color_ref',
          });
        }
        const existingFront = generatedPhotos.find(
          (p) => p.id !== target.id && /DELANTERA|FRONTAL/i.test(p.tag)
        );
        if (existingFront && isExteriorOrDetailAngle) {
          refImages.push({ base64: existingFront.base64, contentType: 'image/jpeg', role: 'anchor_front' });
        }
        const matchedTemplate =
          studioStyle !== 'neutro'
            ? findMatchingTemplatePhoto(studioTemplatePhotos, target.tag)
            : { flipFloor: false };

        const res = await generateAiStockPackPhoto({
          mode: 'new_vehicle',
          marca: cleanMarca,
          modelo: cleanModelo,
          anio: anio.trim().toUpperCase() || 'TODOS',
          version: cleanVersion,
          color: cleanColor,
          angleTag: target.tag,
          transmision,
          notasAdicionales: notasAdicionales.trim() || undefined,
          studioStyle,
          plateText: plateText.trim() || defaultPlateForStyle(studioStyle),
          templatePhotoPath: matchedTemplate.path,
          headerTemplatePhotoPath: matchedTemplate.headerPath,
          flipTemplateFloor: matchedTemplate.flipFloor,
          vehicleSpec: resolvedVehicleSpec || undefined,
          referenceImages: refImages,
          regenerationFeedback: feedback,
          previousGeneratedBase64: feedback ? target.base64 : undefined,
        });
        setGeneratedPhotos((prev) =>
          prev.map((p) =>
            p.id === target.id
              ? {
                  ...p,
                  base64: res.base64,
                  contentType: res.contentType,
                  modelUsed: res.modelUsed,
                  audit: res.audit,
                  elapsedMs: res.elapsedMs,
                  deterministicHeaderApplied: res.deterministicHeaderApplied,
                }
              : p
          )
        );
      }
      if (feedback) {
        setInfoMsg(`Foto "${target.tag}" corregida aplicando tu feedback: "${feedback}".`);
      }
    } catch (err: any) {
      setError(err?.message || `Error al regenerar ${target.tag}`);
    } finally {
      setRegeneratingId(null);
    }
  };

  const handleSavePackToCatalog = async () => {
    if (generatedPhotos.length === 0) return;
    const cleanMarca = marca.trim().toUpperCase();
    const cleanModelo = modelo.trim().toUpperCase();
    const cleanAnio = anio.trim().toUpperCase() || 'TODOS';
    const cleanVersion = version.trim().toUpperCase();
    const cleanColor = color.trim().toUpperCase();

    if (!cleanMarca || !cleanModelo || !cleanVersion || !cleanColor) {
      setError('Completa Marca, Modelo, Versión y Color antes de guardar.');
      return;
    }

    setSavingPack(true);
    setError(null);
    try {
      const res = await uploadStockPhotosPack({
        marca: cleanMarca,
        modelo: cleanModelo,
        anio: cleanAnio,
        version: cleanVersion,
        color: cleanColor,
        files: generatedPhotos.map((p) => ({
          fileName: p.fileName,
          base64: p.base64,
          contentType: p.contentType,
          tag: p.tag,
        })),
      });
      await onPackSaved(res.dirPath);
    } catch (err: any) {
      setError(err?.message || 'Error al guardar el lote generado en el catálogo.');
    } finally {
      setSavingPack(false);
    }
  };

  const assignedRefsCount = ALL_16_STOCK_ANGLES.filter(
    (angle) => Boolean(slotReferenceIds[angle] && referenceById.has(slotReferenceIds[angle]))
  ).length;
  const activeAssignedRefsCount = selectedAngles.filter(
    (angle) => Boolean(slotReferenceIds[angle] && referenceById.has(slotReferenceIds[angle]))
  ).length;
  const exteriorRepaintCount = sourcePackPhotos.filter(
    (p) => !preserveInteriorWithoutAi || !INTERIOR_TAG_RE.test(`${p.tag || ''} ${p.fileName}`)
  ).length;
  const copiedInteriorCount = sourcePackPhotos.length - exteriorRepaintCount;
  const requiresRepaintColorRef = mode === 'repaint_pack' && exteriorRepaintCount > 0;

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm space-y-6" data-testid="ai-pack-generator">
      {/* Input oculto para subir referencia específica 1:1 en cualquier ángulo */}
      <input
        ref={singleSlotRefInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleSingleSlotFileChange}
        className="hidden"
      />
      {/* Input oculto para subir referencia obligatoria de color en modo repintado */}
      <input
        ref={repaintColorUploadInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleRepaintColorFileChange}
        className="hidden"
      />

      {/* Cabecera */}
      <div className="border-b border-gray-100 pb-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-black text-gray-900 uppercase">
              Generador IA de Lotes de Stock (2K · hasta 16 fotos)
            </h3>
            <span className="px-2 py-0.5 text-[10px] font-black uppercase rounded-full bg-red-50 text-toyota-red border border-red-200">
              Gemini 3 Pro Image
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Genera hasta las 16 fotos estándar de exposición en 2K asignando hasta 16 referencias reales (1 por cada foto), o cambia el color de un lote existente conservando sus interiores originales.
          </p>
        </div>
      </div>

      {/* Selector de modo */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => {
            setMode('new_vehicle');
            setGeneratedPhotos([]);
            setError(null);
            setInfoMsg(null);
          }}
          className={`p-4 rounded-2xl border text-left transition cursor-pointer flex items-start gap-3 ${
            mode === 'new_vehicle'
              ? 'border-toyota-red bg-red-50/40 ring-2 ring-toyota-red/15'
              : 'border-gray-200 hover:border-gray-300 bg-gray-50/40'
          }`}
        >
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              mode === 'new_vehicle' ? 'bg-toyota-red text-white' : 'bg-white text-gray-500 border border-gray-200'
            }`}
          >
            <Car size={18} />
          </div>
          <div>
            <p className="text-xs font-black uppercase text-gray-900">Nuevo modelo en Stock (hasta 16 fotos)</p>
            <p className="text-[11px] text-gray-500 mt-0.5">
              Busca hasta 16 referencias reales (o sube una por cada ángulo) y genera el lote completo en vuestro estudio en 2K.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setMode('repaint_pack');
            setGeneratedPhotos([]);
            setError(null);
            setInfoMsg(null);
          }}
          className={`p-4 rounded-2xl border text-left transition cursor-pointer flex items-start gap-3 ${
            mode === 'repaint_pack'
              ? 'border-toyota-red bg-red-50/40 ring-2 ring-toyota-red/15'
              : 'border-gray-200 hover:border-gray-300 bg-gray-50/40'
          }`}
        >
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              mode === 'repaint_pack' ? 'bg-toyota-red text-white' : 'bg-white text-gray-500 border border-gray-200'
            }`}
          >
            <Palette size={18} />
          </div>
          <div>
            <p className="text-xs font-black uppercase text-gray-900">Cambiar color a un lote existente</p>
            <p className="text-[11px] text-gray-500 mt-0.5">
              Repinta solo la chapa exterior en 2K y copia las fotos de interior intactas (100% fiel en faros, llantas e interior).
            </p>
          </div>
        </button>
      </div>

      {/* Alertas */}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-start gap-2">
          <AlertCircle size={16} className="shrink-0 mt-0.5" />
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-red-500 hover:text-red-700 cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}
      {infoMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-start gap-2">
          <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
          <span className="flex-1">{infoMsg}</span>
        </div>
      )}

      {/* Selector de lote origen en Modo Repintado */}
      {mode === 'repaint_pack' && (
        <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-3">
          <label className="text-xs font-black text-gray-700 uppercase block">
            Lote origen del catálogo <span className="text-toyota-red">*</span>
          </label>
          <select
            value={sourcePackDir}
            onChange={(e) => handleSelectSourcePack(e.target.value)}
            aria-label="Lote origen del catálogo"
            className="w-full text-xs font-bold uppercase bg-white border border-gray-200 rounded-xl p-2.5 focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red outline-none"
          >
            <option value="">-- SELECCIONA UN LOTE EXISTENTE --</option>
            {packs.map((p) => (
              <option key={p.dirPath} value={p.dirPath}>
                {p.marca} {p.modelo} · {p.version} · {p.anio} · {p.color} ({p.photoCount} fotos)
              </option>
            ))}
          </select>

          {loadingSourcePack && (
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <Loader2 size={14} className="animate-spin" />
              <span>Cargando fotos del lote origen...</span>
            </div>
          )}

          {selectedSourcePack && !loadingSourcePack && sourcePackPhotos.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs text-gray-600">
                <strong>{sourcePackPhotos.length} fotos</strong> en el lote origen:{' '}
                <span className="font-bold text-toyota-red">{exteriorRepaintCount} exteriores</span> a repintar en 2K y{' '}
                <span className="font-bold text-emerald-700">{copiedInteriorCount} interiores</span> copiados sin IA.
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preserveInteriorWithoutAi}
                  onChange={(e) => setPreserveInteriorWithoutAi(e.target.checked)}
                  className="rounded border-gray-300 text-toyota-red focus:ring-toyota-red"
                />
                <span>Conservar fotos de interior intactas (recomendado)</span>
              </label>
            </div>
          )}
        </div>
      )}

      {/* Datos del lote destino */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4">
        <div>
          <label className="text-xs font-bold text-gray-700 uppercase mb-1 block">
            1. Marca <span className="text-toyota-red">*</span>
          </label>
          <input
            type="text"
            value={marca}
            onChange={(e) => setMarca(e.target.value.toUpperCase())}
            placeholder="EJ: PEUGEOT"
            className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red outline-none"
          />
        </div>

        <div>
          <label className="text-xs font-bold text-gray-700 uppercase mb-1 block">
            2. Modelo <span className="text-toyota-red">*</span>
          </label>
          <input
            type="text"
            value={modelo}
            onChange={(e) => setModelo(e.target.value.toUpperCase())}
            placeholder="EJ: 208"
            className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red outline-none"
          />
        </div>

        <div>
          <label className="text-xs font-bold text-gray-700 uppercase mb-1 block">
            3. Año / Rango
          </label>
          <input
            type="text"
            value={anio}
            onChange={(e) => setAnio(e.target.value.toUpperCase())}
            placeholder="EJ: 2024"
            className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red outline-none"
          />
        </div>

        <div>
          <label className="text-xs font-bold text-gray-700 uppercase mb-1 block">
            4. Versión <span className="text-toyota-red">*</span>
          </label>
          <input
            type="text"
            value={version}
            onChange={(e) => setVersion(e.target.value.toUpperCase())}
            placeholder="EJ: GT"
            className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red outline-none"
          />
        </div>

        <div>
          <label className="text-xs font-bold text-gray-700 uppercase mb-1 block">
            5. {mode === 'repaint_pack' ? 'Nuevo Color' : 'Color'} <span className="text-toyota-red">*</span>
          </label>
          <input
            type="text"
            value={color}
            onChange={(e) => setColor(e.target.value.toUpperCase())}
            placeholder={mode === 'repaint_pack' ? 'EJ: AZUL NÉBULA' : 'EJ: AMARILLO ÁGUEDA'}
            className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl p-2.5 focus:bg-white focus:ring-2 focus:ring-toyota-red/20 focus:border-toyota-red outline-none"
          />
        </div>
      </div>

      {/* Paso obligatorio en Modo Cambio de Color: buscar y elegir foto de referencia del nuevo color */}
      {mode === 'repaint_pack' && (
        <div
          className={`p-4 rounded-2xl border space-y-3 ${
            selectedRepaintColorRef
              ? 'bg-emerald-50/40 border-emerald-200'
              : 'bg-amber-50/40 border-amber-200'
          }`}
          data-testid="repaint-color-reference-section"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Palette size={15} className="text-toyota-red shrink-0" />
                <h4 className="text-xs font-black uppercase text-gray-900">
                  Referencia visual del nuevo color
                </h4>
                {selectedRepaintColorRef ? (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-black uppercase rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200"
                    data-testid="repaint-color-selected-badge"
                  >
                    <CheckCircle2 size={11} />
                    Color seleccionado
                  </span>
                ) : (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-black uppercase rounded-full bg-amber-100 text-amber-800 border border-amber-300"
                    data-testid="repaint-color-required-badge"
                  >
                    Obligatorio
                  </span>
                )}
              </div>
              <p className="text-[11px] text-gray-600">
                Una vez indicado el <strong>Nuevo Color</strong>, busca en internet este vehículo exacto en ese color y{' '}
                <strong>selecciona la foto de referencia</strong> para que la IA clone el tono exacto sin fallos.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSearchRepaintColorReferences}
                disabled={
                  searchingRepaintColor ||
                  generating ||
                  !marca.trim() ||
                  !modelo.trim() ||
                  !color.trim()
                }
                data-testid="repaint-search-color-btn"
                className="px-3.5 py-2 text-xs font-black uppercase bg-gray-900 hover:bg-black text-white rounded-xl transition flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                {searchingRepaintColor ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Search size={14} />
                )}
                <span>
                  {searchingRepaintColor
                    ? 'Buscando fotos en este color...'
                    : repaintColorCandidates.length > 0
                    ? 'Buscar más fotos en este color'
                    : 'Buscar fotos en este color'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => repaintColorUploadInputRef.current?.click()}
                disabled={generating || searchingRepaintColor}
                data-testid="repaint-upload-color-btn"
                className="px-3 py-2 text-xs font-bold bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 rounded-xl transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Upload size={14} />
                <span>Subir foto de color</span>
              </button>
            </div>
          </div>

          {resolvedVehicleSpec && (
            <div
              className="p-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200 text-[11px] text-indigo-900 flex flex-wrap items-center gap-x-2 gap-y-1"
              data-testid="repaint-resolved-spec-banner"
            >
              <span className="font-black uppercase text-indigo-700">Color oficial detectado:</span>
              {resolvedVehicleSpec.officialColorName && (
                <span className="font-bold">{resolvedVehicleSpec.officialColorName}</span>
              )}
              {resolvedVehicleSpec.faceliftName && (
                <span className="text-indigo-700">· {resolvedVehicleSpec.faceliftName}</span>
              )}
            </div>
          )}

          {selectedRepaintColorRef ? (
            <div
              className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-xl bg-white border border-emerald-200"
              data-testid="repaint-selected-color-summary"
            >
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={selectedRepaintColorRef.dataUrl}
                  alt={`Color referencia ${color}`}
                  className="w-20 h-14 object-cover rounded-lg border border-gray-200 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-black text-emerald-800 uppercase">
                    Referencia de color fijada ({color.trim() || 'Nuevo color'})
                  </p>
                  <p className="text-[11px] text-gray-500 truncate">
                    {selectedRepaintColorRef.sourceDomain} · {selectedRepaintColorRef.description}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {onPreviewPhoto && (
                  <button
                    type="button"
                    onClick={() => onPreviewPhoto(selectedRepaintColorRef.dataUrl)}
                    className="px-2.5 py-1.5 text-[11px] font-bold bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <Eye size={13} />
                    <span>Ver grande</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedRepaintColorRefId(null)}
                  className="px-2.5 py-1.5 text-[11px] font-bold text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                >
                  Cambiar
                </button>
              </div>
            </div>
          ) : (
            <div className="text-[11px] font-semibold text-amber-800 flex items-center gap-1.5">
              <AlertCircle size={14} className="shrink-0" />
              <span>
                {repaintColorCandidates.length > 0
                  ? 'Haz clic en una de las fotografías de abajo para fijar obligatoriamente el color exacto antes de generar.'
                  : 'Introduce el Nuevo Color y pulsa "Buscar fotos en este color" (o sube una foto real) para desbloquear la generación.'}
              </span>
            </div>
          )}

          {repaintColorCandidates.length > 0 && (
            <div className="space-y-2">
              {repaintColorSources.length > 0 && (
                <div className="flex items-center gap-1.5 text-[10px] text-gray-500">
                  <Globe size={12} className="shrink-0" />
                  <span className="truncate">Fuentes: {repaintColorSources.join(', ')}</span>
                </div>
              )}
              <div
                className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3"
                data-testid="repaint-color-candidates-grid"
              >
                {repaintColorCandidates.map((cand) => {
                  const isSelected = cand.id === selectedRepaintColorRefId;
                  const colorScore = cand.matchesColor ?? cand.matchScore;
                  return (
                    <div
                      key={cand.id}
                      role="button"
                      tabIndex={0}
                      aria-pressed={isSelected}
                      data-testid="repaint-color-candidate"
                      onClick={() => {
                        setSelectedRepaintColorRefId(cand.id);
                        setError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedRepaintColorRefId(cand.id);
                          setError(null);
                        }
                      }}
                      className={`group relative rounded-xl overflow-hidden border-2 bg-white transition cursor-pointer ${
                        isSelected
                          ? 'border-emerald-600 ring-2 ring-emerald-500/30 shadow-md'
                          : 'border-gray-200 hover:border-toyota-red/60'
                      }`}
                    >
                      <div className="relative aspect-[4/3] bg-gray-100">
                        <img
                          src={cand.dataUrl}
                          alt={cand.description || `Referencia ${color}`}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute top-1.5 left-1.5 flex items-center gap-1">
                          {cand.isLocalUpload ? (
                            <span className="px-1.5 py-0.5 text-[9px] font-black uppercase rounded bg-gray-900/80 text-white">
                              Local
                            </span>
                          ) : typeof colorScore === 'number' ? (
                            <span
                              className={`px-1.5 py-0.5 text-[9px] font-black uppercase rounded ${
                                colorScore >= 80
                                  ? 'bg-emerald-600/90 text-white'
                                  : colorScore >= 50
                                  ? 'bg-amber-500/90 text-white'
                                  : 'bg-rose-600/90 text-white'
                              }`}
                            >
                              Color {colorScore}%
                            </span>
                          ) : null}
                        </div>

                        {isSelected && (
                          <div className="absolute top-1.5 right-1.5 bg-emerald-600 text-white rounded-full p-1 shadow">
                            <CheckCircle2 size={14} />
                          </div>
                        )}

                        {onPreviewPhoto && (
                          <button
                            type="button"
                            title="Ampliar foto de referencia"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPreviewPhoto(cand.dataUrl);
                            }}
                            className="absolute bottom-1.5 right-1.5 p-1.5 rounded-lg bg-black/65 hover:bg-black/85 text-white transition cursor-pointer"
                          >
                            <Eye size={13} />
                          </button>
                        )}
                      </div>
                      <div className="p-2 space-y-0.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-bold text-gray-800 truncate">
                            {cand.sourceDomain}
                          </span>
                          {isSelected && (
                            <span className="text-[9px] font-black uppercase text-emerald-700 shrink-0">
                              Elegida
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-gray-500 line-clamp-2">
                          {cand.description || cand.suggestedAngle}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Opciones específicas de Modo Nuevo Vehículo */}
      {mode === 'new_vehicle' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="text-xs font-bold text-gray-700 uppercase mb-1 block">Cambio</label>
              <select
                value={transmision}
                onChange={(e) => setTransmision(e.target.value as 'AUTOMÁTICO' | 'MANUAL')}
                className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl p-2.5 focus:bg-white outline-none"
              >
                <option value="AUTOMÁTICO">AUTOMÁTICO</option>
                <option value="MANUAL">MANUAL</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-gray-700 uppercase mb-1 block">Estudio / Cabecera</label>
              <select
                value={studioStyle}
                onChange={(e) => handleStudioStyleChange(e.target.value as AiStudioStyle)}
                className="w-full text-xs font-bold uppercase bg-gray-50 border border-gray-200 rounded-xl p-2.5 focus:bg-white outline-none"
              >
                <option value="toyota_ocasion">Toyota Ocasión</option>
                <option value="lexus_select">Lexus Select</option>
                <option value="neutro">Neutro (Multimarca)</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-gray-700 uppercase mb-1 block">Texto en Placa</label>
              <input
                type="text"
                value={plateText}
                onChange={(e) => setPlateText(e.target.value)}
                placeholder="Toyota Ocasión"
                className="w-full text-xs font-bold bg-gray-50 border border-gray-200 rounded-xl p-2.5 focus:bg-white outline-none"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-gray-700 uppercase mb-1 block">
              Notas de detalle (opcional — ej. techo negro bitono, llantas 17", techo panorámico, tapicería)
            </label>
            <input
              type="text"
              value={notasAdicionales}
              onChange={(e) => setNotasAdicionales(e.target.value)}
              placeholder="EJ: Techo negro bitono, llantas diamantadas 17 pulgadas, tapicería Alcántara"
              className="w-full text-xs bg-gray-50 border border-gray-200 rounded-xl p-2.5 focus:bg-white outline-none"
            />
          </div>

          {/* Paso 1: Biblioteca de referencias (búsqueda por posición + subida local) */}
          <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-black text-gray-900 uppercase flex items-center gap-1.5">
                  <Globe size={14} className="text-toyota-red" />
                  <span>Paso 1 · Galería de referencias ({references.length} disponibles · {assignedRefsCount}/16 asignadas)</span>
                </h4>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Busca una consulta específica en internet para cada posición seleccionada (frontal, lateral, interior, maletero, llanta…) o sube tus propias fotos.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {searchingRefs && (
                  <button
                    type="button"
                    onClick={() => {
                      searchCancelRequestedRef.current = true;
                    }}
                    className="px-3 py-2 text-xs font-black uppercase bg-red-50 hover:bg-red-100 text-toyota-red border border-red-200 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                  >
                    <StopCircle size={14} />
                    <span>Detener</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSearchReferences}
                  disabled={searchingRefs || Boolean(searchingSlotAngle) || generating}
                  className="px-3.5 py-2 text-xs font-black uppercase bg-gray-900 hover:bg-gray-800 text-white rounded-xl transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {searchingRefs ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
                  <span>
                    {searchingRefs
                      ? 'Buscando por posición...'
                      : `Buscar por posición (${selectedAngles.length})`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => batchRefInputRef.current?.click()}
                  disabled={generating}
                  className="px-3.5 py-2 text-xs font-black uppercase bg-white hover:bg-gray-100 text-gray-800 border border-gray-300 rounded-xl transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <ImagePlus size={14} />
                  <span>Subir lote propio</span>
                </button>
                <input
                  ref={batchRefInputRef}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleUploadBatchReferences}
                  className="hidden"
                />
              </div>
            </div>

            {searchProgressText && (
              <div className="flex items-center gap-2 text-xs font-bold text-toyota-red bg-red-50/70 border border-red-100 rounded-xl px-3 py-2">
                <Loader2 size={14} className="animate-spin shrink-0" />
                <span>{searchProgressText}</span>
              </div>
            )}

            {resolvedVehicleSpec && (
              <div
                data-testid="ai-resolved-spec-banner"
                className="flex flex-wrap items-center gap-1.5 text-[11px] bg-white border border-gray-200 rounded-xl px-3 py-2 text-gray-700"
              >
                <span className="font-black uppercase text-gray-900">Spec detectado:</span>
                {resolvedVehicleSpec.faceliftName && (
                  <span className="px-2 py-0.5 rounded-full bg-gray-100 font-bold text-gray-800">
                    {resolvedVehicleSpec.faceliftName}
                  </span>
                )}
                {resolvedVehicleSpec.officialColorName && (
                  <span className="px-2 py-0.5 rounded-full bg-red-50 font-bold text-toyota-red">
                    {resolvedVehicleSpec.officialColorName}
                  </span>
                )}
                {resolvedVehicleSpec.wheelCues && (
                  <span className="text-gray-500 truncate max-w-md" title={resolvedVehicleSpec.wheelCues}>
                    · {resolvedVehicleSpec.wheelCues}
                  </span>
                )}
              </div>
            )}

            {color.trim() && effectiveNewVehicleColorRef && (
              <div
                data-testid="ai-active-color-swatch-banner"
                className="flex items-center justify-between gap-2.5 text-[11px] bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2 text-emerald-900"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={effectiveNewVehicleColorRef.dataUrl}
                    alt={`Muestra de color ${color}`}
                    className="w-12 h-9 rounded-lg object-cover border border-emerald-300 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="font-black uppercase text-[10px] text-emerald-800 flex items-center gap-1">
                      <Palette size={12} />
                      Muestra de color activa ({color.trim()})
                      {typeof effectiveNewVehicleColorRef.matchesColor === 'number'
                        ? ` · ${effectiveNewVehicleColorRef.matchesColor}%`
                        : ''}
                    </p>
                    <p className="text-[10px] text-emerald-700 truncate">
                      La IA aplicará este tono exacto en todas las fotos exteriores, aunque algún ángulo solo tenga referencia de forma en otro color.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {references.length > 0 && (
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {references.map((ref, idx) => {
                  const assignedAngles = Object.entries(slotReferenceIds)
                    .filter(([, id]) => id === ref.id)
                    .map(([ang]) => ang);
                  const isExteriorRef = !INTERIOR_TAG_RE.test(ref.suggestedAngle || '');
                  const isActiveColorSwatch = effectiveNewVehicleColorRef?.id === ref.id;
                  const refColorOk = isExactColorRef(ref);
                  const refWrongColor = Boolean(color.trim()) && isExteriorRef && isKnownWrongColorRef(ref);
                  return (
                    <div
                      key={ref.id}
                      className={`w-40 shrink-0 rounded-xl border bg-white overflow-hidden transition ${
                        isActiveColorSwatch
                          ? 'border-emerald-500 ring-1 ring-emerald-500/30'
                          : assignedAngles.length > 0
                          ? 'border-toyota-red ring-1 ring-toyota-red/20'
                          : 'border-gray-200'
                      }`}
                    >
                      <div className="relative aspect-[4/3] bg-gray-100">
                        <img src={ref.dataUrl} alt={ref.description} className="w-full h-full object-cover" />
                        <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-white text-[9px] font-black">
                          #{idx + 1}
                          {typeof ref.matchScore === 'number' ? ` · ${ref.matchScore}%` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveLibraryReference(ref.id)}
                          title="Quitar referencia de la galería"
                          className="absolute top-1 right-1 p-0.5 rounded bg-black/65 hover:bg-red-600 text-white cursor-pointer"
                        >
                          <X size={11} />
                        </button>
                        {Boolean(color.trim()) && isExteriorRef && typeof ref.matchesColor === 'number' && (
                          <span
                            className={`absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-white text-[8px] font-black uppercase ${
                              refColorOk ? 'bg-emerald-600/90' : 'bg-amber-600/90'
                            }`}
                          >
                            {refColorOk ? `Color ${ref.matchesColor}%` : 'Otro color'}
                          </span>
                        )}
                        <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/65 text-white text-[8px] font-semibold">
                          {ref.sourceDomain}
                        </span>
                      </div>
                      <div className="p-1.5 space-y-1">
                        <p className="text-[9px] font-bold text-gray-700 truncate" title={ref.description}>
                          {ref.description}
                        </p>
                        <div className="flex items-center justify-between gap-1">
                          <p
                            className={`text-[9px] font-bold truncate ${
                              refWrongColor ? 'text-amber-700' : 'text-toyota-red'
                            }`}
                          >
                            {assignedAngles.length > 0 ? `→ ${assignedAngles[0]}` : 'Sin asignar'}
                          </p>
                          {Boolean(color.trim()) && isExteriorRef && (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedNewVehicleColorRefId(isActiveColorSwatch ? null : ref.id)
                              }
                              title="Fijar esta foto como muestra exacta del color para todo el lote"
                              className={`px-1 py-0.5 rounded text-[8px] font-black uppercase shrink-0 cursor-pointer transition ${
                                isActiveColorSwatch
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-gray-100 hover:bg-emerald-100 text-gray-600 hover:text-emerald-800'
                              }`}
                            >
                              {isActiveColorSwatch ? 'Color fijo' : 'Usar color'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {searchedSources.length > 0 && references.length > 0 && (
              <p className="text-[10px] text-gray-400">
                Fuentes consultadas: {searchedSources.join(' · ')}
              </p>
            )}
          </div>

          {/* Paso 2: Matriz de las 16 fotos con asignación de referencia por posición */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <label className="text-xs font-black text-gray-900 uppercase block">
                  Paso 2 · Fotos del lote y referencia por posición ({selectedAngles.length}/16 seleccionadas · {activeAssignedRefsCount} con referencia)
                </label>
                <p className="text-[11px] text-gray-500">
                  Activa los ángulos que quieras generar (hasta las 16 fotos) y busca con la lupa o sube una referencia específica para cada posición.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={generating || searchingRefs}
                  onClick={() => setSelectedAngles([...PACK_PRESET_4])}
                  className="px-2.5 py-1 text-[10px] font-black uppercase bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg transition cursor-pointer disabled:opacity-50"
                >
                  Rápido (4)
                </button>
                <button
                  type="button"
                  disabled={generating || searchingRefs}
                  onClick={() => setSelectedAngles([...PACK_PRESET_8])}
                  className="px-2.5 py-1 text-[10px] font-black uppercase bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg transition cursor-pointer disabled:opacity-50"
                >
                  Estándar (8)
                </button>
                <button
                  type="button"
                  disabled={generating || searchingRefs}
                  onClick={() => setSelectedAngles([...ALL_16_STOCK_ANGLES])}
                  className="px-2.5 py-1 text-[10px] font-black uppercase bg-red-50 hover:bg-red-100 text-toyota-red border border-red-200 rounded-lg transition cursor-pointer disabled:opacity-50"
                >
                  Todas (16 fotos)
                </button>
                <button
                  type="button"
                  disabled={generating || searchingRefs}
                  onClick={() => setSelectedAngles([])}
                  className="px-2.5 py-1 text-[10px] font-bold uppercase bg-white hover:bg-gray-100 text-gray-500 border border-gray-200 rounded-lg transition cursor-pointer disabled:opacity-50"
                >
                  Limpiar
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3" data-testid="ai-16-slots-grid">
              {ALL_16_STOCK_ANGLES.map((angle, idx) => {
                const active = selectedAngles.includes(angle);
                const assignedRefId = slotReferenceIds[angle] || '';
                const assignedRef = assignedRefId ? referenceById.get(assignedRefId) : undefined;
                const isSearchingThisSlot = searchingSlotAngle === angle;
                const slotIsInterior = INTERIOR_TAG_RE.test(angle);
                const slotAngleExact =
                  Boolean(assignedRef) && assignedRef!.suggestedAngle.toUpperCase() === angle;
                const slotWrongColor =
                  Boolean(assignedRef) &&
                  !slotIsInterior &&
                  Boolean(color.trim()) &&
                  isKnownWrongColorRef(assignedRef);
                const slotColorExact =
                  Boolean(assignedRef) &&
                  !slotIsInterior &&
                  Boolean(color.trim()) &&
                  isExactColorRef(assignedRef);

                const slotBadge = !assignedRef
                  ? null
                  : assignedRef.isLocalUpload
                  ? {
                      text: 'Propia',
                      cls: 'bg-emerald-600/90 text-white',
                      title: 'Foto subida localmente para este ángulo',
                    }
                  : slotWrongColor
                  ? {
                      text: 'Otro color · solo forma',
                      cls: 'bg-amber-600/95 text-white',
                      title:
                        'Esta foto es de otro color y solo se usa para la forma/ángulo del coche; la IA aplicará el color solicitado usando la muestra de color.',
                    }
                  : slotColorExact
                  ? {
                      text: slotAngleExact ? 'Color + Ángulo OK' : 'Color OK',
                      cls: 'bg-emerald-600/90 text-white',
                      title: `Color coincidente${
                        typeof assignedRef.matchesColor === 'number'
                          ? ` (${assignedRef.matchesColor}%)`
                          : ''
                      }`,
                    }
                  : slotAngleExact
                  ? {
                      text: 'Ángulo OK',
                      cls: 'bg-emerald-600/90 text-white',
                      title: 'Ángulo verificado para esta posición',
                    }
                  : {
                      text: 'Ref. asignada',
                      cls: 'bg-slate-700/90 text-white',
                      title: 'Referencia asignada manualmente o por proximidad',
                    };

                return (
                  <div
                    key={angle}
                    data-testid={`ai-slot-${idx + 1}`}
                    className={`rounded-xl border p-2.5 transition flex flex-col justify-between gap-2 ${
                      active
                        ? slotWrongColor
                          ? 'border-amber-400 bg-amber-50/20 shadow-sm'
                          : 'border-toyota-red bg-red-50/20 shadow-sm'
                        : 'border-gray-200 bg-gray-50/50 opacity-75'
                    }`}
                  >
                    {/* Cabecera del slot */}
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={active}
                        disabled={generating}
                        onChange={() => toggleAngle(angle)}
                        className="rounded border-gray-300 text-toyota-red focus:ring-toyota-red"
                      />
                      <span className="text-[10px] font-black text-gray-400 shrink-0">
                        #{String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="text-[10px] font-black uppercase text-gray-900 truncate" title={angle}>
                        {angle}
                      </span>
                    </label>

                    {/* Miniatura de referencia */}
                    <div className="relative aspect-[16/10] rounded-lg overflow-hidden bg-white border border-dashed border-gray-200 flex items-center justify-center">
                      {isSearchingThisSlot ? (
                        <div className="flex flex-col items-center gap-1 text-toyota-red">
                          <Loader2 size={16} className="animate-spin" />
                          <span className="text-[9px] font-bold uppercase">Buscando...</span>
                        </div>
                      ) : assignedRef ? (
                        <>
                          <img
                            src={assignedRef.dataUrl}
                            alt={`Referencia ${angle}`}
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleAssignSlotReference(angle, '')}
                            disabled={generating}
                            title="Quitar referencia de este ángulo"
                            className="absolute top-1 right-1 p-0.5 rounded bg-black/65 hover:bg-red-600 text-white cursor-pointer"
                          >
                            <X size={11} />
                          </button>
                          {slotBadge && (
                            <span
                              title={slotBadge.title}
                              className={`absolute bottom-1 left-1 px-1.5 py-0.5 rounded text-[8px] font-black uppercase ${slotBadge.cls}`}
                            >
                              {slotBadge.text}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-[10px] text-gray-400 text-center px-2">
                          Sin referencia directa
                        </span>
                      )}
                    </div>

                    {/* Controles de asignación */}
                    <div className="flex items-center gap-1">
                      <select
                        aria-label={`Referencia para ${angle}`}
                        value={assignedRef ? assignedRefId : ''}
                        disabled={generating}
                        onChange={(e) => handleAssignSlotReference(angle, e.target.value)}
                        className="flex-1 min-w-0 text-[10px] font-semibold bg-white border border-gray-200 rounded-lg px-1.5 py-1 outline-none"
                      >
                        <option value="">-- Sin ref. --</option>
                        {references.map((r, rIdx) => (
                          <option key={r.id} value={r.id}>
                            #{rIdx + 1} {r.description.slice(0, 24)}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={generating || searchingRefs || Boolean(searchingSlotAngle)}
                        onClick={() => handleSearchSingleSlot(angle)}
                        aria-label={`Buscar referencia para ${angle}`}
                        title={`Buscar foto en la web específicamente para ${angle}`}
                        className="p-1.5 text-[10px] font-bold bg-gray-900 hover:bg-gray-800 text-white rounded-lg transition flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        {isSearchingThisSlot ? <Loader2 size={11} className="animate-spin" /> : <Search size={11} />}
                      </button>
                      <button
                        type="button"
                        disabled={generating}
                        onClick={() => triggerSingleSlotUpload(angle)}
                        title={`Subir foto de referencia para ${angle}`}
                        className="px-1.5 py-1 text-[10px] font-bold bg-white hover:bg-gray-100 text-gray-700 border border-gray-200 rounded-lg transition flex items-center gap-0.5 shrink-0 cursor-pointer"
                      >
                        <Upload size={11} />
                        <span>Subir</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* Botón principal de generación */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-gray-100">
        <div className="text-xs text-gray-500">
          {progressText ? (
            <span className="inline-flex items-center gap-2 font-bold text-toyota-red">
              <Loader2 size={14} className="animate-spin" />
              {progressText}
            </span>
          ) : requiresRepaintColorRef && !selectedRepaintColorRef ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
              <AlertCircle size={14} className="shrink-0" />
              Selecciona obligatoriamente una foto de referencia del nuevo color para activar la generación.
            </span>
          ) : (
            <span>
              Resolución <strong>2K (4:3)</strong> · Revisión foto a foto antes de guardar en <code>stock-photos/</code>.
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {generating && (
            <button
              type="button"
              onClick={() => {
                cancelRequestedRef.current = true;
              }}
              className="px-4 py-2.5 text-xs font-black uppercase bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
            >
              <StopCircle size={15} />
              <span>Detener</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleGeneratePack}
            disabled={generating || savingPack || (requiresRepaintColorRef && !selectedRepaintColorRef)}
            className="px-5 py-2.5 text-xs font-black uppercase tracking-wider bg-toyota-red hover:bg-red-700 text-white rounded-xl shadow-sm transition flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {generating ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
            <span>
              {generating
                ? 'Generando en 2K...'
                : mode === 'repaint_pack'
                ? 'Generar Lote en Nuevo Color (2K)'
                : `Generar ${selectedAngles.length} Foto${selectedAngles.length === 1 ? '' : 's'} con IA (2K)`}
            </span>
          </button>
        </div>
      </div>

      {/* Rejilla de revisión de fotos generadas */}
      {generatedPhotos.length > 0 && (
        <div className="space-y-4 pt-4 border-t border-gray-200">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-black uppercase text-gray-900">
                Revisión del Lote Generado ({generatedPhotos.length} fotos listas)
              </h4>
              <p className="text-[11px] text-gray-500">
                Verifica cada ángulo. Puedes regenerar cualquier foto de forma individual o descartarla antes de guardar.
              </p>
            </div>

            <button
              type="button"
              onClick={handleSavePackToCatalog}
              disabled={savingPack || generating || Boolean(regeneratingId)}
              className="px-5 py-2.5 text-xs font-black uppercase tracking-wider bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {savingPack ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              <span>{savingPack ? 'Guardando lote...' : 'Guardar Lote en Catálogo'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {generatedPhotos.map((photo) => {
              const isRegen = regeneratingId === photo.id;
              return (
                <div
                  key={photo.id}
                  className="rounded-2xl border border-gray-200 overflow-hidden bg-white shadow-sm flex flex-col"
                >
                  <div className="relative aspect-[4/3] bg-gray-100">
                    <img
                      src={photo.base64}
                      alt={photo.tag}
                      className={`w-full h-full object-cover ${isRegen ? 'opacity-40' : ''}`}
                    />
                    {isRegen && (
                      <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                        <Loader2 size={28} className="text-white animate-spin" />
                      </div>
                    )}
                    <div className="absolute top-2 left-2 flex flex-wrap gap-1">
                      <span className="px-2 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-black uppercase">
                        {photo.tag}
                      </span>
                      {photo.copiedWithoutAi && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black uppercase">
                          Original sin IA
                        </span>
                      )}
                    </div>
                    {photo.audit && (
                      <span
                        title={photo.audit.observaciones}
                        className={`absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-black flex items-center gap-1 ${
                          photo.audit.aprobado
                            ? 'bg-emerald-600 text-white'
                            : 'bg-amber-500 text-white'
                        }`}
                      >
                        <ShieldCheck size={11} />
                        <span>{photo.audit.fidelidadPorcentaje}%</span>
                      </span>
                    )}
                  </div>

                  <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
                    <div className="space-y-2">
                      <div>
                        <p className="text-[10px] text-gray-500">
                          Modelo: <strong className="text-gray-700">{photo.modelUsed}</strong> · {(photo.elapsedMs / 1000).toFixed(1)}s
                        </p>
                        {photo.audit?.observaciones && (
                          <p className="text-[11px] text-gray-600 mt-1 line-clamp-2">
                            {photo.audit.observaciones}
                          </p>
                        )}
                      </div>

                      {!photo.copiedWithoutAi && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <label
                              htmlFor={`feedback-${photo.id}`}
                              className="text-[10px] font-bold uppercase text-gray-500"
                            >
                              Feedback de corrección (opcional)
                            </label>
                            {(photoFeedbacks[photo.id] || '').trim() && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPhotoFeedbacks((prev) => {
                                    const next = { ...prev };
                                    delete next[photo.id];
                                    return next;
                                  })
                                }
                                className="text-[10px] font-semibold text-gray-400 hover:text-gray-600 cursor-pointer"
                              >
                                Limpiar
                              </button>
                            )}
                          </div>
                          <textarea
                            id={`feedback-${photo.id}`}
                            aria-label={`Feedback de corrección para ${photo.tag}`}
                            rows={2}
                            maxLength={600}
                            disabled={generating || Boolean(regeneratingId) || savingPack}
                            value={photoFeedbacks[photo.id] || ''}
                            onChange={(e) =>
                              setPhotoFeedbacks((prev) => ({
                                ...prev,
                                [photo.id]: e.target.value,
                              }))
                            }
                            placeholder="Ej: Las llantas no son así, deben ser negras de 5 radios; los faros son más finos..."
                            className="w-full text-[11px] bg-gray-50 focus:bg-white border border-gray-200 focus:border-toyota-red rounded-lg px-2.5 py-1.5 outline-none resize-none leading-snug"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      {onPreviewPhoto && (
                        <button
                          type="button"
                          onClick={() => onPreviewPhoto(photo.base64)}
                          className="flex-1 py-1.5 text-[11px] font-bold bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg transition flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Eye size={13} />
                          <span>Ver</span>
                        </button>
                      )}
                      {!photo.copiedWithoutAi && (
                        <button
                          type="button"
                          onClick={() => handleRegenerateSingle(photo)}
                          disabled={generating || Boolean(regeneratingId) || savingPack}
                          className={`flex-1 py-1.5 text-[11px] font-bold rounded-lg transition flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 ${
                            (photoFeedbacks[photo.id] || '').trim()
                              ? 'bg-toyota-red hover:bg-red-700 text-white shadow-sm'
                              : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'
                          }`}
                        >
                          <RefreshCw size={13} className={isRegen ? 'animate-spin' : ''} />
                          <span>
                            {(photoFeedbacks[photo.id] || '').trim() ? 'Corregir con IA' : 'Regenerar'}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setGeneratedPhotos((prev) => prev.filter((p) => p.id !== photo.id))
                        }
                        disabled={generating || Boolean(regeneratingId) || savingPack}
                        title="Descartar esta foto"
                        className="p-1.5 bg-red-50 hover:bg-red-100 text-red-600 rounded-lg transition cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
