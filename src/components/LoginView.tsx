import React from 'react';
import { motion } from 'motion/react';
import { AlertCircle, Loader2 } from 'lucide-react';

interface LoginViewProps {
  loginData: { username: string; password: string };
  setLoginData: (next: { username: string; password: string }) => void;
  loginError: string | null;
  loading: boolean;
  onLogin: (e: React.FormEvent) => void;
  onForgotPassword: () => void;
  onGoogleLogin: () => void;
}

export default function LoginView({
  loginData,
  setLoginData,
  loginError,
  loading,
  onLogin,
  onForgotPassword,
  onGoogleLogin,
}: LoginViewProps) {
  return (
    <div className="relative min-h-screen flex items-center justify-center p-4 overflow-hidden bg-slate-900">
      {/* Fondo del concesionario Grupo Bafer difuminado */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-cover bg-center scale-105 blur-[6px] opacity-65"
        style={{ backgroundImage: "url('/assets/bafer-concesionario-bg.jpg')" }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-br from-slate-950/75 via-slate-900/55 to-slate-950/80"
      />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative z-10 w-full max-w-md bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-white/60 overflow-hidden"
      >
        <div className="h-1.5 w-full bg-toyota-red" />

        <div className="p-7 sm:p-8">
          <div className="text-center mb-7">
            <img
              src="/assets/grupo-bafer-logo.png"
              alt="Grupo Bafer"
              className="mx-auto h-16 mb-4 object-contain"
            />
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Tasación Inteligente VO
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Grupo Bafer · Concesionarios Oficiales Toyota y Lexus
            </p>
          </div>

          <form onSubmit={onLogin} className="space-y-4">
            {loginError && (
              <div className="bg-red-50 text-red-600 p-3 rounded-lg text-sm font-medium border border-red-100 flex items-center gap-2">
                <AlertCircle size={16} />
                {loginError}
              </div>
            )}
            <div>
              <label htmlFor="username" className="block text-sm font-bold text-slate-700 mb-1">
                Email
              </label>
              <input
                id="username"
                type="email"
                placeholder="Introduce tu email"
                className="input-field bg-white"
                value={loginData.username}
                onChange={(e) => setLoginData({ ...loginData, username: e.target.value })}
                required
              />
            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-bold text-slate-700 mb-1">
                Contraseña
              </label>
              <input
                id="password"
                type="password"
                className="input-field bg-white"
                value={loginData.password}
                onChange={(e) => setLoginData({ ...loginData, password: e.target.value })}
                required
              />
              <div className="flex justify-end mt-1.5">
                <button
                  type="button"
                  onClick={onForgotPassword}
                  className="text-xs text-blue-600 hover:text-blue-800 hover:underline font-medium"
                >
                  ¿Has olvidado tu contraseña?
                </button>
              </div>
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full flex items-center justify-center gap-2 py-2.5">
              {loading && <Loader2 className="animate-spin" size={18} />}
              Entrar
            </button>

            <div className="relative my-5">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-slate-200"></div>
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-white px-2.5 text-slate-400 font-bold">O también</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onGoogleLogin}
              disabled={loading}
              className="w-full flex items-center justify-center gap-3 p-2.5 bg-white border-2 border-slate-200 rounded-lg hover:bg-slate-50 transition-all font-bold text-slate-700 text-sm"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                />
                <path
                  fill="#34A853"
                  d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
              Entrar con Google
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
}
