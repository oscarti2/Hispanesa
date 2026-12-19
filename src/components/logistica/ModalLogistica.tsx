import React from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';
import { BotonAyuda } from '../ayuda/Ayuda';
import type { PantallaAyuda } from '../../manual/pantallas';

// Ventana de Logística, con el mismo aspecto que las de Pólizas.
export default function ModalLogistica({ titulo, subtitulo, icono, onClose, children, ancho = 'max-w-2xl', ayuda }: {
  titulo: string; subtitulo?: string; icono: React.ReactNode; onClose: () => void; children: React.ReactNode; ancho?: string; ayuda?: PantallaAyuda;
}) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={titulo}>
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className={`bg-white rounded-3xl shadow-2xl w-full ${ancho} max-h-[92vh] overflow-hidden flex flex-col`}
      >
        <div className="p-6 border-b flex justify-between items-center bg-red-50/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-toyota-red text-white rounded-xl flex items-center justify-center shadow-lg shadow-red-100">{icono}</div>
            <div>
              <h2 className="text-lg font-black uppercase tracking-tight text-gray-900 leading-none flex items-center gap-1.5">{titulo}{ayuda && <BotonAyuda pantalla={ayuda} />}</h2>
              {subtitulo && <p className="text-[10px] text-gray-500 font-bold uppercase mt-1">{subtitulo}</p>}
            </div>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full transition-colors" aria-label="Cerrar"><X size={20} /></button>
        </div>
        <div className="p-6 overflow-y-auto bg-gray-50/30 flex-1">{children}</div>
      </motion.div>
    </div>
  );
}
