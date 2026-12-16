import type { ChildProcess } from 'node:child_process';

import { Buffer } from 'node:buffer';
import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import process from 'node:process';
import { promisify } from 'node:util';

import { test } from '@playwright/test';

type Service = 'cjt188' | 'dlt645' | 'mc' | 'mms' | 'opcua-server';
type Probe = 'kafka' | 'opcua-control' | 'opcua-time' | 'pulsar';
type Role = Probe | Service;

interface Registration {
  baseSha256: string;
  entry: string;
  script: string;
  scriptSha256: string;
}

function digest(path: string) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

/** Resolve the registered venv entry without replacing it with the base interpreter. */
function selection(role: Role, entry: string | undefined, script: string) {
  const raw = process.env.NG_GATEWAY_REFERENCE_BINDINGS;
  const directory = process.env.NG_GATEWAY_REFERENCE_OBSERVATIONS;
  if (
    !raw ||
    !directory ||
    !isAbsolute(directory) ||
    realpathSync(directory) !== directory
  )
    throw new Error('Missing private observer directory or role bindings');
  const registrations = JSON.parse(raw) as Partial<Record<Role, Registration>>;
  const binding = registrations[role];
  if (
    !entry ||
    !isAbsolute(entry) ||
    !binding ||
    binding.entry !== entry ||
    !entry.endsWith('/bin/python') ||
    !isAbsolute(script) ||
    realpathSync(script) !== script ||
    binding.script !== script ||
    digest(script) !== binding.scriptSha256 ||
    digest(realpathSync(entry)) !== binding.baseSha256 ||
    !readFileSync(join(dirname(dirname(entry)), 'pyvenv.cfg'), 'utf8')
      .split('\n')
      .includes('include-system-site-packages = false')
  )
    throw new Error(`Unexpected reference interpreter or source for ${role}`);
  const journey = test.info().testId;
  const file = join(directory, randomUUID());
  const prefix = ['-I', '-B', '-u', script];
  function track(child: ChildProcess, args: string[]) {
    const chunks: Buffer[] = [];
    const stdout = createHash('sha256');
    let bytes = 0;
    let stdoutBytes = 0;
    let diagnostics = '';
    let overflow = false;
    function count(chunk: Buffer) {
      bytes += chunk.length;
      if (!overflow && bytes > 8 * 1024 * 1024) {
        overflow = true;
        child.kill('SIGTERM');
      }
    }
    child.stdout?.on('data', (data: Buffer | string) => {
      const chunk = typeof data === 'string' ? Buffer.from(data) : data;
      count(chunk);
      stdoutBytes += chunk.length;
      if (!overflow) chunks.push(chunk);
      stdout.update(chunk);
    });
    child.stderr?.on('data', (data: Buffer | string) => {
      const chunk = typeof data === 'string' ? Buffer.from(data) : data;
      count(chunk);
      if (!overflow) diagnostics += chunk.toString();
    });
    child.once('close', (code, signal) => {
      if ((code !== 0 || signal) && role === 'opcua-control') {
        writeFileSync(`${file}.failure`, diagnostics.slice(-4096), {
          flag: 'wx',
          mode: 0o600,
        });
      }
      const reports = diagnostics
        .split('\n')
        .filter((line) => line.startsWith('NG_REFERENCE '));
      // The parent reviews the private original before retiring this invocation.
      if (!overflow)
        writeFileSync(`${file}.stdout`, Buffer.concat(chunks), {
          flag: 'wx',
          mode: 0o600,
        });
      writeFileSync(
        `${file}.json`,
        JSON.stringify({
          args,
          bytes,
          code,
          journey,
          reports: reports.map((line) => line.slice('NG_REFERENCE '.length)),
          pid: child.pid,
          role,
          signal,
          stdoutBytes,
          stdoutSha256: stdout.digest('hex'),
        }),
        { flag: 'wx', mode: 0o600 },
      );
    });
  }
  return { entry, prefix, track };
}

/** Observe the actual service terminal and loaded libraries before its Playwright worker exits. */
export function startReference(
  role: Service,
  entry: string | undefined,
  script: string,
  args: string[],
) {
  const selected = selection(role, entry, script);
  const child = spawn(selected.entry, [...selected.prefix, ...args], {
    env: {},
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  selected.track(child, args);
  return child;
}

/** Single-response probes have short, separate payload and lifetime limits. */
export function probeReference(
  role: Probe,
  entry: string,
  script: string,
  args: string[],
) {
  const selected = selection(role, entry, script);
  const opcua = role === 'opcua-control' || role === 'opcua-time';
  const pending = promisify(execFile)(
    selected.entry,
    [...selected.prefix, ...args],
    {
      encoding: 'utf8',
      env: {},
      timeout: opcua ? 30_000 : 60_000,
      maxBuffer: opcua ? 256 * 1024 : 4 * 1024 * 1024,
    },
  );
  selected.track(pending.child, args);
  return pending;
}
