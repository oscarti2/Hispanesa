import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

export const VERTEX_CREDENTIALS_TMP_PATH = '/tmp/vertex_credentials.json';

// Centralized modern Vertex AI model IDs (all with 2027+ lifecycle as of Nov 2026)
export const PRIMARY_TEXT_MODEL = 'gemini-3.8-flash';       // Retires Sep 2, 2027+ (global)
export const FALLBACK_TEXT_MODEL = 'gemini-3.5-flash';      // Retires May 19, 2027+ (global + regional europe-west2)
export const FAST_TEXT_MODEL = 'gemini-3.5-flash-lite';     // Retires Jul 21, 2027+ (low-cost classification/grounding)
export const SURGICAL_IMAGE_MODEL = 'gemini-3.1-flash-lite-image';
export const PRECISION_IMAGE_MODEL = 'gemini-3.1-flash-image';
export const PRO_IMAGE_MODEL = 'gemini-3-pro-image';

/**
 * Writes VERTEX_CREDENTIALS_JSON to a 0600 temp file and exports GOOGLE_APPLICATION_CREDENTIALS
 * before Firebase Admin and GCS Storage initialize.
 */
export function initVertexCredentialsFile(): void {
  if (!process.env.VERTEX_CREDENTIALS_JSON) return;
  try {
    fs.writeFileSync(VERTEX_CREDENTIALS_TMP_PATH, process.env.VERTEX_CREDENTIALS_JSON, { mode: 0o600 });
    if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      process.env.GOOGLE_APPLICATION_CREDENTIALS = VERTEX_CREDENTIALS_TMP_PATH;
    }
    console.log(`Wrote Vertex credentials to ${VERTEX_CREDENTIALS_TMP_PATH}`);
  } catch (err) {
    console.error('Failed to write VERTEX_CREDENTIALS_JSON', err);
  }
}

export function hasConfiguredAiBackend(aiInstance: unknown): boolean {
  return Boolean(
    aiInstance &&
      (process.env.VERTEX_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || process.env.GEMINI_API_KEY)
  );
}

export function isModelNotFoundError(err: any): boolean {
  const msg = String(err?.message || '');
  const status = err?.status ?? err?.code;
  return (
    status === 404 ||
    msg.includes('"code":404') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('was not found')
  );
}

export function isTransientAiError(err: any): boolean {
  const msg = String(err?.message || '').toUpperCase();
  const status = Number(err?.status ?? err?.code);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  return (
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('DEADLINE_EXCEEDED') ||
    msg.includes('OVERLOADED') ||
    msg.includes('INTERNAL') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('FETCH FAILED')
  );
}

function canFallbackToStableFlash(modelName: string): boolean {
  return Boolean(
    modelName &&
      modelName !== FALLBACK_TEXT_MODEL &&
      !modelName.includes('image') &&
      modelName.startsWith('gemini-')
  );
}

/**
 * Wraps a GoogleGenAI client's `models.generateContent` with:
 * - transient retry (1 backoff retry on 429/500/503/504/network errors), and
 * - automatic fallback from primary flash models (e.g. `gemini-3.8-flash`) to `gemini-3.5-flash`
 *   when the primary model fails transiently or is unavailable.
 */
export function wrapGenerateContentWithResilience(
  client: any,
  options?: { retryDelayMs?: number }
): any {
  if (!client || typeof client?.models?.generateContent !== 'function') {
    return client;
  }
  const retryDelayMs = options?.retryDelayMs ?? (process.env.NODE_ENV === 'test' ? 0 : 600);
  const baseGenerateContent = client.models.generateContent.bind(client.models);

  client.models.generateContent = async (params: any) => {
    const modelName = String(params?.model || '');
    try {
      return await baseGenerateContent(params);
    } catch (firstErr: any) {
      if (!isTransientAiError(firstErr) && !isModelNotFoundError(firstErr)) {
        throw firstErr;
      }

      if (retryDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }

      // First retry with the same model if transient
      if (isTransientAiError(firstErr)) {
        try {
          console.warn(`[AI Resilience] Transient error on "${modelName}", retrying once:`, firstErr?.message || firstErr);
          return await baseGenerateContent(params);
        } catch (retryErr: any) {
          if (!canFallbackToStableFlash(modelName)) {
            throw retryErr;
          }
          console.warn(
            `[AI Resilience] Retry failed on "${modelName}", falling back to "${FALLBACK_TEXT_MODEL}":`,
            retryErr?.message || retryErr
          );
          return await baseGenerateContent({ ...params, model: FALLBACK_TEXT_MODEL });
        }
      }

      // Model not found -> fallback to stable flash model if applicable
      if (canFallbackToStableFlash(modelName)) {
        console.warn(
          `[AI Resilience] Model "${modelName}" unavailable, falling back to "${FALLBACK_TEXT_MODEL}".`
        );
        return await baseGenerateContent({ ...params, model: FALLBACK_TEXT_MODEL });
      }
      throw firstErr;
    }
  };

  return client;
}

/**
 * Creates a GoogleGenAI Vertex client for a regional location that automatically retries
 * 404 NOT_FOUND model calls against the `global` endpoint (and caches global-only models),
 * plus transient retry and fallback to `gemini-3.5-flash`.
 */
export function createVertexGenAiWithGlobalFallback(
  baseOptions: Record<string, any>,
  project: string,
  location: string
): any {
  const primary: any = new GoogleGenAI({ ...baseOptions, vertexai: true, project, location });
  if (location === 'global' || typeof primary?.models?.generateContent !== 'function') {
    return wrapGenerateContentWithResilience(primary);
  }

  const globalClient: any = new GoogleGenAI({ ...baseOptions, vertexai: true, project, location: 'global' });
  const globalOnlyModels = new Set<string>();
  const originalGenerateContent = primary.models.generateContent.bind(primary.models);
  const globalGenerateContent = globalClient.models.generateContent.bind(globalClient.models);

  primary.models.generateContent = async (params: any) => {
    const modelName = String(params?.model || '');
    if (modelName && globalOnlyModels.has(modelName)) {
      return globalGenerateContent(params);
    }
    try {
      return await originalGenerateContent(params);
    } catch (err: any) {
      if (isModelNotFoundError(err)) {
        if (modelName) globalOnlyModels.add(modelName);
        console.warn(`[Vertex AI] Model "${modelName}" not found in "${location}"; retrying in "global".`);
        return globalGenerateContent(params);
      }
      throw err;
    }
  };

  return wrapGenerateContentWithResilience(primary);
}

export function createAiClient(): any {
  const gcpProject = process.env.GOOGLE_CLOUD_PROJECT;
  const gcpLocation = process.env.GOOGLE_CLOUD_LOCATION || 'global';

  const aiOptions: Record<string, any> = {
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  };

  if (process.env.VERTEX_PROJECT_ID) {
    const vertexLocation = process.env.VERTEX_LOCATION || 'global';
    console.log(
      `Initializing Google Gen AI in Vertex mode: Project=${process.env.VERTEX_PROJECT_ID}, Location=${vertexLocation}`
    );
    return createVertexGenAiWithGlobalFallback(aiOptions, process.env.VERTEX_PROJECT_ID, vertexLocation);
  }

  if (process.env.GEMINI_API_KEY) {
    aiOptions.apiKey = process.env.GEMINI_API_KEY;
    console.log('Initializing Google Gen AI with developer API Key');
    // Workaround: SDK prefers GOOGLE_CLOUD_PROJECT from env even if apiKey is provided.
    delete process.env.GOOGLE_CLOUD_PROJECT;
    delete process.env.GOOGLE_CLOUD_LOCATION;
    const client = wrapGenerateContentWithResilience(new GoogleGenAI(aiOptions));
    if (gcpProject) process.env.GOOGLE_CLOUD_PROJECT = gcpProject;
    if (gcpLocation) process.env.GOOGLE_CLOUD_LOCATION = gcpLocation;
    return client;
  }

  if (gcpProject) {
    console.log(`Initializing Google Gen AI in Vertex mode (fallback): Project=${gcpProject}, Location=${gcpLocation}`);
    return createVertexGenAiWithGlobalFallback(aiOptions, gcpProject, gcpLocation);
  }

  console.warn('Neither VERTEX_PROJECT_ID, GOOGLE_CLOUD_PROJECT nor GEMINI_API_KEY is defined.');
  return wrapGenerateContentWithResilience(new GoogleGenAI(aiOptions));
}
