// @vitest-environment node
process.env.NODE_ENV = 'test';

import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import request from 'supertest';
import sharp from 'sharp';

const { app } = await import('../../../server');

describe('Showroom Images and Background API', () => {
  const assetsDir = path.join(process.cwd(), 'assets');
  const expectedImages = [
    { name: 'showroom_toyota.jpg', minSize: 10000, typeParam: 'toyota' },
    { name: 'showroom_lexus_cero.jpg', minSize: 10000, typeParam: 'lexus_cero' },
    { name: 'showroom_lexus_eco.jpg', minSize: 10000, typeParam: 'lexus_eco' },
    { name: 'showroom.jpg', minSize: 10000, typeParam: 'default' },
  ];

  it('should have all showroom image assets existing in assets/ directory with valid image structure', async () => {
    for (const img of expectedImages) {
      const filePath = path.join(assetsDir, img.name);
      expect(fs.existsSync(filePath), `File ${img.name} should exist in assets directory`).toBe(true);
      
      const stats = fs.statSync(filePath);
      expect(stats.size, `File ${img.name} should be larger than ${img.minSize} bytes`).toBeGreaterThan(img.minSize);

      const metadata = await sharp(filePath).metadata();
      expect(metadata.width).toBeGreaterThan(0);
      expect(metadata.height).toBeGreaterThan(0);
      expect(['jpeg', 'png', 'webp']).toContain(metadata.format);
    }
  });

  it('should serve valid showroom background images via GET /api/gemini/showroom-bg', async () => {
    for (const img of expectedImages) {
      const res = await request(app)
        .get(`/api/gemini/showroom-bg?type=${img.typeParam}`)
        .expect(200);

      expect(res.headers['content-type']).toContain('image/');
      expect(res.body).toBeDefined();
      expect(Buffer.isBuffer(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(img.minSize);

      const metadata = await sharp(res.body).metadata();
      expect(metadata.width).toBeGreaterThan(0);
      expect(metadata.height).toBeGreaterThan(0);
    }
  });
});
