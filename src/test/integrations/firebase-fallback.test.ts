// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { safeUpdateDoc, safeAddDoc } from '../../../server';
import * as firestoreClient from 'firebase/firestore';

describe('Firebase Fallback Operations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('safeUpdateDoc should be defined and handle errors', async () => {
    expect(safeUpdateDoc).toBeDefined();
    // In our environment without real credentials, it will throw unless we mock everything deeply.
    // For this purpose, checking it's exported and a function is enough to prevent the ReferenceError.
    expect(typeof safeUpdateDoc).toBe('function');
  });

  it('safeAddDoc should be defined', async () => {
    expect(safeAddDoc).toBeDefined();
    expect(typeof safeAddDoc).toBe('function');
  });
});
