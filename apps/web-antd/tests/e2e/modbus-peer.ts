import type { Socket } from 'node:net';

import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createConnection, createServer } from 'node:net';

import { expect } from '@playwright/test';

export function startNativePeer(binary: string) {
  const child = spawn(binary, [], {
    env: {},
    stdio: ['ignore', 'pipe', 'pipe'],
  });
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
      expect(child.signalCode === 'SIGTERM' || child.exitCode === 0).toBe(true);
      return output;
    },
  };
}

/** Relay every request unchanged. Intervene only on the selected complete
 * FC06 reply or on a separately armed single-word FC03 retirement barrier. */
export async function withholdWriteAcknowledgement(
  peerPort: number,
  policy: 'hold' | { address: number; value: number },
) {
  const sockets = new Set<Socket>();
  let withheld = 0;
  let holding = false;
  let heldReads = 0;
  let connections = 0;
  let recoveredWord: number | undefined;
  let failure: Error | undefined;
  const server = createServer((client) => {
    connections++;
    const upstream = createConnection(peerPort, '127.0.0.1');
    sockets.add(client);
    sockets.add(upstream);
    for (const [socket, other] of [
      [client, upstream],
      [upstream, client],
    ] as const) {
      socket.once('close', () => {
        sockets.delete(socket);
        other.destroy();
      });
      socket.once('error', () => socket.destroy());
    }
    client.pipe(upstream);
    let pending = Buffer.alloc(0);
    upstream.on('data', (data: Buffer) => {
      pending = Buffer.concat([pending, data]);
      while (pending.length >= 6) {
        const payload = pending.readUInt16BE(4);
        if (pending.readUInt16BE(2) !== 0 || payload < 2 || payload > 254) {
          failure = new Error('Invalid reply from the native peer');
          upstream.destroy();
          return;
        }
        const length = 6 + payload;
        if (pending.length < length) return;
        const frame = pending.subarray(0, length);
        pending = pending.subarray(length);
        if (
          holding &&
          frame.length === 11 &&
          frame[6] === 1 &&
          frame[7] === 3 &&
          frame[8] === 2
        ) {
          holding = false;
          heldReads++;
          continue;
        }
        // The actual native library has completed its register mutation here.
        if (frame[7] === 6 && frame.length === 12 && frame[6] === 1) {
          if (policy === 'hold') {
            withheld++;
            continue;
          }
          if (
            withheld === 0 &&
            frame.readUInt16BE(8) === policy.address &&
            frame.readUInt16BE(10) === policy.value
          ) {
            withheld++;
            client.destroy();
            upstream.destroy();
            return;
          }
        }
        if (
          policy !== 'hold' &&
          withheld === 1 &&
          frame.length === 11 &&
          frame[6] === 1 &&
          frame[7] === 3 &&
          frame[8] === 2
        )
          recoveredWord = frame.readUInt16BE(9);
        client.write(frame);
      }
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const bound = server.address();
  if (!bound || typeof bound === 'string') throw new Error('No relay port');
  return {
    port: bound.port,
    withheld: () => withheld,
    connections: () => connections,
    holdRead() {
      if (holding) throw new Error('An original read is already pending');
      holding = true;
    },
    heldReads: () => heldReads,
    recoveredWord: () => recoveredWord,
    async stop() {
      const closed = once(server, 'close');
      server.close();
      for (const socket of sockets) socket.destroy();
      await closed;
      if (failure) throw failure;
    },
  };
}
