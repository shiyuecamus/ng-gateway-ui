import type {
  EngineeringStatus,
  GooseSourceRequest,
} from '#/api/core/engineering';

import { describe, expect, it, vi } from 'vitest';

import {
  describeFailure,
  engineeringServiceAlert,
  validNamespaceBasis,
} from '#/views/southward/commissioning/iec61850/engineering-evidence';

vi.mock('@vben/locales', () => ({
  $t: (key: string, values?: { operations: string }) =>
    [key.split('.').at(-1), values?.operations].filter(Boolean).join(' '),
}));

describe('engineering service availability', () => {
  const ready: EngineeringStatus = {
    documentImportAvailable: true,
    gooseSourcePlanAvailable: true,
    maxBrowseBytes: 262_144,
    maxInputBytes: 16_777_216,
    maxJobs: 2,
    maxMappingBytes: 262_144,
    maxMappingPoints: 10,
    maxPageNodes: 64,
    maxSourceBytes: 262_144,
    maxSourceWork: 100,
    mmsCaptureAvailable: true,
    nsdImportAvailable: true,
    sclImportAvailable: true,
    storeAvailable: true,
    unavailableReason: null,
  };
  const failed = {
    ...ready,
    gooseSourcePlanAvailable: false,
    nsdImportAvailable: false,
    sclImportAvailable: false,
    unavailableReason: 'XSD worker heap',
  };

  it('keeps the actual validator cause and identifies working services until recovery', () => {
    expect(engineeringServiceAlert(null)).toBeUndefined();
    expect(engineeringServiceAlert(failed)).toEqual({
      description: failed.unavailableReason,
      message:
        'validatorUnavailable sclImport / nsdImport / goosePlan otherServicesAvailable',
      type: 'warning',
    });
    expect(engineeringServiceAlert(ready)).toBeUndefined();
  });

  it('reports a storage outage separately and never promises disabled operations', () => {
    expect(
      engineeringServiceAlert({
        ...failed,
        documentImportAvailable: false,
        mmsCaptureAvailable: false,
        storeAvailable: false,
        unavailableReason: 'asset directory locked',
      }),
    ).toEqual({
      description: 'asset directory locked',
      message: 'unavailable',
      type: 'error',
    });
    expect(
      engineeringServiceAlert({
        ...ready,
        mmsCaptureAvailable: false,
        nsdImportAvailable: false,
      }),
    ).toEqual({
      description: undefined,
      message: 'validatorUnavailable nsdImport',
      type: 'warning',
    });
  });
});

const digest = (value: string) => value.repeat(64);
type Selection = {
  data: string[];
  services: [
    GooseSourceRequest['namespaces']['services'][number],
    ...GooseSourceRequest['namespaces']['services'],
  ];
};
const basis = (): Selection => ({
  data: [digest('1'), digest('2')],
  services: [
    {
      service: digest('3'),
      applicability: digest('4'),
      data: digest('1'),
      primitives: ['octet6'],
    },
  ],
});

describe('explicit namespace original selection', () => {
  it('accepts explicit absence, complete pins and shared applicability originals', () => {
    expect(validNamespaceBasis({ data: [], services: [] }, [])).toBe(true);
    const selected = basis();
    selected.services.push({
      service: digest('5'),
      applicability: digest('4'),
      data: digest('2'),
      primitives: ['octet16'],
    });
    expect(validNamespaceBasis(selected, [digest('a'), digest('b')])).toBe(
      true,
    );
  });

  it('rejects absent bindings, malformed digests, role substitution and duplicates', () => {
    const changes: ((value: Selection) => void)[] = [
      (value) => {
        value.data.push(digest('1'));
      },
      (value) => {
        value.data[0] = digest('A');
      },
      (value) => {
        value.data[0] = ` ${digest('1')}`;
      },
      (value) => {
        value.services[0].data = digest('5');
      },
      (value) => {
        value.services[0].service = digest('1');
      },
      (value) => {
        value.services[0].applicability = digest('1');
      },
      (value) => {
        value.services[0].applicability = digest('3');
      },
      (value) => {
        value.services[0].primitives = ['octet6', 'octet6'];
      },
      (value) => {
        value.services.push({
          service: digest('4'),
          applicability: digest('5'),
          data: digest('1'),
          primitives: [],
        });
      },
      (value) => {
        value.services.push({
          service: digest('5'),
          applicability: digest('3'),
          data: digest('1'),
          primitives: [],
        });
      },
      (value) => {
        value.services.push({ ...value.services[0] });
      },
    ];
    for (const change of changes) {
      const selected = basis();
      change(selected);
      expect(validNamespaceBasis(selected, [])).toBe(false);
    }
    for (const source of [digest('1'), digest('3'), digest('4')])
      expect(validNamespaceBasis(basis(), [source])).toBe(false);
  });

  it('enforces a complete original count before selection work', () => {
    const data = Array.from({ length: 64 }, (_, index) =>
      index.toString(16).padStart(64, '0'),
    );
    expect(validNamespaceBasis({ data, services: [] }, [])).toBe(true);
    data.push('f'.repeat(64));
    expect(validNamespaceBasis({ data, services: [] }, [])).toBe(false);
  });
});

/** Real structured API diagnostics must survive instead of becoming a generic failure. */
it('preserves server diagnostics and keeps unsupported failures explicit', () => {
  expect(
    describeFailure(
      { message: 'Imported definition may not be redefined' },
      'fallback',
    ),
  ).toBe('Imported definition may not be redefined');
  expect(describeFailure(new Error('source role differs'), 'fallback')).toBe(
    'source role differs',
  );
  for (const cause of [
    null,
    undefined,
    { message: '' },
    { message: 7 },
    'unexpected',
  ]) {
    expect(describeFailure(cause, 'fallback')).toBe('fallback');
  }
});

it('prefers the actual engineering refusal over the HTTP transport message', () => {
  const message =
    'UnprocessableEntity: `engineering selection does not identify a model node`';
  const refusal = Object.assign(
    new Error('Request failed with status code 422'),
    { response: { data: { error: 'Unprocessable Entity', message } } },
  );
  expect(describeFailure(refusal, 'fallback')).toBe(message);
  expect(
    describeFailure(
      {
        message: 'request was cancelled',
        response: { data: { message: ' ' } },
      },
      'fallback',
    ),
  ).toBe('request was cancelled');
});
