import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import '../../utils/domDefense';

describe('DOM Reconciliation Defense & Anti-Translation Configuration', () => {
  it('index.html must have lang="es", translate="no" and google notranslate meta', () => {
    const indexPath = path.resolve(process.cwd(), 'index.html');
    const content = fs.readFileSync(indexPath, 'utf-8');

    expect(content).toContain('lang="es"');
    expect(content).toContain('translate="no"');
    expect(content).toContain('class="notranslate"');
    expect(content).toContain('<meta name="google" content="notranslate" />');
  });

  it('Node.prototype.removeChild handles orphaned or third-party modified child nodes without throwing', () => {
    // Import main to apply monkey patch if in browser-like environment (jsdom)
    const parent = document.createElement('div');
    const foreignParent = document.createElement('div');
    const child = document.createElement('span');

    foreignParent.appendChild(child);

    // If an external tool moved `child` to `foreignParent`, calling `parent.removeChild(child)`
    // would normally throw: "Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node."
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    // Ensure the monkey patch works as intended
    const originalRemoveChild = Node.prototype.removeChild;
    let didThrow = false;
    try {
      // With our patch, it should not throw
      parent.removeChild(child);
    } catch (e) {
      didThrow = true;
    }

    expect(didThrow).toBe(false);
    warnSpy.mockRestore();
  });

  it('Node.prototype.insertBefore handles reference nodes from different parent without throwing', () => {
    const parent = document.createElement('div');
    const foreignParent = document.createElement('div');
    const refNode = document.createElement('span');
    const newNode = document.createElement('b');

    foreignParent.appendChild(refNode);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    let didThrow = false;
    try {
      parent.insertBefore(newNode, refNode);
    } catch (e) {
      didThrow = true;
    }

    expect(didThrow).toBe(false);
    warnSpy.mockRestore();
  });
});
