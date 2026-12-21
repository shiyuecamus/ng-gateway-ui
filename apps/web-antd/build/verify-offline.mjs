// Run after Vite and Workbox finish. Parsing actual fetch sites avoids treating
// SVG namespaces, JSON schema identifiers and license comments as requests.
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { parse as parseCss, walk } from 'css-tree';
import { parse } from 'parse5';
import { parseAst } from 'vite';

const origin = 'https://gateway.invalid';
const publicProviders =
  /^(?:https?:)?\/\/(?:api\.(?:iconify\.design|simplesvg\.com|unisvg\.com)|hm\.baidu\.com|avatar\.vercel\.sh|unpkg\.com|qmplusimg\.henrongyi\.top|(?:doc|ele|naive|tdesign)\.vben\.pro|github\.com\/vbenjs\/vue-vben-admin|g\.alicdn\.com|login\.dingtalk\.com)(?:[/?#]|$)/i;
const addressAttributes = new Set([
  'action',
  'formaction',
  'href',
  'poster',
  'src',
  'xlink:href',
]);
const fetchCalls = new Set([
  'EventSource',
  'fetch',
  'importScripts',
  'loadScript',
  'open',
  'sendBeacon',
  'SharedWorker',
  'WebSocket',
  'Worker',
]);

function check(value, file, kind) {
  if (typeof value !== 'string' || !value || value.startsWith('#')) return;
  if (/^data:(?:image\/|font\/|application\/x-font-)/i.test(value)) return;
  const url = new URL(value, origin);
  if (
    url.origin !== origin ||
    value.startsWith('//') ||
    url.username ||
    url.password
  ) {
    throw new Error(`${file}: unexpected ${kind} target ${url.origin}`);
  }
}

function styles(code, file, context = 'stylesheet') {
  walk(parseCss(code, { context }), {
    enter(node) {
      if (
        node.type === 'Url' ||
        (node.type === 'String' && this.atrule?.name === 'import')
      ) {
        check(node.value, file, 'CSS');
      }
    },
  });
}

function markup(code, file) {
  const stack = [parse(code)];
  while (stack.length > 0) {
    const element = stack.pop();
    if (element.childNodes) stack.push(...element.childNodes);
    if (element.content) stack.push(element.content);
    const attrs = Object.fromEntries(
      (element.attrs ?? []).map(({ name, value }) => [name, value]),
    );
    if (element.tagName === 'script' && !attrs.src)
      throw new Error(`${file}: inline script`);
    if (element.tagName === 'style') {
      for (const node of element.childNodes) styles(node.value, file);
    }
    if (attrs['http-equiv']?.toLowerCase() === 'refresh')
      throw new Error(`${file}: meta refresh`);
    for (const [name, value] of Object.entries(attrs)) {
      if (
        addressAttributes.has(name) ||
        (name === 'data' && element.tagName === 'object')
      )
        check(value, file, name);
      if (name === 'style') styles(value, file, 'declarationList');
      if (name === 'srcset' || name === 'imagesrcset') {
        for (const item of value.split(','))
          check(item.trim().split(/\s/)[0], file, name);
      }
    }
  }
}

function literal(node) {
  if (node?.type === 'Literal') return node.value;
  if (node?.type === 'TemplateLiteral') return node.quasis[0]?.value.cooked;
  if (node?.type === 'BinaryExpression' && node.operator === '+') {
    const a = literal(node.left);
    const b = literal(node.right);
    if (typeof a === 'string' && typeof b === 'string') return a + b;
  }
}

function script(code, file) {
  const stack = [parseAst(code)];
  while (stack.length > 0) {
    const node = stack.pop();
    if (
      node.type === 'Literal' &&
      typeof node.value === 'string' &&
      publicProviders.test(node.value)
    ) {
      throw new Error(
        `${file}: public resource provider ${node.value.split('/')[2]}`,
      );
    }
    switch (node.type) {
      case 'AssignmentExpression':
      case 'Property': {
        const key =
          node.left?.property?.name ?? node.key?.name ?? node.key?.value;
        if (addressAttributes.has(key) || key === 'VITE_GLOB_API_URL') {
          check(literal(node.right ?? node.value), file, key);
        }

        break;
      }
      case 'CallExpression':
      case 'NewExpression': {
        const callee = node.callee.property?.name ?? node.callee.name;
        if (fetchCalls.has(callee)) {
          check(literal(node.arguments[0]), file, callee);
          if (
            callee === 'open' &&
            /^(?:GET|POST|HEAD|PUT|PATCH|DELETE)$/i.test(
              literal(node.arguments[0]),
            )
          ) {
            check(literal(node.arguments[1]), file, 'XHR');
          }
        }

        break;
      }
      case 'ImportDeclaration':
      case 'ImportExpression': {
        check(literal(node.source), file, 'module');

        break;
      }
      // No default
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) {
        for (const part of child) if (part?.type) stack.push(part);
      } else if (child?.type) stack.push(child);
    }
  }
}

export function checkResource(file, code) {
  switch (extname(file)) {
    case '.css': {
      return styles(code, file);
    }
    case '.html':
    case '.svg': {
      return markup(code, file);
    }
    case '.js':
    case '.mjs': {
      return script(code, file);
    }
    case '.webmanifest': {
      const manifest = JSON.parse(code);
      check(manifest.start_url, file, 'start_url');
      for (const item of [
        ...(manifest.icons ?? []),
        ...(manifest.screenshots ?? []),
      ]) {
        check(item.src, file, 'manifest');
      }
      for (const shortcut of manifest.shortcuts ?? []) {
        check(shortcut.url, file, 'shortcut');
        for (const icon of shortcut.icons ?? [])
          check(icon.src, file, 'shortcut icon');
      }
    }
  }
}

export async function verifyOffline(directory) {
  const files = await readdir(directory, { recursive: true });
  for (const name of [
    'index.html',
    '_app.config.js',
    'static/logo.png',
    'favicon.ico',
    'icon-licenses.txt',
  ]) {
    if (!files.includes(name))
      throw new Error(`Missing local resource: ${name}`);
  }
  const photos = files.filter((file) =>
    /(?:^|[/\\])pro-avatar-[\w-]+\.webp$/.test(file),
  );
  const libraries = files.filter((file) =>
    /(?:^|[/\\])gateway-icon-library-[\w-]+\.json$/.test(file),
  );
  if (libraries.length !== 1)
    throw new Error('Expected one local gateway icon library');
  const [library] = libraries;
  const catalog = JSON.parse(await readFile(join(directory, library), 'utf8'));
  if (!catalog.choices?.length || Object.keys(catalog.icons).length === 0)
    throw new Error('Empty local icon library');
  markup(
    `<svg>${Object.values(catalog.icons)
      .map((icon) => icon.body)
      .join('')}</svg>`,
    library,
  );
  if (photos.length !== 1)
    throw new Error('Expected one bundled pro-avatar.webp');
  // Reviewed against the original @vbenjs/static-source@0.1.7 npm package.
  const digest = createHash('sha256')
    .update(await readFile(join(directory, photos[0])))
    .digest('hex');
  if (
    digest !==
    'bc9f6448b9357bf2b673965a61e9d3f49a8f887e14e79f50e6316783480eb11d'
  ) {
    throw new Error(`${photos[0]} is not the approved pro-avatar.webp`);
  }
  for (const file of files) {
    if (/\.(?:m?js|css|html|svg|webmanifest)$/.test(file)) {
      checkResource(file, await readFile(join(directory, file), 'utf8'));
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await verifyOffline(fileURLToPath(new URL('../dist/', import.meta.url)));
  process.stdout.write('Offline console resource verification passed\n');
}
