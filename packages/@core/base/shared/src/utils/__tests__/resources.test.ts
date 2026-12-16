import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadScript } from '../resources';

const testJsPath = 'https://assets.example.invalid/example.js';

describe('loadScript', () => {
  beforeEach(() => {
    // Keep real script nodes detached so that only the events dispatched by
    // the test can complete a load. Connecting them would start a real fetch.
    const head = document.createElement('head');
    vi.stubGlobal('document', {
      createElement: document.createElement.bind(document),
      head,
      querySelector: head.querySelector.bind(head),
    } satisfies Pick<Document, 'createElement' | 'head' | 'querySelector'>);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should resolve when the script loads successfully', async () => {
    const promise = loadScript(testJsPath);

    const script = document.querySelector(
      `script[src="${testJsPath}"]`,
    ) as HTMLScriptElement;
    expect(script).toBeTruthy();
    expect(script.isConnected).toBe(false);

    script.dispatchEvent(new Event('load'));
    await expect(promise).resolves.toBeUndefined();
  });

  it('should not insert duplicate script and resolve immediately if already loaded', async () => {
    const existing = document.createElement('script');
    existing.src = 'bar.js';
    document.head.append(existing);
    expect(existing.isConnected).toBe(false);

    const promise = loadScript('bar.js');
    await expect(promise).resolves.toBeUndefined();

    const scripts = document.head.querySelectorAll('script[src="bar.js"]');
    expect(scripts).toHaveLength(1);
    expect(scripts[0]).toBe(existing);
  });

  it('should reject when the script fails to load', async () => {
    const promise = loadScript('error.js');

    const script = document.querySelector(
      'script[src="error.js"]',
    ) as HTMLScriptElement;
    expect(script).toBeTruthy();
    expect(script.isConnected).toBe(false);

    script.dispatchEvent(new Event('error'));
    await expect(promise).rejects.toThrow('Failed to load script: error.js');
  });

  it('should handle multiple concurrent calls and only insert one script tag', async () => {
    const p1 = loadScript(testJsPath);
    const p2 = loadScript(testJsPath);

    const script = document.querySelector(
      `script[src="${testJsPath}"]`,
    ) as HTMLScriptElement;
    expect(script).toBeTruthy();
    expect(script.isConnected).toBe(false);

    script.dispatchEvent(new Event('load'));
    await expect(p1).resolves.toBeUndefined();
    await expect(p2).resolves.toBeUndefined();

    const scripts = document.head.querySelectorAll(
      `script[src="${testJsPath}"]`,
    );
    expect(scripts).toHaveLength(1);
  });
});
