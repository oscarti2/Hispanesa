import React, { useState, useEffect } from 'react';
import { CarfaxData, Appraisal } from '../types';
import { fetchCarfaxReport } from '../services/carfaxService';
import { auth } from '../lib/firebase';
import { FileText, Download, Sparkles, RefreshCw, Upload, ShieldCheck, AlertTriangle, CheckCircle, Info } from 'lucide-react';

interface CarfaxModuleProps {
  appraisal: Appraisal;
  carfaxData?: CarfaxData;
  onUpdateCarfaxData: (data: CarfaxData) => void;
  isEditing?: boolean;
  showCustomAlert?: (type: 'success' | 'error' | 'warning' | 'info', title: string, message: string) => void;
}

export const CarfaxModule: React.FC<CarfaxModuleProps> = ({
  appraisal,
  carfaxData,
  onUpdateCarfaxData,
  isEditing = false,
  showCustomAlert
}) => {
  const [loading, setLoading] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [resolvedPdfUrl, setResolvedPdfUrl] = useState<string>('');
  const [pdfLoadError, setPdfLoadError] = useState<string | null>(null);

  useEffect(() => {
    const rawUrl = carfaxData?.pdf_url || '';
    setPdfLoadError(null);
    if (!rawUrl) {
      setResolvedPdfUrl('');
      return;
    }
    const isInternalProxy = rawUrl.startsWith('/api/gemini/view-image');
    if (!isInternalProxy) {
      setResolvedPdfUrl(rawUrl);
      return;
    }

    let cancelled = false;
    let createdBlobUrl: string | null = null;

    (async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch(rawUrl, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) {
          throw new Error(`No se pudo cargar el PDF de CARFAX (HTTP ${res.status})`);
        }
        const blob = await res.blob();
        if (cancelled) return;
        createdBlobUrl = URL.createObjectURL(blob);
        setResolvedPdfUrl(createdBlobUrl);
      } catch (err: any) {
        if (!cancelled) {
          setResolvedPdfUrl('');
          setPdfLoadError(err?.message || 'No se pudo cargar el documento CARFAX.');
        }
      }
    })();

    return () => {
      cancelled = true;
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [carfaxData?.pdf_url]);

  const notify = (type: 'success' | 'error' | 'warning' | 'info', title: string, message: string) => {
    if (showCustomAlert) {
      showCustomAlert(type, title, message);
    } else {
      alert(`${title}: ${message}`);
    }
  };

  const handleFetchReport = async () => {
    setShowConfirm(false);
    setLoading(true);
    try {
      const data = await fetchCarfaxReport({
        vin: appraisal.vin,
        plate: appraisal.plate,
        appraisalId: appraisal.id
      });
      onUpdateCarfaxData(data);
      notify("success", "CARFAX Consultado", "Se ha recuperado y guardado el informe CARFAX correctamente.");
    } catch (err: any) {
      console.error(err);
      notify("error", "Error CARFAX", err.message || "No se pudo recuperar el informe de CARFAX.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-gradient-to-br from-blue-50/60 to-slate-50 p-4 rounded-xl border border-blue-100 shadow-sm space-y-4">
      {/* Confirmation Modal */}
      {showConfirm && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-100 space-y-4">
            <div className="flex gap-3 items-start">
              <div className="p-3 bg-blue-50 text-blue-600 rounded-full">
                <ShieldCheck size={24} />
              </div>
              <div className="space-y-1">
                <h3 className="font-bold text-slate-950 text-base">Confirmar consulta de CARFAX</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  ¿Estás seguro de que deseas realizar la consulta en vivo de CARFAX para este vehículo? 
                  Se realizará una llamada de pago a la API oficial de CARFAX para obtener la información actualizada.
                </p>
              </div>
            </div>
            
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowConfirm(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleFetchReport}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors flex items-center gap-1.5 shadow"
              >
                <Sparkles size={14} />
                <span>Confirmar y Consultar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-blue-100">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-blue-600 text-white rounded-lg shadow-sm">
            <ShieldCheck size={18} />
          </div>
          <div>
            <h4 className="font-bold text-xs uppercase tracking-wider text-blue-950">Informe Histórico CARFAX</h4>
            <p className="text-[10px] text-blue-800/70 font-medium">Verificación de antecedentes, titularidades y siniestros</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Consultar CARFAX API / Vehículos Gratis */}
          <button
            type="button"
            onClick={() => setShowConfirm(true)}
            disabled={loading}
            className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 shadow"
          >
            {loading ? (
              <RefreshCw size={14} className="animate-spin" />
            ) : (
              <Sparkles size={14} />
            )}
            <span>{carfaxData ? 'Actualizar CARFAX' : 'Consultar CARFAX'}</span>
          </button>
        </div>
      </div>

      {/* Main Extracted Data Cards */}
      {carfaxData ? (
        <div className="space-y-3">
          {carfaxData.pdf_url ? (
            <div className="space-y-2">
              <div className="flex justify-between items-center bg-blue-50/50 p-2.5 rounded-xl border border-blue-100 text-xs">
                <span className="font-bold text-blue-950">Visualización en vivo del informe:</span>
                {resolvedPdfUrl && (
                  <a
                    href={resolvedPdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-white hover:bg-blue-50 text-blue-700 font-extrabold text-xs px-2.5 py-1 rounded-lg border border-blue-200 transition-colors inline-flex items-center gap-1 shadow-xs"
                  >
                    <span>Abrir en otra pestaña</span>
                    <FileText size={13} className="text-blue-600" />
                  </a>
                )}
              </div>
              {pdfLoadError ? (
                <div className="p-3 bg-red-50 rounded-lg border border-red-200 text-xs text-red-700 text-center">
                  {pdfLoadError}
                </div>
              ) : resolvedPdfUrl ? (
                <div className="w-full h-[600px] border border-blue-200 rounded-xl overflow-hidden bg-white shadow-inner">
                  <iframe 
                    src={resolvedPdfUrl} 
                    className="w-full h-full border-none" 
                    title="Informe CARFAX"
                    referrerPolicy="no-referrer"
                  />
                </div>
              ) : (
                <div className="p-6 bg-white rounded-xl border border-blue-100 text-xs text-gray-500 text-center">
                  Cargando informe CARFAX...
                </div>
              )}
            </div>
          ) : (
            <div className="p-3 bg-white rounded-lg border border-blue-100 text-xs text-gray-500 text-center">
              No hay una URL de informe disponible para previsualizar.
            </div>
          )}
        </div>
      ) : (
        <div className="p-3 bg-white rounded-lg border border-dashed border-blue-200 text-center space-y-1">
          <p className="text-xs text-gray-500 font-medium">No se ha consultado el informe CARFAX para este vehículo aún.</p>
          <p className="text-[10px] text-gray-400">Pulsa "Consultar CARFAX" para obtener los datos de la matricula/VIN.</p>
        </div>
      )}
    </div>
  );
};
