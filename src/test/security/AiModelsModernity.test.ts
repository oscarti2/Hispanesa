// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  PRIMARY_TEXT_MODEL,
  FALLBACK_TEXT_MODEL,
  FAST_TEXT_MODEL,
  SURGICAL_IMAGE_MODEL,
  PRECISION_IMAGE_MODEL,
  PRO_IMAGE_MODEL,
} from '../../server/aiClient';

const RETIRED_OR_DEPRECATED_MODELS = [
  'gemini-1.5-',
  'gemini-2.0-',
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.5-flash-image',
  'gemini-3.6-flash',
  'gemini-3.7-flash',
  'imagen-3.0-',
];

function collectProductionSourceFiles(rootDir: string): string[] {
  const results: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'test' || entry.name === 'node_modules' || entry.name === 'dist') continue;
        walk(fullPath);
      } else if (/\.(ts|tsx|js|cjs|mjs)$/.test(entry.name)) {
        results.push(fullPath);
      }
    }
  };
  walk(path.join(rootDir, 'src'));
  results.push(path.join(rootDir, 'server.ts'));
  return results;
}

describe('Vertex AI Models Modernity Guard', () => {
  it('centralizes all production model IDs on modern 2027+ lifecycle models', () => {
    expect(PRIMARY_TEXT_MODEL).toBe('gemini-3.8-flash');
    expect(FALLBACK_TEXT_MODEL).toBe('gemini-3.5-flash');
    expect(FAST_TEXT_MODEL).toBe('gemini-3.5-flash-lite');
    expect(SURGICAL_IMAGE_MODEL).toBe('gemini-3.1-flash-lite-image');
    expect(PRECISION_IMAGE_MODEL).toBe('gemini-3.1-flash-image');
    expect(PRO_IMAGE_MODEL).toBe('gemini-3-pro-image');
  });

  it('contains zero retired or soon-to-be-retired Gemini/Imagen model IDs in production code', () => {
    const repoRoot = path.resolve(__dirname, '../../..');
    const files = collectProductionSourceFiles(repoRoot);
    const violations: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      for (const deprecated of RETIRED_OR_DEPRECATED_MODELS) {
        if (content.includes(deprecated)) {
          violations.push(`${path.relative(repoRoot, file)} -> contains "${deprecated}"`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
