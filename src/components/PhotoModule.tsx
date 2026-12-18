import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Camera, CheckCircle2, AlertCircle, Loader2, Upload, Trash2, Sparkles } from 'lucide-react';
import { validateVehiclePhoto, classifyPhotos, uploadPhotoToGCS, deletePhotoFromGCS } from '../services/geminiService';
import { PhotoEntry } from '../types';
import { compressImage } from '../lib/imageUtils';
import { db } from '../lib/firebase';
import { doc, onSnapshot } from 'firebase/firestore';

const PHOTO_LABELS = [
  "Frontal", "Diagonal Delantera Derecha", "Lateral Derecho", "Diagonal Trasera Derecha",
  "Trasera", "Diagonal Trasera Izquierda", "Lateral Izquierdo", "Diagonal Delantera Izquierda",
  "Rueda/Llanta Delantera Izquierda", "Rueda/Llanta Delantera Derecha", "Rueda/Llanta Trasera Izquierda", "Rueda/Llanta Trasera Derecha",
  "Cuenta Kilómetros", "Tapicería", "Motor", "Maletero", "Techo",
  "Ficha Técnica", "Ficha Técnica por detrás", "Permiso de Circulación Delante", "Luna / Parabrisas", "Foto Toshiko"
];

const isMandatoryPhoto = (label: string, userRole?: string, brandModel?: string) => {
  const standardMandatory = [
    "Frontal", "Trasera", "Lateral Derecho", "Lateral Izquierdo",
    "Rueda/Llanta Delantera Izquierda", "Rueda/Llanta Delantera Derecha",
    "Rueda/Llanta Trasera Izquierda", "Rueda/Llanta Trasera Derecha",
    "Luna / Parabrisas", "Tapicería", "Cuenta Kilómetros",
    "Permiso de Circulación Delante", "Ficha Técnica"
  ];
  if (standardMandatory.includes(label)) return true;
  
  if (label === 'Foto Toshiko' && userRole === 'vendedor') {
    const isToyotaOrLexus = brandModel && (
      brandModel.toLowerCase().includes('toyota') ||
      brandModel.toLowerCase().includes('lexus')
    );
    if (isToyotaOrLexus) return true;
  }
  
  return false;
};

interface Props {
  photos: PhotoEntry[];
  setPhotos: (photos: PhotoEntry[]) => void;
  onPhotoAdded?: (id: number, url: string, base64?: string) => void;
  appraisalId?: string;
  userRole?: string;
  brandModel?: string;
  tipoTasacion?: string;
  highlightMissing?: boolean;
  retomaRequired?: string[];
  compraRequired?: string[];
}

export default function PhotoModule({ photos, setPhotos, onPhotoAdded, appraisalId, userRole, brandModel, tipoTasacion, highlightMissing, retomaRequired, compraRequired }: Props) {
  const [loading, setLoading] = useState<number | null>(null);
  const [isBulkLoading, setIsBulkLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bulkInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [activePhotoId, setActivePhotoId] = useState<number | null>(null);
  const [showOptions, setShowOptions] = useState<number | null>(null);
  const [pendingDeletePhoto, setPendingDeletePhoto] = useState<{ id: number; label: string } | null>(null);

  const [syncedRetoma, setSyncedRetoma] = useState<string[]>(retomaRequired || PHOTO_LABELS);
  const [syncedCompra, setSyncedCompra] = useState<string[]>(compraRequired || []);

  useEffect(() => {
    if (retomaRequired !== undefined) {
      setSyncedRetoma(retomaRequired);
    }
  }, [retomaRequired]);

  useEffect(() => {
    if (compraRequired !== undefined) {
      setSyncedCompra(compraRequired);
    }
  }, [compraRequired]);

  useEffect(() => {
    try {
      const unsub = onSnapshot(doc(db, 'settings', 'photo_requirements'), (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (Array.isArray(data.retoma) && retomaRequired === undefined) setSyncedRetoma(data.retoma);
          if (Array.isArray(data.compra) && compraRequired === undefined) setSyncedCompra(data.compra);
        }
      }, () => {});
      return () => unsub();
    } catch (e) {
      // Ignore if db is not available
    }
  }, [retomaRequired, compraRequired]);

  const isCompra = tipoTasacion?.toLowerCase() === 'compra';

  const isMandatoryHelper = (label: string) => {
    const activeRetoma = retomaRequired !== undefined ? retomaRequired : syncedRetoma;
    const activeCompra = compraRequired !== undefined ? compraRequired : syncedCompra;

    if (isCompra) {
      return (activeCompra || []).includes(label);
    } else {
      let req = (activeRetoma || []).includes(label);
      if (label === 'Foto Toshiko' && userRole === 'vendedor') {
        const isToyotaOrLexus = brandModel && (
          brandModel.toLowerCase().includes('toyota') ||
          brandModel.toLowerCase().includes('lexus')
        );
        if (isToyotaOrLexus) req = true;
      }
      return req;
    }
  };


  const missingMandatoryCount = photos.filter(p => {
    const isMandatory = isMandatoryHelper(p.label);
    return isMandatory && (!p.url || !p.url.trim());
  }).length;

  const handleBulkUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setIsBulkLoading(true);
    try {
      // 1. Read and compress all files in parallel
      const imagesToProcess = await Promise.all(
        files.slice(0, PHOTO_LABELS.length).map(async (file) => {
          const b64 = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.readAsDataURL(file);
          });
          const compressed = await compressImage(b64, 800, 800, 0.55);
          return compressed || b64;
        })
      );

      // 2. Classify with IA
      const classifications = await classifyPhotos(imagesToProcess, PHOTO_LABELS);
      
      // 3. Map to photos state
      const newPhotos = [...photos];
      const usedLabels = new Set<string>();

      // 4. Upload in parallel to Cloud Storage
      const uploadPromises = Object.entries(classifications).map(async ([idxStr, label]) => {
        const idx = parseInt(idxStr);
        const b64 = imagesToProcess[idx];
        try {
          const uploadRes = await uploadPhotoToGCS(b64);
          return {
            label,
            url: uploadRes.success ? uploadRes.url : b64,
            base64: b64
          };
        } catch (uploadErr) {
          console.error("Error uploading photo to GCS during bulk upload:", uploadErr);
          return { label, url: b64, base64: b64 };
        }
      });

      const uploadedResults = await Promise.all(uploadPromises);

      uploadedResults.forEach(({ label, url, base64 }) => {
        // Find the slot matching the predicted label
        const photoIndex = newPhotos.findIndex(p => p.label === label);
        
        if (photoIndex !== -1 && !usedLabels.has(label)) {
           newPhotos[photoIndex] = {
             ...newPhotos[photoIndex],
             url: url,
             isValid: true,
             error: undefined
           };
           usedLabels.add(label);
           if (onPhotoAdded) {
             onPhotoAdded(newPhotos[photoIndex].id, url, base64);
           }
        }
      });

      setPhotos(newPhotos);
    } catch (err) {
      console.error("Error in bulk upload:", err);
    } finally {
      setIsBulkLoading(false);
      e.target.value = '';
    }
  };

  const handleCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || activePhotoId === null) return;

    const reader = new FileReader();
    reader.onloadend = async () => {
      let base64 = reader.result as string;
      setLoading(activePhotoId);

      // Compress image before validation and storage
      const compressed = await compressImage(base64, 800, 800, 0.55);
      if (compressed) base64 = compressed;
      
      const label = PHOTO_LABELS[activePhotoId - 1];
      const result = await validateVehiclePhoto(base64, label);

      // Upload target image to GCS
      let imageUrl = base64;
      try {
        const uploadResult = await uploadPhotoToGCS(base64);
        if (uploadResult.success) {
          imageUrl = uploadResult.url;
        }
      } catch (uploadErr) {
        console.error("Error uploading captured photo to GCS:", uploadErr);
      }

      const newPhotos = [...photos];
      const index = newPhotos.findIndex(p => p.id === activePhotoId);
      newPhotos[index] = {
        ...newPhotos[index],
        url: imageUrl,
        isValid: result.isValid,
        error: result.isValid ? undefined : result.reason
      };
      
      setPhotos(newPhotos);
      if (onPhotoAdded) {
        onPhotoAdded(activePhotoId, imageUrl, base64);
      }
      setLoading(null);
      setActivePhotoId(null);
      setShowOptions(null);
    };
    reader.readAsDataURL(file);
    // Reset inputs
    e.target.value = '';
  };

  const openGallery = (id: number) => {
    setActivePhotoId(id);
    fileInputRef.current?.click();
  };

  const openCamera = (id: number) => {
    setActivePhotoId(id);
    cameraInputRef.current?.click();
  };

  const removePhoto = async (id: number) => {
    const newPhotos = [...photos];
    const index = newPhotos.findIndex(p => p.id === id);
    const existingUrl = newPhotos[index].url;
    if (existingUrl && (existingUrl.startsWith("http") || existingUrl.includes("/api/gemini/view-image"))) {
      try {
        await deletePhotoFromGCS(existingUrl, appraisalId);
      } catch (delErr) {
        console.error("Failed to delete from GCS:", delErr);
      }
    }
    newPhotos[index] = { ...newPhotos[index], url: null, isValid: false, error: undefined };
    setPhotos(newPhotos);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="section-title !mb-0">
            Fotos Estandarizadas
          </h2>
        </div>
        <button
          onClick={() => bulkInputRef.current?.click()}
          disabled={isBulkLoading}
          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-bold transition-all shadow-sm active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isBulkLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>CLASIFICANDO CON IA...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>SUBIDA INTELIGENTE (MAX {PHOTO_LABELS.length})</span>
            </>
          )}
        </button>
      </div>

      {highlightMissing && missingMandatoryCount > 0 && (
        <div className="bg-red-50 border-2 border-red-500 rounded-xl p-4 flex items-center gap-3 text-red-900 shadow-sm animate-pulse">
          <AlertCircle className="text-red-600 w-6 h-6 flex-shrink-0" />
          <div>
            <h4 className="font-black text-red-700 text-sm uppercase">Fotos obligatorias pendientes ({missingMandatoryCount})</h4>
            <p className="text-xs text-red-600 font-medium">Debes subir las fotografías obligatorias del vehículo (marcadas con recuadro rojo) para poder avanzar y guardar.</p>
          </div>
        </div>
      )}

      {isBulkLoading && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-4 flex items-center gap-3 animate-pulse">
          <Loader2 className="w-5 h-5 text-indigo-600 animate-spin" />
          <p className="text-sm font-medium text-indigo-700">
            La IA está analizando y organizando tus fotos automáticamente...
          </p>
        </div>
      )}
      
      {/* Hidden Inputs */}
      <input 
        type="file" 
        multiple
        className="hidden" 
        ref={bulkInputRef}
        onChange={handleBulkUpload}
      />
      <input 
        type="file" 
        accept="image/*" 
        className="hidden" 
        ref={fileInputRef}
        onChange={handleCapture}
      />
      <input 
        type="file" 
        accept="image/*" 
        capture="environment" 
        className="hidden" 
        ref={cameraInputRef}
        onChange={handleCapture}
      />
      
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-1">
        {photos.map((photo, idx) => {
          const isMandatory = isMandatoryHelper(photo.label);
          const isMissingMandatory = isMandatory && !photo.url;
          const shouldHighlightRed = highlightMissing && isMissingMandatory;

          return (
            <div key={`photo-module-entry-${photo.id}-${idx}`} className="relative group">
              <div 
                onClick={() => !loading && !photo.url && setShowOptions(photo.id)}
                className={`aspect-video rounded-lg border-2 flex flex-col items-center justify-center cursor-pointer overflow-hidden transition-all relative
                  ${photo.url
                    ? 'border-solid border-gray-300'
                    : isMandatory
                      ? shouldHighlightRed
                        ? 'border-red-600 bg-red-100/70 ring-4 ring-red-500/50 shadow-lg shadow-red-500/20'
                        : 'border-dashed border-red-500 bg-red-50/25 ring-2 ring-red-500/40 ring-offset-2 shadow-md shadow-red-500/10 hover:border-red-600 hover:bg-red-50/40'
                      : 'border-dashed border-gray-300 ring-2 ring-gray-300/40 ring-offset-2 shadow-sm hover:border-toyota-red'
                  }
                  ${photo.isValid ? '!border-green-500' : photo.url ? '!border-red-500' : ''}
                `}
              >
              {loading === photo.id ? (
                <Loader2 className="w-8 h-8 animate-spin text-toyota-red" />
              ) : photo.url ? (
                <>
                  <img src={photo.url} alt={photo.label} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  <div 
                    onClick={(e) => { e.stopPropagation(); setShowOptions(photo.id); }}
                    className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
                  >
                    <Camera className="text-white w-8 h-8" />
                  </div>
                </>
              ) : (
                <>
                  <Camera className={`w-8 h-8 mb-2 ${isMandatory ? 'text-red-500' : 'text-gray-400'}`} />
                  <span className={`text-xs text-center px-2 font-medium ${isMandatory ? 'text-red-700 font-bold' : 'text-gray-600'}`}>{photo.label}</span>
                  {isMandatory && (
                    <span className={`text-[9px] font-black uppercase tracking-tight px-1.5 py-0.5 rounded mt-1 ${
                      shouldHighlightRed ? 'bg-red-200 text-red-800 animate-pulse' : 'bg-red-100 text-red-600'
                    }`}>
                      {shouldHighlightRed ? '¡Foto Obligatoria!' : 'Obligatoria'}
                    </span>
                  )}
                </>
              )}

              {/* Options Overlay */}
              {showOptions === photo.id && (
                <div className="absolute inset-0 bg-white/98 flex flex-col items-center justify-center gap-2 z-10 p-2">
                  <div className="w-full space-y-1.5">
                    <button 
                      onClick={(e) => { e.stopPropagation(); openCamera(photo.id); }}
                      className="w-full py-1.5 bg-toyota-red text-white rounded-md text-[10px] font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-transform"
                    >
                      <Camera size={12} /> CÁMARA
                    </button>
                    <button 
                      onClick={(e) => { e.stopPropagation(); openGallery(photo.id); }}
                      className="w-full py-1.5 bg-gray-800 text-white rounded-md text-[10px] font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-transform"
                    >
                      <Upload size={12} /> GALERÍA
                    </button>
                  </div>
                  <button 
                    onClick={(e) => { e.stopPropagation(); setShowOptions(null); }}
                    className="text-[9px] text-gray-400 font-bold uppercase hover:text-gray-600"
                  >
                    Cerrar
                  </button>
                </div>
              )}
            </div>
            
            {photo.url && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setPendingDeletePhoto({ id: photo.id, label: photo.label }); }}
                className="absolute -top-2 -right-2 bg-white rounded-full p-1 shadow-md text-red-500 hover:text-red-700 cursor-pointer"
                title={`Eliminar foto ${photo.label}`}
                aria-label={`Eliminar foto ${photo.label}`}
              >
                <Trash2 size={16} />
              </button>
            )}

            <div className="mt-1 flex items-center justify-between">
              <span className={`text-[10px] uppercase font-bold truncate ${shouldHighlightRed ? 'text-red-700' : 'text-gray-500'}`}>{photo.label}</span>
              {photo.url && (
                photo.isValid ? (
                  <CheckCircle2 className="text-green-500 w-4 h-4" />
                ) : (
                  <AlertCircle className="text-red-500 w-4 h-4" />
                )
              )}
            </div>
            {photo.error && (
              <p className="text-[10px] text-red-500 mt-1 leading-tight">{photo.error}</p>
            )}
            </div>
          );
        })}
      </div>

      {pendingDeletePhoto && createPortal(
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[210] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-photo-title"
          onClick={() => setPendingDeletePhoto(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl border border-gray-100 max-w-sm w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <Trash2 size={20} />
              </div>
              <div>
                <h4 id="confirm-delete-photo-title" className="text-sm font-black text-gray-900">
                  ¿Eliminar foto?
                </h4>
                <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                  ¿Estás seguro de que deseas eliminar la foto <strong>"{pendingDeletePhoto.label}"</strong>? Esta acción no se puede deshacer.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingDeletePhoto(null)}
                className="px-4 py-2 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = pendingDeletePhoto.id;
                  setPendingDeletePhoto(null);
                  void removePhoto(targetId);
                }}
                className="px-4 py-2 text-xs font-black text-white bg-red-600 hover:bg-red-700 rounded-xl transition cursor-pointer"
              >
                Eliminar foto
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
