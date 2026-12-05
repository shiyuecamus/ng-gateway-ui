import type { Buffer } from 'node:buffer';

import { spawn } from 'node:child_process';

import { expect } from '@playwright/test';

export function startNativePeer(binary: string) {
  const child = spawn(binary, [], { stdio: ['ignore', 'pipe', 'pipe'] });
  const closed = new Promise<void>((done) => {
    child.once('close', () => done());
  });
  let output = '';
  child.on('error', (error) => {
    output += `${error.message}\n`;
  });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', (value: Buffer) => {
      output += value.toString();
    });
  }
  const rows = (): Record<string, unknown>[] =>
    output
      .split('\n')
      .slice(0, -1)
      .filter((line) => line.startsWith('{'))
      .map((line) => JSON.parse(line));
  const readiness = () => rows().find((row) => typeof row.port === 'number');
  return {
    rows,
    async ready() {
      await expect
        .poll(readiness, { message: 'independent libmodbus listener' })
        .toBeDefined();
      const listener = readiness();
      expect(
        listener,
        'NG_MODBUS_REFERENCE_PEER must be built from ng-gateway-southward/modbus/tests/fixtures/reference_peer.c',
      ).toMatchObject({
        fixture: 'modbus-driver-reference',
        library: '3.2.0',
        mode: 'tcp',
      });
      const port = listener?.port;
      if (typeof port !== 'number') throw new Error('Native peer has no port');
      return port;
    },
    async stop() {
      if (child.exitCode === null && child.signalCode === null)
        child.kill('SIGTERM');
      await closed;
      return output;
    },
  };
}
