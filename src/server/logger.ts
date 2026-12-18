// Lightweight structured logger for Cloud Run (JSON severity in prod, readable in dev, quiet info/debug in test)

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const GCP_SEVERITY: Record<LogLevel, string> = {
  debug: 'DEBUG',
  info: 'INFO',
  warn: 'WARNING',
  error: 'ERROR',
};

function getMinLevel(): LogLevel {
  const configured = (process.env.LOG_LEVEL || '').trim().toLowerCase();
  if (configured === 'debug' || configured === 'info' || configured === 'warn' || configured === 'error') {
    return configured;
  }
  if (process.env.NODE_ENV === 'test') return 'warn';
  if (process.env.NODE_ENV === 'production') return 'info';
  return 'debug';
}

function emit(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[getMinLevel()]) return;

  if (process.env.NODE_ENV === 'production') {
    const entry = {
      severity: GCP_SEVERITY[level],
      message,
      timestamp: new Date().toISOString(),
      ...(meta || {}),
    };
    const line = JSON.stringify(entry);
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.log(line);
    return;
  }

  const prefix = `[${level.toUpperCase()}]`;
  if (meta && Object.keys(meta).length > 0) {
    if (level === 'error') console.error(prefix, message, meta);
    else if (level === 'warn') console.warn(prefix, message, meta);
    else console.log(prefix, message, meta);
  } else {
    if (level === 'error') console.error(prefix, message);
    else if (level === 'warn') console.warn(prefix, message);
    else console.log(prefix, message);
  }
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => emit('debug', message, meta),
  info: (message: string, meta?: Record<string, unknown>) => emit('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => emit('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => emit('error', message, meta),
};
