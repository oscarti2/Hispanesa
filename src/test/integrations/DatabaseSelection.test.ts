import { describe, it, expect, afterEach } from 'vitest';
import {
  resolveServerFirestoreDatabaseId,
  resolveClientFirestoreDatabaseId,
  resolveStockPhotosRootPrefix,
} from '../../config/appConfig';
import {
  getStockPhotosGenericasRoot,
  getStockPhotosMaquetadasRoot,
  validarDirLote,
} from '../../server/stockPhotosService';

describe('Database & Stock Photos Environment Selection Logic', () => {
  const prevStockPrefix = process.env.STOCK_PHOTOS_PREFIX;

  afterEach(() => {
    if (prevStockPrefix === undefined) delete process.env.STOCK_PHOTOS_PREFIX;
    else process.env.STOCK_PHOTOS_PREFIX = prevStockPrefix;
  });

  describe('resolveServerFirestoreDatabaseId', () => {
    it('prioritizes explicit FIRESTORE_DATABASE_ID over NODE_ENV and applet config', () => {
      expect(
        resolveServerFirestoreDatabaseId({
          envDatabaseId: 'baffer-test',
          nodeEnv: 'production',
          configDatabaseId: 'baffer-other',
        })
      ).toBe('baffer-test');

      expect(
        resolveServerFirestoreDatabaseId({
          envDatabaseId: '  baffer-staging  ',
          nodeEnv: 'development',
          configDatabaseId: 'baffer-test',
        })
      ).toBe('baffer-staging');
    });

    it('uses baffer-main in production when FIRESTORE_DATABASE_ID is not set', () => {
      expect(
        resolveServerFirestoreDatabaseId({
          nodeEnv: 'production',
          configDatabaseId: 'baffer-test',
        })
      ).toBe('baffer-main');
    });

    it('uses configDatabaseId in non-production when FIRESTORE_DATABASE_ID is not set', () => {
      expect(
        resolveServerFirestoreDatabaseId({
          nodeEnv: 'development',
          configDatabaseId: 'custom-db',
        })
      ).toBe('custom-db');
    });

    it('defaults to baffer-test in development when neither env nor config is set', () => {
      expect(resolveServerFirestoreDatabaseId({ nodeEnv: 'development' })).toBe('baffer-test');
    });
  });

  describe('resolveClientFirestoreDatabaseId', () => {
    it('prioritizes runtimeDatabaseId injected by the server over vite env and host detection', () => {
      expect(
        resolveClientFirestoreDatabaseId({
          runtimeDatabaseId: 'baffer-test',
          viteDatabaseId: 'baffer-main',
          isDevClient: false,
          configDatabaseId: 'baffer-main',
        })
      ).toBe('baffer-test');
    });

    it('prioritizes explicit VITE_FIRESTORE_DATABASE_ID when runtimeDatabaseId is absent', () => {
      expect(
        resolveClientFirestoreDatabaseId({
          viteDatabaseId: 'baffer-custom',
          isDevClient: false,
          configDatabaseId: 'baffer-test',
        })
      ).toBe('baffer-custom');
    });

    it('uses baffer-main on production hosts when neither runtime nor vite env is set', () => {
      expect(
        resolveClientFirestoreDatabaseId({
          isDevClient: false,
          configDatabaseId: 'baffer-test',
        })
      ).toBe('baffer-main');
    });

    it('uses configDatabaseId or baffer-test on dev/test/preview hosts', () => {
      expect(
        resolveClientFirestoreDatabaseId({
          isDevClient: true,
          configDatabaseId: 'baffer-test',
        })
      ).toBe('baffer-test');

      expect(
        resolveClientFirestoreDatabaseId({
          isDevClient: true,
        })
      ).toBe('baffer-test');
    });
  });

  describe('resolveStockPhotosRootPrefix & test isolation', () => {
    it('uses stock-photos-test when databaseId is baffer-test outside Vitest default', () => {
      expect(
        resolveStockPhotosRootPrefix({
          databaseId: 'baffer-test',
          nodeEnv: 'production',
        })
      ).toBe('stock-photos-test');

      expect(
        resolveStockPhotosRootPrefix({
          databaseId: 'baffer-main',
          nodeEnv: 'production',
        })
      ).toBe('stock-photos');
    });

    it('prioritizes explicit STOCK_PHOTOS_PREFIX and validates dirPath strictly inside active root', () => {
      process.env.STOCK_PHOTOS_PREFIX = 'stock-photos-test';
      expect(getStockPhotosGenericasRoot()).toBe('stock-photos-test/GENERICAS');
      expect(getStockPhotosMaquetadasRoot()).toBe('stock-photos-test/maquetadas');

      // En entorno test solo admite lotes dentro de stock-photos-test/GENERICAS y rechaza los de prod
      expect(validarDirLote('stock-photos-test/GENERICAS/TOYOTA/YARIS/2024/ACTIVE/BLANCO')).toBe(
        'stock-photos-test/GENERICAS/TOYOTA/YARIS/2024/ACTIVE/BLANCO'
      );
      expect(() =>
        validarDirLote('stock-photos/GENERICAS/TOYOTA/YARIS/2024/ACTIVE/BLANCO')
      ).toThrow();
    });
  });
});
