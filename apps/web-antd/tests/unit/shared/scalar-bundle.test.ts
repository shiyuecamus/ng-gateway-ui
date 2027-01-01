import { Buffer } from 'node:buffer';
import { resolve } from 'node:path';

import { DataType } from '@vben/types';

import { build } from 'vite';
import { expect, it } from 'vitest';

it('opens an action page with an exact fractional default in the ES2015 bundle', async () => {
  // Source tests use modern syntax. Exercise the same lowering as the UI build.
  const result = await build({
    build: {
      lib: {
        entry: resolve(import.meta.dirname, '../../../src/shared/scalar.ts'),
        formats: ['es'],
      },
      target: 'es2015',
      write: false,
    },
    configFile: false,
    logLevel: 'error',
  });
  const [output] = Array.isArray(result) ? result : [result];
  if (!output || !('output' in output)) throw new Error('Missing UI bundle');
  const [chunk] = output.output;
  if (chunk?.type !== 'chunk') throw new Error('Missing scalar module');
  expect(chunk.imports).toEqual([]);
  const source = Buffer.from(chunk.code).toString('base64');
  const scalar: typeof import('#/shared/scalar') = await import(
    `data:text/javascript;base64,${source}`
  );

  const single = '0.100000001490116119384765625';
  const page = `{"records":[{"default_value":${single}},{"default_value":-0.0}]}`;
  expect(scalar.stringifyExact(scalar.readExactResponse(page))).toBe(page);
  expect(scalar.numericInput(DataType.Float32, single)).toBeDefined();
  expect(
    scalar.numericInput(DataType.Float32, '0.10000000149011612'),
  ).toBeUndefined();
  expect(() => scalar.readExactResponse('0.10000000000000001')).toThrow(
    RangeError,
  );
});
