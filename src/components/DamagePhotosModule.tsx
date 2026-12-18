import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Loader2, Trash2, Image, AlertCircle, X } from 'lucide-react';
import { DamagePhoto, Checklist, ZONE_LABELS } from '../types';
import { compressImage } from '../lib/imageUtils';
import { uploadPhotoToGCS, analyzeImageForDamages, deletePhotoFromGCS } from '../services/geminiService';

interface DamagePhotosModuleProps {
  appraisalId?: string;
  damagePhotos: DamagePhoto[];
  checklist: Checklist;
  onPhotosChanged: (newPhotos: DamagePhoto[], updatedChecklist: Checklist) => void;
  showCustomAlert?: (type: 'success' | 'error' | 'warning', title: string, message: string) => void;
  readOnly?: boolean;
}

export default function DamagePhotosModule({
  appraisalId = '',
  damagePhotos = [],
  checklist,
  onPhotosChanged,
  showCustomAlert,
  readOnly = false
}: DamagePhotosModuleProps) {
  const [damageUploading, setDamageUploading] = useState<boolean>(false);
  const [expandedPhoto, setExpandedPhoto] = useState<string | null>(null);
  const [pendingDeleteDamage, setPendingDeleteDamage] = useState<{ id: string; url: string } | null>(null);
  const [localAlert, setLocalAlert] = useState<{ type: 'success' | 'error' | 'warning', title: string, message: string } | null>(null);

  const internalAlert = (type: 'success' | 'error' | 'warning', title: string, message: string) => {
    if (showCustomAlert) {
      showCustomAlert(type, title, message);
    } else {
      setLocalAlert({ type, title, message });
      setTimeout(() => setLocalAlert(null), 5000);
    }
  };

  const handleDamagePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    
    setDamageUploading(true);
    try {
      let anyDamageDetected = false;
      const detectedZones: string[] = [];
      const currentDamages = checklist?.bodywork_damages || [];
      let updatedDamages = [...currentDamages];
      let currentObservations = checklist?.observations || "";
      let newObservationsText = "";

      const updatedDamagePhotos = [...damagePhotos];

      for (const file of files) {
        const base64 = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.readAsDataURL(file);
        });
        
        const compressed = await compressImage(base64, 800, 800, 0.55);
        const finalBase64 = compressed || base64;
        
        const uploadRes = await uploadPhotoToGCS(finalBase64);
        if (!uploadRes.success) {
          internalAlert("error", "Error de Subida", "No se pudo subir la foto de daño a GCS.");
          continue;
        }
        
        const imageUrl = uploadRes.url;
        const mimeType = file.type || "image/jpeg";
        const result = await analyzeImageForDamages(finalBase64, mimeType);
        
        if (result.damages && result.damages.length > 0) {
          anyDamageDetected = true;
          result.damages.forEach(d => {
            if (!updatedDamages.includes(d)) {
              updatedDamages.push(d);
              detectedZones.push(ZONE_LABELS[d] || d);
            }
          });
        }
        
        if (result.observations) {
          if (newObservationsText) {
            newObservationsText += `\n- ${result.observations}`;
          } else {
            newObservationsText = `- ${result.observations}`;
          }
        }
        
        const newDamagePhoto: DamagePhoto = {
          id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
          url: imageUrl,
          uploadedAt: new Date().toISOString(),
          damagesDetected: result.damages || [],
          observations: result.observations || ""
        };
        
        updatedDamagePhotos.push(newDamagePhoto);
      }

      if (newObservationsText) {
        currentObservations = currentObservations 
          ? `${currentObservations}\n${newObservationsText}` 
          : newObservationsText;
      }

      const updatedChecklist = {
        ...checklist,
        bodywork_damages: updatedDamages,
        observations: currentObservations
      };

      onPhotosChanged(updatedDamagePhotos, updatedChecklist);

      if (anyDamageDetected) {
        internalAlert(
          "success", 
          "Fotos de Daños Guardadas e Identificadas", 
          `Se han guardado las fotos y la IA ha detectado daños en: ${detectedZones.join(', ')}. Se han marcado automáticamente en el diagrama del coche.`
        );
      } else {
        internalAlert(
          "success", 
          "Fotos de Daños Guardadas", 
          "Se han subido y guardado las fotos de daños correctamente."
        );
      }

    } catch (err: any) {
      console.error("Error procesando foto de daño:", err);
      internalAlert("error", "Error", `No se pudieron procesar las fotos de daños: ${err.message || ''}`);
    } finally {
      setDamageUploading(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleDeleteDamagePhoto = async (photoId: string, url: string) => {
    try {
      // Optimizely delete from GCS in background
      deletePhotoFromGCS(url, appraisalId).catch(err => console.warn("Error deleting from GCS bucket:", err));

      const updatedDamagePhotos = damagePhotos.filter(p => p.id !== photoId);
      onPhotosChanged(updatedDamagePhotos, checklist);
      
      internalAlert("success", "Foto Eliminada", "La foto de daño se ha eliminado correctamente.");
    } catch (err: any) {
      console.error("Error deleting damage photo:", err);
      internalAlert("error", "Error", "No se pudo eliminar la foto de daño.");
    }
  };

  return (
    <div id="damage-photos-container" className="space-y-4 bg-amber-50/20 p-5 rounded-2xl border border-amber-500/10 relative">
      {localAlert && (
        <div className={`p-3.5 rounded-xl border flex items-start gap-3 text-xs font-medium animate-in fade-in slide-in-from-top duration-300 ${
          localAlert.type === 'success' ? 'bg-green-50 border-green-200 text-green-800' :
          localAlert.type === 'error' ? 'bg-red-50 border-red-200 text-red-800' :
          'bg-amber-50 border-amber-200 text-amber-800'
        }`}>
          <AlertCircle size={16} className={`shrink-0 mt-0.5 ${
            localAlert.type === 'success' ? 'text-green-600' :
            localAlert.type === 'error' ? 'text-red-600' :
            'text-amber-600'
          }`} />
          <div className="flex-1 space-y-0.5">
            <p className="font-bold">{localAlert.title}</p>
            <p className="text-[11px] leading-relaxed opacity-90">{localAlert.message}</p>
          </div>
          <button type="button" onClick={() => setLocalAlert(null)} className="text-gray-400 hover:text-gray-600 cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}
      <div className="space-y-1">
        <p className="text-xs text-amber-900 font-semibold uppercase tracking-wider flex items-center gap-1.5">
          <AlertCircle size={14} className="text-amber-600" />
          Fotos de Daños del Vehículo
        </p>
        <p className="text-[10px] text-amber-800 leading-relaxed">
          {readOnly 
            ? "Visualización de fotos de daños registradas para este vehículo." 
            : "Sube las fotos de daños que desees para este vehículo. La inteligencia artificial de Gemini las procesará al instante, detectando fallos en carrocería, pintura o llantas, y actualizará de manera automática el diagrama del coche y las observaciones del informe."}
        </p>
      </div>

      {/* Upload area */}
      {!readOnly && (
        <div className="flex items-center justify-center w-full">
          <label 
            htmlFor="damage-photo-upload" 
            className={`flex flex-col items-center justify-center w-full h-32 border-2 border-dashed rounded-xl cursor-pointer bg-white transition-all duration-300 p-4 text-center
              ${damageUploading ? 'border-amber-400 bg-amber-50/10' : 'border-gray-300 hover:border-amber-500 hover:bg-amber-50/5'}
            `}
          >
            {damageUploading ? (
              <div className="flex flex-col items-center justify-center gap-2">
                <Loader2 className="animate-spin text-amber-500" size={24} />
                <p className="text-[10px] font-black uppercase text-amber-700 tracking-wider">Subiendo y analizando con IA...</p>
                <p className="text-[8px] text-gray-400">Por favor, espera unos segundos</p>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center space-y-1">
                <Camera className="text-amber-500 w-8 h-8 mb-1" />
                <p className="text-[10px] font-black uppercase text-gray-700 tracking-wider">Subir fotos de daños</p>
                <p className="text-[8px] text-gray-400 font-medium">Soporta múltiples archivos de imagen (Formatos: PNG, JPG, WEBP)</p>
              </div>
            )}
            <input 
              id="damage-photo-upload" 
              type="file" 
              multiple 
              accept="image/*" 
              className="hidden" 
              onChange={handleDamagePhotoUpload}
              disabled={damageUploading}
            />
          </label>
        </div>
      )}

      {/* Damages Photo Grid */}
      {damagePhotos.length > 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {damagePhotos.map((dmgPhoto) => (
            <div 
              key={`dmg-photo-${dmgPhoto.id}`} 
              className="relative aspect-video rounded-lg overflow-hidden border border-gray-200 bg-white group hover:shadow-md transition-all duration-300"
            >
              <img 
                src={dmgPhoto.url} 
                alt="Daño detectado" 
                className="w-full h-full object-cover cursor-pointer hover:scale-105 transition-transform duration-300" 
                referrerPolicy="no-referrer"
                onClick={() => setExpandedPhoto(dmgPhoto.url)}
              />

              {/* Delete button overlay */}
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => setPendingDeleteDamage({ id: dmgPhoto.id, url: dmgPhoto.url })}
                  className="absolute top-1.5 right-1.5 p-1 bg-red-600/95 hover:bg-red-700 text-white rounded shadow transition-colors cursor-pointer"
                  title="Eliminar Foto de Daño"
                  aria-label="Eliminar Foto de Daño"
                >
                  <Trash2 size={12} />
                </button>
              )}

              {/* Detected damages tags / info bottom */}
              <div className="absolute bottom-0 left-0 w-full bg-black/75 p-1.5 space-y-0.5">
                {dmgPhoto.damagesDetected && dmgPhoto.damagesDetected.length > 0 ? (
                  <div className="flex flex-wrap gap-0.5 max-h-[22px] overflow-hidden">
                    {dmgPhoto.damagesDetected.map(d => (
                      <span 
                        key={`dmg-tag-${dmgPhoto.id}-${d}`} 
                        className="text-[6px] font-bold uppercase px-1 py-0.2 bg-amber-500 text-black rounded"
                      >
                        {ZONE_LABELS[d] || d}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="text-[6px] font-bold uppercase text-gray-300">Análisis sin desperfectos claros</span>
                )}
                
                {dmgPhoto.observations && (
                  <p className="text-[7px] text-gray-100 truncate italic">
                    "{dmgPhoto.observations}"
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-6 border border-dashed border-gray-200 rounded-xl bg-gray-50/30 text-gray-400">
          <Image className="mx-auto text-gray-300 mb-2" size={24} />
          <p className="text-[10px] font-black uppercase tracking-wider text-gray-500">Ninguna foto de daños guardada</p>
          <p className="text-[8px] text-gray-400 mt-1 max-w-xs mx-auto">Sube fotos de daños arriba para registrar desperfectos del coche y analizarlos con la IA.</p>
        </div>
      )}

      {/* Confirmation dialog before deleting damage photo */}
      {pendingDeleteDamage && createPortal(
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-[210] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-damage-photo-title"
          onClick={() => setPendingDeleteDamage(null)}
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
                <h4 id="confirm-delete-damage-photo-title" className="text-sm font-black text-gray-900">
                  ¿Eliminar foto de daño?
                </h4>
                <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                  ¿Estás seguro de que deseas eliminar esta foto de daño? Esta acción no se puede deshacer.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingDeleteDamage(null)}
                className="px-4 py-2 text-xs font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingDeleteDamage;
                  setPendingDeleteDamage(null);
                  if (target) {
                    void handleDeleteDamagePhoto(target.id, target.url);
                  }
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

      {/* Expanded Photo Lightbox */}
      {expandedPhoto && createPortal(
        <div 
          className="fixed inset-0 bg-black/90 backdrop-blur-sm z-[200] flex items-center justify-center p-4 cursor-zoom-out"
          onClick={() => setExpandedPhoto(null)}
        >
          <div className="relative max-w-[95vw] w-full max-h-[95vh] flex items-center justify-center" onClick={e => e.stopPropagation()}>
            <button 
              type="button"
              onClick={() => setExpandedPhoto(null)} 
              className="absolute -top-12 right-0 p-2 bg-black/50 hover:bg-white/20 text-white rounded-full transition-colors cursor-pointer"
            >
              <X size={24} />
            </button>
            <img 
              src={expandedPhoto} 
              alt="Daño ampliado" 
              className="max-w-full max-h-[90vh] object-contain rounded-lg shadow-2xl ring-1 ring-white/10 pointer-events-none"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
