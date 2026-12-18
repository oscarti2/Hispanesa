import React, { useState, useRef } from 'react';
import { Camera, Upload, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { extractDocumentData, uploadPhotoToGCS } from '../services/geminiService';
import { compressImage } from '../lib/imageUtils';

interface Props {
  onDataExtracted: (data: { plate: string; vin: string; regDate: string; brand?: string; url?: string; katashiko?: string }) => void;
}

export default function DocumentModule({ onDataExtracted }: Props) {
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const handleCapture = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = async () => {
      let base64 = reader.result as string;
      setLoading(true);
      setStatus('idle');
      
      // Compress document image so that it is readable by Gemini but doesn't blow up request boundaries
      const compressed = await compressImage(base64, 1200, 1200, 0.8);
      if (compressed) {
        base64 = compressed;
      }
      
      // Upload document to GCS
      let uploadedUrl = "";
      try {
        const uploadResult = await uploadPhotoToGCS(base64);
        if (uploadResult.success) {
          uploadedUrl = uploadResult.url;
        }
      } catch (uploadErr) {
        console.error("Error uploading document to GCS:", uploadErr);
      }
      
      const data = await extractDocumentData(base64);
      
      if (data.plate || data.vin || data.regDate || data.brand) {
        onDataExtracted({ ...data, url: uploadedUrl });
        setStatus('success');
      } else {
        setStatus('error');
      }
      setLoading(false);
    };
    reader.readAsDataURL(file);
    // Reset inputs
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      <h2 className="section-title">Documentación (Extracción IA)</h2>
      <p className="text-sm text-gray-500">Sube una foto del Permiso de Circulación o Ficha Técnica para auto-rellenar los datos del vehículo.</p>
      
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

      <div className="flex flex-col sm:flex-row gap-4">
        <button
          onClick={() => cameraInputRef.current?.click()}
          disabled={loading}
          className={`flex-1 flex items-center justify-center gap-3 p-4 rounded-xl border-2 border-dashed transition-all
            ${loading ? 'bg-gray-50 border-gray-200 cursor-not-allowed' : 'bg-white border-toyota-red hover:bg-red-50 cursor-pointer'}
          `}
        >
          {loading ? (
            <Loader2 className="w-6 h-6 animate-spin text-toyota-red" />
          ) : (
            <Camera className="w-6 h-6 text-toyota-red" />
          )}
          <span className="font-semibold text-toyota-gray">
            {loading ? 'Extrayendo...' : 'Usar Cámara'}
          </span>
        </button>

        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={loading}
          className={`flex-1 flex items-center justify-center gap-3 p-4 rounded-xl border-2 border-dashed transition-all
            ${loading ? 'bg-gray-50 border-gray-200 cursor-not-allowed' : 'bg-white border-toyota-red hover:bg-red-50 cursor-pointer'}
          `}
        >
          {loading ? (
            <Loader2 className="w-6 h-6 animate-spin text-toyota-red" />
          ) : (
            <Upload className="w-6 h-6 text-toyota-red" />
          )}
          <span className="font-semibold text-toyota-gray">
            {loading ? 'Extrayendo...' : 'Subir desde Archivo'}
          </span>
        </button>
      </div>

      {status === 'success' && (
        <div className="flex items-center gap-2 text-green-600 bg-green-50 p-3 rounded-lg text-sm">
          <CheckCircle2 size={18} />
          <span>Datos extraídos correctamente.</span>
        </div>
      )}
      {status === 'error' && (
        <div className="flex items-center gap-2 text-red-600 bg-red-50 p-3 rounded-lg text-sm">
          <AlertCircle size={18} />
          <span>No se pudieron extraer datos. Intenta con otra foto.</span>
        </div>
      )}
    </div>
  );
}
