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
  policy:
    | 'hold'
    | { address: number; downstreamTimeout?: boolean; value: number },
) {
  const sockets = new Set<Socket>();
  let withheld = 0;
  let lateResponses = 0;
  let releaseLate: (() => boolean) | undefined;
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
    // The read response carries no address. Bind it to this connection's
    // transaction and original range before recording a recovered register.
    const issued = new Map<
      number,
      {
        address: number;
        afterWrite: boolean;
        code: number;
        unit: number;
        word: number;
      }
    >();
    let incoming = Buffer.alloc(0);
    client.on('data', (data: Buffer) => {
      incoming = Buffer.concat([incoming, data]);
      while (incoming.length >= 6) {
        const payload = incoming.readUInt16BE(4);
        if (incoming.readUInt16BE(2) !== 0 || payload < 2 || payload > 254) {
          failure = new Error('Invalid request to the native peer');
          client.destroy();
          return;
        }
        const size = payload + 6;
        if (incoming.length < size) return;
        const id = incoming.readUInt16BE(0);
        const code = incoming.readUInt8(7);
        if (issued.has(id)) {
          failure = new Error('Concurrent duplicate Modbus transaction');
          client.destroy();
          return;
        }
        if (size === 12 && (code === 3 || code === 6)) {
          issued.set(id, {
            address: incoming.readUInt16BE(8),
            afterWrite: withheld === 1,
            code,
            unit: incoming.readUInt8(6),
            word: incoming.readUInt16BE(10),
          });
        }
        incoming = incoming.subarray(size);
      }
    });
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
        const id = frame.readUInt16BE(0);
        const original = issued.get(id);
        issued.delete(id);
        if (
          (frame[7] === 3 || frame[7] === 6) &&
          (!original ||
            original.unit !== frame[6] ||
            original.code !== frame[7] ||
            (original.code === 6 &&
              (frame.length !== 12 ||
                frame.readUInt16BE(8) !== original.address ||
                frame.readUInt16BE(10) !== original.word)))
        ) {
          failure = new Error('Unmatched native register response');
          upstream.destroy();
          return;
        }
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
            if (policy.downstreamTimeout) {
              const exception = Buffer.from(frame.subarray(0, 9));
              exception.writeUInt16BE(3, 4);
              exception[7] = 0x86;
              exception[8] = 11; // Gateway target device failed to respond (0x0B).
              const echo = Buffer.from(frame);
              releaseLate = () => {
                if (client.destroyed) return false;
                client.write(echo, () => {
                  lateResponses++;
                });
                return true;
              };
              client.write(exception);
              continue;
            }
            client.destroy();
            upstream.destroy();
            return;
          }
        }
        if (
          policy !== 'hold' &&
          original?.afterWrite &&
          frame[6] === 1 &&
          frame[7] === 3 &&
          frame[8] === 2 * original.word &&
          frame.length === 9 + 2 * original.word &&
          original.address <= policy.address &&
          policy.address < original.address + original.word
        )
          recoveredWord = frame.readUInt16BE(
            9 + 2 * (policy.address - original.address),
          );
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
    lateResponses: () => lateResponses,
    sendOriginal() {
      const send = releaseLate;
      releaseLate = undefined;
      if (!send) throw new Error('Missing late response');
      return send();
    },
    async stop() {
      const closed = once(server, 'close');
      server.close();
      for (const socket of sockets) socket.destroy();
      await closed;
      if (failure) throw failure;
    },
  };
}
