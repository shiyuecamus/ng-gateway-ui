import type { BrowserContext, Page } from '@playwright/test';

import type { Gateway } from './gateway';

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { expect } from '@playwright/test';

import { api, initializeAdmin, test } from './gateway';

// Watch policy refusals too: a request stopped by CSP may never reach routing.
async function observe(
  context: BrowserContext,
  page: Page,
  gateway: Gateway,
  intercept: boolean,
) {
  const outside = new Set<string>();
  const expectedWs = gateway.origin.replace(/^http/, 'ws');
  context.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== gateway.origin)
      outside.add(url.origin);
  });
  const observePage = (tab: Page) => {
    tab.on('websocket', (ws) => {
      const url = new URL(ws.url());
      if (url.origin !== expectedWs) outside.add(url.origin);
    });
    tab.on('console', (message) => {
      if (message.text().startsWith('policy-refusal:'))
        outside.add(message.text());
    });
  };
  observePage(page);
  context.on('page', observePage);
  await context.addInitScript(() => {
    const { document } = globalThis as unknown as {
      document: {
        addEventListener: (
          type: 'securitypolicyviolation',
          listener: (event: { effectiveDirective: string }) => void,
        ) => void;
      };
    };
    document.addEventListener('securitypolicyviolation', (event) => {
      console.warn(`policy-refusal:${event.effectiveDirective}`);
    });
  });
  if (intercept) {
    await context.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === gateway.origin) return route.continue();
      outside.add(url.origin);
      await route.abort('blockedbyclient');
    });
  }
  return outside;
}

async function signIn(page: Page, origin: string, password: string) {
  const login = `${origin}/#/auth/login`;
  const entry =
    page.url() === login ? await page.reload() : await page.goto(login);
  expect(entry?.headers()['content-security-policy']).toContain(
    "connect-src 'self'",
  );
  await page
    .getByPlaceholder('请输入用户名', { exact: true })
    .fill('system_admin');
  await page.getByPlaceholder('密码', { exact: true }).fill(password);
  await expect(page.locator('a[href^="http"],a[href^="//"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'login', exact: true }).click();
  await expect(page).toHaveURL(/\/home/);
  await expect(page.locator('div.h-3.w-3.rounded-full').first()).toHaveClass(
    /bg-emerald-400/,
  );
}

async function defaultPicture(page: Page, gateway: Gateway) {
  const photo = page.locator('header img[src*="pro-avatar-"]').first();
  await expect(photo).toBeVisible();
  const source = await photo.evaluate(
    async (img: {
      currentSrc: string;
      decode: () => Promise<void>;
      naturalHeight: number;
      naturalWidth: number;
    }) => {
      await img.decode();
      return {
        origin: new URL(img.currentSrc).origin,
        width: img.naturalWidth,
        height: img.naturalHeight,
      };
    },
  );
  expect(source).toEqual({ origin: gateway.origin, width: 3584, height: 3584 });
}

function accountMenu(page: Page) {
  return page
    .locator('header button[aria-haspopup="menu"]')
    .filter({ has: page.locator('.size-8') });
}

interface AssignedMenu {
  children?: AssignedMenu[];
  meta: { hideInMenu?: boolean; icon?: string };
  path: string;
}

/** Discover coverage from the running gateway, independently of the UI icon manifest. */
async function verifyMenu(page: Page, menus: AssignedMenu[]) {
  for (const { children, meta, path } of menus) {
    if (meta.hideInMenu) continue;
    if (!meta.icon || !/^[\w-]+:[\w-]+$/.test(meta.icon)) {
      throw new Error(`Missing icon in the installed menu for ${path}`);
    }
    const glyph = page.locator(`svg[data-icon="${meta.icon}"]:visible`).first();
    await expect(glyph, path).toBeVisible();
    await expect(
      glyph.locator('path,rect,circle,polygon').first(),
      path,
    ).toBeAttached();
    if (children?.length) {
      await glyph.click();
      await verifyMenu(page, children);
    }
  }
}

test.describe('isolated management console', () => {
  test.use({ serviceWorkers: 'block' });

  test('cold browser renders assigned icons and the default avatar using only the gateway', async ({
    context,
    gateway,
    page,
    request,
  }) => {
    const { password, token } = await initializeAdmin(request, gateway);
    const username = 'offline_operator';
    await api(request, gateway, token, 'POST', '/user', {
      username,
      nickname: 'Offline Operator',
      password: 'Independent browser fixture only 123',
    });
    const db = new DatabaseSync(
      resolve(gateway.directory, 'data/ng-gateway.db'),
      { readOnly: true },
    );
    try {
      expect(
        db
          .prepare('SELECT avatar FROM user WHERE username IN (?, ?)')
          .all('system_admin', username),
      ).toEqual([{ avatar: null }, { avatar: null }]);
    } finally {
      db.close();
    }
    const usage = await api(
      request,
      gateway,
      token,
      'GET',
      '/system/resource-quotas',
    );
    expect(usage.webUiPreparation).toMatchObject({
      sourceMode: gateway.uiMode,
      treeId: gateway.uiTree,
    });
    const outside = await observe(context, page, gateway, true);
    const libraryRequests: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('gateway-icon-library'))
        libraryRequests.push(req.resourceType());
    });
    await signIn(page, gateway.origin, password);
    await expect(
      page.locator('svg[data-icon="ic:baseline-home"]:visible path').first(),
    ).toHaveAttribute('d', /^M10 20v-6h4v6/);
    await expect(
      page.locator('svg[data-icon="mdi:cogs"]:visible path').first(),
    ).toHaveAttribute('d', /^M15\.9 18\.45/);
    await defaultPicture(page, gateway);
    const assigned = await api(
      request,
      gateway,
      token,
      'GET',
      '/menu/accessable',
    );
    await verifyMenu(page, assigned);
    const image = await page
      .locator('header img[src*="pro-avatar-"]')
      .first()
      .getAttribute('src');
    if (!image) throw new Error('Missing avatar source');
    const original = await request.get(new URL(image, gateway.origin).href);
    expect(original.headers()['content-type']).toContain('image/webp');
    expect(await original.body()).toEqual(
      await readFile(
        resolve(import.meta.dirname, '../../src/assets/pro-avatar.webp'),
      ),
    );
    await accountMenu(page).click();
    await expect(
      page.getByRole('menuitem', { name: /退出登录/ }),
    ).toBeVisible();
    await expect(
      page.getByRole('menuitem', { name: /GitHub|文档|问题反馈/ }),
    ).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.goto(`${gateway.origin}/#/system/user`);
    const row = page.locator('tr').filter({ hasText: username });
    await expect(row).toBeVisible();
    await expect(
      page.locator('svg[data-icon="ic:outline-person"]:visible path').first(),
    ).toHaveAttribute('d', /^M12 6c1\.1/);
    for (const [label, path] of [
      ['重置密码', /^m15\.5 7\.5/],
      ['分配角色', /^M16 21v-2/],
      ['编辑', /^M12 3H5/],
      ['删除', /^M10 11v6/],
    ] as const) {
      const icon = row
        .getByRole('button', { name: label, exact: true })
        .locator('svg');
      await expect(icon).toBeVisible();
      await expect(icon.locator('path').first()).toHaveAttribute('d', path);
    }
    await row.getByRole('button', { name: '编辑', exact: true }).click();
    await expect(page.getByRole('dialog').getByLabel(/昵称$/)).toHaveValue(
      'Offline Operator',
    );
    expect(libraryRequests).toEqual([]);
    expect([...outside]).toEqual([]);
  });

  test('broken local account picture falls back once and survives a missing default', async ({
    context,
    gateway,
    page,
    request,
  }) => {
    const { password } = await initializeAdmin(request, gateway);
    await gateway.restart(undefined, () => {
      const db = new DatabaseSync(
        resolve(gateway.directory, 'data/ng-gateway.db'),
      );
      try {
        db.prepare('UPDATE user SET avatar=? WHERE id=1').run(
          '/static/absent-account.webp',
        );
      } finally {
        db.close();
      }
    });
    const outside = await observe(context, page, gateway, true);
    await signIn(page, gateway.origin, password);
    await defaultPicture(page, gateway);
    let requests = 0;
    await page.route('**/pro-avatar-*.webp', async (route) => {
      requests++;
      await route.fulfill({ status: 404 });
    });
    const failed = page.waitForResponse(
      (response) =>
        response.url().includes('/pro-avatar-') && response.status() === 404,
    );
    await page.reload();
    await failed;
    await expect(accountMenu(page).locator('img')).toHaveJSProperty(
      'complete',
      true,
    );
    const fallback = accountMenu(page).getByRole('img', {
      name: 'System Administrator',
    });
    await expect(fallback.locator('circle')).toBeVisible();
    await expect(fallback.locator('path')).toBeVisible();
    await expect(accountMenu(page).locator('img:visible')).toHaveCount(0);
    expect(requests).toBeGreaterThan(0);
    expect(requests).toBeLessThanOrEqual(2);
    expect([...outside]).toEqual([]);
  });

  test('an off-origin runtime API configuration is refused before login or connection', async ({
    context,
    gateway,
    page,
  }) => {
    const outside = await observe(context, page, gateway, true);
    await page.route('**/_app.config.js*', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: 'window._VBEN_ADMIN_PRO_APP_CONF_={VITE_GLOB_API_URL:"https://outside.invalid/api"};',
      }),
    );
    await page.goto(`${gateway.origin}/#/auth/login`);
    await expect(page.getByRole('alert')).toContainText('请检查网关地址');
    await expect(page.locator('input[type=password]')).toHaveCount(0);
    expect([...outside]).toEqual([]);
  });
});

test('upgrade keeps storage and restores authorized menus without loading stale URLs', async ({
  context,
  gateway,
  page,
  request,
}) => {
  // Real HTTP caching and normal service-worker handling, no route interception.
  const { password } = await initializeAdmin(request, gateway);
  const hostile = 'https://retired-resources.invalid/asset.webp';
  await gateway.restart(undefined, () => {
    const db = new DatabaseSync(
      resolve(gateway.directory, 'data/ng-gateway.db'),
    );
    try {
      db.prepare('UPDATE user SET avatar=? WHERE id=1').run(hostile);
      db.prepare('UPDATE menu SET icon=? WHERE id=1').run('lucide:radio-tower');
      db.prepare('UPDATE menu SET icon=? WHERE id=2').run(hostile);
    } finally {
      db.close();
    }
  });

  const outside = await observe(context, page, gateway, false);
  await page.goto(`${gateway.origin}/#/auth/login`);
  await page.getByPlaceholder('请输入用户名', { exact: true }).waitFor();
  await expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage).some((key) => key.endsWith('-preferences')),
      ),
    )
    .toBeTruthy();
  await page.evaluate(
    ({ oldUrl, hostname }) => {
      const key = Object.keys(localStorage).find((k) =>
        k.endsWith('-preferences'),
      );
      if (!key) throw new Error('Missing stored preferences');
      const previous = localStorage.getItem(key);
      if (!previous) throw new Error('Missing previous UI settings');
      const preferences = JSON.parse(previous);
      preferences.value.app.defaultAvatar = oldUrl;
      preferences.value.theme.mode = 'light';
      preferences.value.logo = {
        ...preferences.value.logo,
        source: oldUrl,
        sourceDark: oldUrl,
      };
      preferences.value.copyright.companySiteLink = oldUrl;
      preferences.value.widget.notification = true;
      localStorage.setItem(key, JSON.stringify(preferences));
      localStorage.setItem(
        `__search-history-${hostname}__`,
        JSON.stringify([
          { name: 'Old name', icon: oldUrl, path: '/system/user' },
          { name: 'Unauthorized history', icon: oldUrl, path: '/retired' },
        ]),
      );
      sessionStorage.setItem(
        key.replace(/-preferences$/, '-core-tabbar'),
        JSON.stringify({
          tabs: [
            {
              path: '/system/user',
              fullPath: '/system/user',
              name: 'Old name',
              meta: { icon: oldUrl, iframeSrc: oldUrl, keepAlive: true },
            },
            {
              path: '/retired',
              fullPath: '/retired',
              name: 'Retired',
              meta: { icon: oldUrl },
            },
          ],
        }),
      );
    },
    { oldUrl: hostile, hostname: new URL(gateway.origin).hostname },
  );
  await signIn(page, gateway.origin, password);
  await defaultPicture(page, gateway);
  await expect(
    page.locator('svg[data-icon="lucide:radio-tower"]:visible path').first(),
  ).toBeVisible();
  await expect(
    page.locator('[data-icon-fallback]:visible').first(),
  ).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0);
  await page.locator('header kbd').filter({ hasText: 'K' }).first().click();
  const history = page.locator('[data-search-item]');
  await expect(history).toHaveCount(1);
  await expect(
    history.locator('svg[data-icon="ic:outline-person"]'),
  ).toBeVisible();
  await expect(history).not.toContainText('Old name');
  await page.keyboard.press('Escape');
  await page.reload();
  await defaultPicture(page, gateway);
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
  await page
    .getByRole('button', { name: '偏好设置', exact: true })
    .first()
    .click();
  const reset = page.getByRole('button', { name: '重置偏好设置', exact: true });
  await reset.click();
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  await defaultPicture(page, gateway);
  await expect(
    page.locator(
      'a[href^="http"],img[src^="https://retired-resources.invalid"]',
    ),
  ).toHaveCount(0);
  expect([...outside]).toEqual([]);
  const db = new DatabaseSync(
    resolve(gateway.directory, 'data/ng-gateway.db'),
    { readOnly: true },
  );
  try {
    expect(
      db.prepare('SELECT avatar FROM user WHERE id=1').get(),
    ).toMatchObject({ avatar: hostile });
    expect(db.prepare('SELECT icon FROM menu WHERE id=2').get()).toMatchObject({
      icon: hostile,
    });
  } finally {
    db.close();
  }
});

test('clearing stale preferences and logging in again preserves a valid local account image', async ({
  context,
  gateway,
  page,
  request,
}) => {
  const { password } = await initializeAdmin(request, gateway);
  await gateway.restart(undefined, () => {
    const db = new DatabaseSync(
      resolve(gateway.directory, 'data/ng-gateway.db'),
    );
    try {
      db.prepare('UPDATE user SET avatar=? WHERE id=1').run('/static/logo.png');
    } finally {
      db.close();
    }
  });
  const outside = await observe(context, page, gateway, false);
  await signIn(page, gateway.origin, password);
  const picture = accountMenu(page).locator('img');
  await expect(picture).toBeVisible();
  await expect(picture).toHaveAttribute(
    'src',
    `${gateway.origin}/static/logo.png`,
  );
  await page
    .getByRole('button', { name: 'light', exact: true })
    .first()
    .click();
  await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
  await page
    .getByRole('button', { name: '偏好设置', exact: true })
    .first()
    .click();
  await page.getByRole('button', { name: '清空缓存 & 退出登录' }).click();
  await expect(page).toHaveURL(/\/auth\/login/);
  await signIn(page, gateway.origin, password);
  await expect(picture).toBeVisible();
  await expect(picture).toHaveAttribute(
    'src',
    `${gateway.origin}/static/logo.png`,
  );
  expect([...outside]).toEqual([]);
});

test('an unconfigured installation serves the original packaged branding and revalidates it', async ({
  gateway,
  request,
}) => {
  for (const [path, source] of [
    ['/branding/logo', 'static/logo.png'],
    ['/branding/favicon.ico', 'favicon.ico'],
    ['/favicon.ico', 'favicon.ico'],
  ] as const) {
    const url = new URL(path, gateway.origin).href;
    const response = await request.get(url, {
      headers: { 'Accept-Encoding': 'identity' },
    });
    expect(response.status()).toBe(200);
    const expected = await readFile(
      resolve(import.meta.dirname, '../../public', source),
    );
    expect(await response.body()).toEqual(expected);
    const tag = response.headers().etag;
    if (!tag) throw new Error(`No entity tag for ${path}`);
    const cached = await request.get(url, {
      headers: { 'Accept-Encoding': 'identity', 'If-None-Match': tag },
    });
    expect(cached.status()).toBe(304);
  }
});
