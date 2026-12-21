import type { IconifyIconStructure } from '@vben/icons';
import type { RouteRecordStringComponent } from '@vben/types';

import { addIcon, listIcons } from '@vben/icons';

import core, { libraryUrl } from 'virtual:gateway-icons';

import { isLucideGeometry } from './geometry';

for (const [name, icon] of Object.entries(core)) addIcon(name, icon);

// Explicitly offer industrial artwork, never logos or sample avatars.
const industrial = [
  'svg:channel',
  'svg:device',
  'svg:points',
  'svg:app',
  'svg:cpu',
  'svg:disk',
  'svg:network',
  'svg:collector',
  'svg:collect',
  'svg:report',
  'svg:reconnect',
  'svg:latency',
  'svg:clock',
];

let library: Promise<readonly string[]> | undefined;

// A failed dynamic import can remain rejected for the life of the document.
// Fetch the immutable data instead, so retry preserves an open editor's draft.
async function readLibrary() {
  const response = await fetch(libraryUrl, {
    mode: 'same-origin',
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Icon catalog HTTP ${response.status}`);
  const {
    icons,
    choices,
  }: {
    choices: string[];
    icons: Record<string, IconifyIconStructure>;
  } = await response.json();
  const entries = Object.entries(icons);
  // Do not publish a partial set if an update or a broken response lost data.
  if (
    !Array.isArray(choices) ||
    choices.length === 0 ||
    new Set(choices).size !== choices.length ||
    entries.length === 0 ||
    entries.some(
      ([id, data]) =>
        !/^lucide:[a-z0-9-]+$/.test(id) ||
        Object.hasOwn(core, id) ||
        !isLucideGeometry(data?.body),
    ) ||
    choices.some(
      (key) =>
        typeof key !== 'string' ||
        (!Object.hasOwn(core, key) && !Object.hasOwn(icons, key)),
    )
  ) {
    throw new Error('Invalid local icon library');
  }
  for (const [name, icon] of entries) addIcon(name, icon);
  const local = new Set(listIcons('', 'svg'));
  return [...industrial.filter((key) => local.has(key)), ...choices];
}

/** Share the exact same data between display and selection, including concurrent opens. */
export function loadMenuIcons(): Promise<readonly string[]> {
  library ??= readLibrary().catch((error: unknown) => {
    library = undefined;
    throw error;
  });
  return library;
}

/** Resolve additional names for readers who never mount the menu editor. */
export async function prepareMenuIcons(menus: RouteRecordStringComponent[]) {
  const pending = [...menus];
  while (pending.length > 0) {
    const item = pending.pop();
    if (!item) break;
    const name = item.meta?.icon;
    if (
      typeof name === 'string' &&
      /^lucide:[a-z0-9-]+$/.test(name) &&
      !Object.hasOwn(core, name)
    ) {
      try {
        await loadMenuIcons();
      } catch (error) {
        // A temporary error must not prevent login or hide an authorized menu.
        console.warn('Unable to load the local menu icon library', error);
      }
      break;
    }
    if (item.children) pending.push(...item.children);
  }
  return menus;
}
