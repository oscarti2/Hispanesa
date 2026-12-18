import React, { Component, ErrorInfo, ReactNode } from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import './utils/domDefense';
import { installGlobalErrorHandlers, reportClientError } from './services/errorReportingService';
import { installVersionCheck } from './services/versionCheckService';

installGlobalErrorHandlers();
installVersionCheck();

// Silence "Encountered two children with the same key" and related React key warnings
const originalError = console.error;
console.error = function (message, ...args) {
  if (
    typeof message === 'string' &&
    (message.includes('Encountered two children with the same key') ||
     message.includes('Keys should be unique') ||
     message.includes('same key'))
  ) {
    return;
  }
  originalError.apply(console, [message, ...args]);
};

const originalWarn = console.warn;
console.warn = function (message, ...args) {
  if (
    typeof message === 'string' &&
    (message.includes('Encountered two children with the same key') ||
     message.includes('Keys should be unique') ||
     message.includes('same key'))
  ) {
    return;
  }
  originalWarn.apply(console, [message, ...args]);
};

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error in UI:', error, errorInfo);
    void reportClientError({
      severity: 'critical',
      source: 'client',
      category: 'ui_crash',
      message: error?.message || 'Error inesperado en la interfaz',
      stack: error?.stack,
      context: {
        componentStack: errorInfo?.componentStack?.slice(0, 1500),
      },
    });
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6 text-gray-800">
          <div className="bg-white p-8 rounded-2xl shadow-lg border border-gray-100 max-w-lg w-full text-center space-y-4">
            <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto text-2xl font-bold">
              !
            </div>
            <h1 className="text-xl font-bold text-gray-900">Error en la interfaz</h1>
            <p className="text-sm text-gray-600">
              {this.state.error?.message || 'Ha ocurrido un error inesperado al cargar la interfaz.'}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-6 py-2.5 bg-red-600 hover:bg-red-700 text-white font-medium rounded-xl shadow transition-colors"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

