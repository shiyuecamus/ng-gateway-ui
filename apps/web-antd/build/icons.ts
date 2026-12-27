import type { IconifyIcon } from '@iconify/utils';
import type { Plugin } from 'vite';

import { createRequire } from 'node:module';

import { getIconData } from '@iconify/utils/lib/icon-set/get-icon';
import { defaultClientConditions } from 'vite';

import { isLucideGeometry } from '../src/shared/icons/geometry';

export const gatewayConditions = ['ng-gateway', ...defaultClientConditions];

const require = createRequire(import.meta.url);

// Keep this input independent of Rust sources. The Docker UI stage only has
// this workspace. The gateway verifies the installed menu against the result.
const installed = [
  'ic:baseline-home',
  'ic:outline-person',
  'mdi:application',
  'mdi:chart-bell-curve',
  'mdi:chart-line',
  'mdi:chip',
  'mdi:cloud-upload',
  'mdi:cogs',
  'mdi:ethernet',
  'mdi:gauge',
  'mdi:gesture-tap-button',
  'mdi:lan-connect',
  'mdi:monitor',
  'mdi:palette',
  'mdi:power-plug',
  'mdi:puzzle',
  'mdi:radio-tower',
  'mdi:wrench',
];

const controls = [
  'ant-design:upload-outlined',
  'ep:expand',
  'ep:fold',
  'fluent-mdl2:world-clock',
  'ic:baseline-view-in-ar',
  'lucide:activity',
  'lucide:area-chart',
  'lucide:arrow-left',
  'lucide:arrow-right',
  'lucide:circle-check',
  'lucide:cpu',
  'lucide:database',
  'lucide:download',
  'lucide:edit',
  'lucide:file-text',
  'lucide:file-up',
  'lucide:files',
  'lucide:key',
  'lucide:key-round',
  'lucide:layers',
  'lucide:layout-dashboard',
  'lucide:map-pin',
  'lucide:network',
  'lucide:package-minus',
  'lucide:plus',
  'lucide:refresh-cw',
  'lucide:send',
  'lucide:shield-check',
  'lucide:trash-2',
  'lucide:user',
  'lucide:users',
  'lucide:zap',
  'mdi:arrow-down',
  'mdi:bell-outline',
  'mdi:bridge',
  'mdi:chevron-down',
  'mdi:cog-outline',
  'mdi:devices',
  'mdi:eye-outline',
  'mdi:home-outline',
  'mdi:information-outline',
  'mdi:keyboard-esc',
  'mdi:list-box-outline',
  'mdi:math-log',
  'mdi:network',
  'mdi:reload',
  'mdi:wifi',
  'mdi:wifi-strength-1',
  'mdi:wifi-strength-2',
  'mdi:wifi-strength-3',
  'mdi:wifi-strength-4',
  'mdi:wifi-strength-outline',
];

type Collection = Parameters<typeof getIconData>[0];

function readCollection(prefix: string): Collection {
  const set: Collection = require(`@iconify/json/json/${prefix}.json`);
  if (set.prefix !== prefix)
    throw new Error(`Unexpected icon collection: ${prefix}`);
  return set;
}

function resolveIcon(set: Collection, name: string): IconifyIcon {
  // Resolving the tree also preserves rotations, inherited sizes and aliases.
  const data = getIconData(set, name);
  if (
    !data?.body ||
    (set.prefix === 'lucide' && !isLucideGeometry(data.body)) ||
    /<(?:script|foreignObject|image)\b|\son\w+=|(?:href|src)\s*=\s*["'](?!#)|url\(\s*(?!#)/i.test(
      data.body,
    )
  ) {
    throw new Error(`Missing or non-local icon: ${set.prefix}:${name}`);
  }
  const { body, width, height, left, top, rotate, hFlip, vFlip } = data;
  return { body, width, height, left, top, rotate, hFlip, vFlip };
}

/** Build the two payloads once. Only explicitly used controls enter the initial chunk. */
export function iconCatalog() {
  const lucide = readCollection('lucide');
  const sets = new Map([['lucide', lucide]]);
  const core: Record<string, IconifyIcon> = {};
  const library: Record<string, IconifyIcon> = {};
  for (const id of [...installed, ...controls]) {
    const [prefix, name] = id.split(':');
    if (!prefix || !name || core[id])
      throw new Error(`Invalid or duplicate icon: ${id}`);
    const set = sets.get(prefix) ?? readCollection(prefix);
    sets.set(prefix, set);
    core[id] = resolveIcon(set, name);
  }
  const choices = [...installed];
  for (const [name, data] of Object.entries(lucide.icons)) {
    const id = `lucide:${name}`;
    if (!data.hidden) choices.push(id);
    if (!core[id]) library[id] = resolveIcon(lucide, name);
  }
  // Historical identifiers can be rendered but never create extra choices.
  for (const name of Object.keys(lucide.aliases ?? {})) {
    const id = `lucide:${name}`;
    if (!core[id]) library[id] = resolveIcon(lucide, name);
  }
  return { core, library, choices };
}

const knownSets = new Set(
  Object.keys(require('@iconify/json/collections.json')),
);

const required = new Set([...controls, ...installed]);

/** Newly added static controls must work even when the menu library is absent. */
export function checkControlIcons(file: string, tree: unknown) {
  const pending = [tree];
  while (pending.length > 0) {
    const node = pending.pop();
    if (!node || typeof node !== 'object') continue;
    if (
      'type' in node &&
      node.type === 'Literal' &&
      'value' in node &&
      typeof node.value === 'string'
    ) {
      const prefix = /^([a-z0-9-]+):[a-z0-9-]+$/.exec(node.value)?.[1];
      if (prefix && knownSets.has(prefix) && !required.has(node.value)) {
        throw new Error(`${file}: missing offline control ${node.value}`);
      }
    }
    for (const child of Object.values(node)) {
      if (child && typeof child === 'object') pending.push(child);
    }
  }
}

export function gatewayIcons(): Plugin {
  let catalog: ReturnType<typeof iconCatalog> | undefined;
  let production = false;
  const filename = 'gateway-icon-library.json';
  const developmentUrl = `/json/${filename}`;

  function libraryData() {
    const { library, choices } = (catalog ??= iconCatalog());
    return JSON.stringify({ icons: library, choices });
  }

  return {
    name: 'gateway-offline-icons',
    configResolved(config) {
      production = config.command === 'build';
    },
    configureServer(server) {
      server.middlewares.use(developmentUrl, (_req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-cache');
        res.end(libraryData());
      });
    },
    generateBundle(_, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue;
        for (const [id, module] of Object.entries(output.modules)) {
          if (!module.renderedLength) continue;
          if (id.includes('/@iconify/vue/dist/iconify.')) {
            this.error(
              'Online Iconify renderer in the gateway production graph',
            );
          }
          if (
            !id.includes('/node_modules/') &&
            /\/(?:apps\/web-antd|packages)\/.+\.(?:vue|[jt]sx?)(?:\?|$)/.test(
              id,
            )
          ) {
            const tree = this.getModuleInfo(id)?.ast;
            if (!tree) this.error(`Missing module syntax tree: ${id}`);
            checkControlIcons(id, tree);
          }
        }
      }
    },
    resolveId(id) {
      if (id === 'virtual:gateway-icons') return `\0${id}`;
    },
    load(id) {
      if (id !== '\0virtual:gateway-icons') return;
      catalog ??= iconCatalog();
      let url = JSON.stringify(developmentUrl);
      if (production) {
        const asset = this.emitFile({
          type: 'asset',
          name: filename,
          source: libraryData(),
        });
        url = `import.meta.ROLLUP_FILE_URL_${asset}`;
      }
      return `export const libraryUrl = ${url};
              export default ${JSON.stringify(catalog.core)}`;
    },
  };
}
