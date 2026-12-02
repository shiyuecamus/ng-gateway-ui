import { Buffer } from 'node:buffer';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { expect } from '@playwright/test';

import { api, initializeAdmin, test } from './gateway';

const logo = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNQKn8HAAJGAYi4gGHdAAAAAElFTkSuQmCC',
  'base64',
);
const favicon = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOwWBgKAAJDAS/QNePOAAAAAElFTkSuQmCC',
  'base64',
);

test('branding writes persist the title and distinct images across restart', async ({
  gateway,
  request,
}) => {
  const { token } = await initializeAdmin(request, gateway);
  const title = 'Gateway 品牌';
  await api(request, gateway, token, 'PUT', '/branding/title', { title });

  const assets = [
    { field: 'logo', path: '/branding/logo', bytes: logo },
    { field: 'favicon', path: '/branding/favicon.ico', bytes: favicon },
  ];
  const headers = {
    'X-Gateway-Contract': 'boot',
    Authorization: `Bearer ${token}`,
    Origin: gateway.origin,
  };
  for (const { field, bytes } of assets) {
    const response = await request.post(
      `${gateway.origin}/api/branding/${field}`,
      {
        headers,
        multipart: {
          file: { name: `${field}.png`, mimeType: 'image/png', buffer: bytes },
        },
      },
    );
    expect(response.status(), `upload ${field}`).toBe(200);
  }

  async function assertPublicBranding() {
    const metadata = await request.get(`${gateway.origin}/branding.json`);
    expect(metadata.status()).toBe(200);
    expect(await metadata.json()).toMatchObject({
      title,
      logoUrl: '/branding/logo',
      faviconUrl: '/branding/favicon.ico',
    });
    for (const { path, bytes } of assets) {
      const image = await request.get(`${gateway.origin}${path}`);
      expect(image.status()).toBe(200);
      expect(image.headers()['content-type']).toBe('image/png');
      expect(await image.body()).toEqual(bytes);
    }
  }

  await assertPublicBranding();
  const database = new DatabaseSync(
    resolve(gateway.directory, 'data/ng-gateway.db'),
    { readOnly: true },
  );
  try {
    const row = database
      .prepare(
        'SELECT app_title,logo_bytes,favicon_bytes FROM branding WHERE id=1',
      )
      .get();
    expect(row).toMatchObject({
      app_title: title,
      logo_bytes: new Uint8Array(logo),
      favicon_bytes: new Uint8Array(favicon),
    });
  } finally {
    database.close();
  }

  await gateway.restart();
  await assertPublicBranding();
});
