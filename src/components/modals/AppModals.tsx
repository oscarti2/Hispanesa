import React from 'react';
import { AlertCircle, Key, Loader2, Save } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export interface DuplicateAppraisalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveDuplicate: () => void;
  onOverwriteExisting: () => void;
}

export const DuplicateAppraisalModal: React.FC<DuplicateAppraisalModalProps> = ({
  isOpen,
  onClose,
  onSaveDuplicate,
  onOverwriteExisting,
}) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 bg-black/55 backdrop-blur-sm z-[90] flex items-center justify-center p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-white rounded-3xl p-6 max-w-lg w-full shadow-2xl border border-gray-100/50 space-y-4"
      >
        <div className="w-12 h-12 rounded-full bg-orange-50 text-orange-600 flex items-center justify-center mx-auto">
          <AlertCircle size={24} />
        </div>

        <div className="text-center space-y-2">
          <h3 className="text-md font-black text-gray-900 uppercase tracking-tight">
            Vehículo Duplicado Detectado
          </h3>
          <p className="text-xs text-gray-500 font-medium leading-relaxed">
            Ya existe una tasación registrada en el sistema con esta misma matrícula o número de bastidor (VIN). ¿Deseas sobreescribir la tasación existente con estos nuevos datos, o prefieres crear una nueva tasación por duplicado?
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-2">
          <button
            onClick={onClose}
            className="px-4 py-2.5 text-xs font-black uppercase text-gray-500 hover:bg-gray-100 border border-gray-200 rounded-xl transition cursor-pointer text-center"
          >
            Cancelar y volver
          </button>
          <button
            onClick={onSaveDuplicate}
            className="px-4 py-2.5 text-xs font-black uppercase text-gray-700 bg-gray-100 hover:bg-gray-200 border border-gray-200 rounded-xl transition cursor-pointer text-center"
          >
            Guardar Duplicado
          </button>
          <button
            onClick={onOverwriteExisting}
            className="px-4 py-2.5 text-xs font-black uppercase text-white bg-toyota-red hover:bg-red-700 rounded-xl shadow-lg shadow-red-100 transition cursor-pointer text-center"
          >
            Sobreescribir Existente
          </button>
        </div>
      </motion.div>
    </div>
  );
};

export interface ValidationErrorInfo {
  title: string;
  message: string;
  items?: string[];
}

export interface ValidationErrorModalProps {
  error: ValidationErrorInfo | null;
  onClose: () => void;
}

export const ValidationErrorModal: React.FC<ValidationErrorModalProps> = ({ error, onClose }) => (
  <AnimatePresence>
    {error && (
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[200] flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          className="bg-white rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl border border-red-50 flex flex-col gap-6"
        >
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-100 flex items-center justify-center text-red-600 flex-shrink-0 shadow-inner">
              <AlertCircle size={28} />
            </div>
            <div className="flex-1 space-y-1">
              <h3 className="text-lg font-black text-gray-900 tracking-tight">{error.title}</h3>
              <p className="text-sm text-gray-500 leading-relaxed">{error.message}</p>
            </div>
          </div>

          {error.items && error.items.length > 0 && (
            <div className="bg-gray-50 border border-neutral-100/80 rounded-2xl p-4">
              <span className="text-xs font-extrabold text-neutral-400 uppercase tracking-wider block mb-2">
                Faltan por rellenar:
              </span>
              <ul className="space-y-2">
                {error.items.map((item, idx) => (
                  <li key={idx} className="flex items-center gap-2 text-sm font-semibold text-gray-800">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex gap-3 justify-end pt-2 border-t border-gray-100">
            <button
              onClick={onClose}
              className="w-full bg-toyota-red hover:bg-red-700 text-white font-extrabold text-sm py-3 px-6 rounded-xl shadow-lg shadow-red-100 transition duration-200 uppercase tracking-wider text-center cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </motion.div>
      </div>
    )}
  </AnimatePresence>
);

export interface ChangePasswordModalProps {
  isOpen: boolean;
  error: string | null;
  newPassword: string;
  confirmPassword: string;
  submitting: boolean;
  onChangeNewPassword: (value: string) => void;
  onChangeConfirmPassword: (value: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  isOpen,
  error,
  newPassword,
  confirmPassword,
  submitting,
  onChangeNewPassword,
  onChangeConfirmPassword,
  onClose,
  onSubmit,
}) => (
  <AnimatePresence>
    {isOpen && (
      <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center p-4 z-[200]">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="bg-white rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl overflow-hidden relative border-t-8 border-toyota-red"
        >
          <div className="flex items-center gap-3 mb-6">
            <div className="bg-red-50 p-2.5 rounded-2xl">
              <Key className="text-toyota-red" size={24} />
            </div>
            <div>
              <h3 className="text-xl font-extrabold text-gray-900 tracking-tight">Cambiar Contraseña</h3>
            </div>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            {error && (
              <div className="bg-red-50 text-red-600 p-3 rounded-xl text-sm font-bold border border-red-100 flex items-start gap-2">
                <AlertCircle size={18} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">Nueva Contraseña</label>
              <input
                type="password"
                value={newPassword}
                onChange={e => onChangeNewPassword(e.target.value)}
                className="input-field"
                required
                minLength={6}
              />
            </div>

            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1">Confirmar Nueva Contraseña</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={e => onChangeConfirmPassword(e.target.value)}
                className="input-field"
                required
                minLength={6}
              />
            </div>

            <div className="flex gap-3 justify-end pt-4 mt-6 border-t border-gray-100">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 rounded-xl font-bold text-sm bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 rounded-xl font-bold text-sm bg-toyota-red text-white hover:bg-red-700 transition-colors flex items-center gap-2"
              >
                {submitting ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                Actualizar
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    )}
  </AnimatePresence>
);
