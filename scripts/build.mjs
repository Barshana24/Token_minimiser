#!/usr/bin/env node
/**
 * PromptShrink build + package script.
 *
 *   node scripts/build.mjs
 *
 * Steps:
 *   1. Parse and sanity-check manifest.json.
 *   2. Verify every file the manifest references actually exists.
 *   3. Verify every <script>/<link> in each HTML page resolves.
 *   4. Copy the shippable file set into dist/unpacked/.
 *   5. Write dist/promptshrink-<version>.zip, ready to upload.
 *
 * The ZIP is written with a minimal in-repo writer (store + deflate via zlib)
 * so packaging needs no npm install and behaves identically on every OS.
 *
 * Requires Node 20.15 or newer (or 22.2+): zlib.crc32 landed there.
 */

import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync, statSync, copyFileSync } from 'node:fs';
import { join, dirname, relative, resolve, posix, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, crc32 } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const UNPACKED = join(DIST, 'unpacked');

/* Files and folders that ship. Anything not listed here stays out of the zip —
   an allowlist rather than a denylist, so a stray note or key file can never
   be published by accident. */
const SHIP = [
  'manifest.json',
  'lib/rules.js',
  'lib/tokenizer.js',
  'lib/compressor.js',
  'lib/storage.js',
  'lib/ai-rewrite.js',
  'background/service-worker.js',
  'content/content-script.js',
  'popup/popup.html',
  'popup/popup.css',
  'popup/popup.js',
  'options/options.html',
  'options/options.css',
  'options/options.js',
  'icons/icon16.png',
  'icons/icon32.png',
  'icons/icon48.png',
  'icons/icon128.png'
];

/* Store assets that must NOT be inside the zip but are needed for the listing. */
const STORE_ASSETS = [
  'icons/promo-small-440x280.png',
  'icons/promo-marquee-1400x560.png'
];

const problems = [];
const notes = [];

function fail(message) { problems.push(message); }
function note(message) { notes.push(message); }

/* ------------------------------------------------------------ 1. manifest  */

const manifestPath = join(ROOT, 'manifest.json');
if (!existsSync(manifestPath)) {
  console.error('FATAL: manifest.json not found at project root.');
  process.exit(1);
}

let manifest;
try {
  manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
} catch (err) {
  console.error('FATAL: manifest.json is not valid JSON —', err.message);
  process.exit(1);
}

if (manifest.manifest_version !== 3) fail('manifest_version must be 3 for new Web Store submissions.');
if (!/^\d+(\.\d+){0,3}$/.test(String(manifest.version))) fail(`version "${manifest.version}" is not a valid Chrome version string.`);
if (!manifest.name || manifest.name.length > 75) fail('name must be present and 75 characters or fewer.');
if (!manifest.description) fail('description is required.');
if (manifest.description && manifest.description.length > 132) {
  fail(`description is ${manifest.description.length} characters; the Web Store hard limit is 132.`);
}
if (manifest.short_name && manifest.short_name.length > 12) fail('short_name must be 12 characters or fewer.');

// Chrome refuses to load the extension if default_locale and the _locales tree
// disagree in either direction, and the store rejects the upload before review.
// Both conditions are checked, plus the SHIP consequence, because a check that
// passes while the packaged zip still fails is worse than no check.
const hasLocalesDir = existsSync(join(ROOT, '_locales'));
if (manifest.default_locale !== undefined) {
  if (!manifest.default_locale) {
    fail('manifest declares an empty default_locale. Remove the key entirely or give it a locale code.');
  } else if (!existsSync(join(ROOT, '_locales', manifest.default_locale, 'messages.json'))) {
    fail(`manifest declares default_locale "${manifest.default_locale}" but _locales/${manifest.default_locale}/messages.json does not exist. Remove default_locale or add the messages file.`);
  } else if (!SHIP.some((p) => p.startsWith('_locales/'))) {
    fail('manifest declares default_locale and _locales exists, but no _locales files are in the SHIP allowlist, so the packaged zip would omit them and fail to load.');
  }
} else if (hasLocalesDir) {
  fail('a _locales directory exists but manifest.json has no default_locale. Chrome requires both or neither.');
}

/* --------------------------------------------- 2. manifest file references */

function requireFile(relPath, label) {
  if (!relPath) return;
  const clean = relPath.replace(/^\.\//, '');
  if (!existsSync(join(ROOT, clean))) fail(`${label} references missing file: ${clean}`);
  else if (!SHIP.includes(clean.split(sep).join('/'))) {
    fail(`${label} references ${clean}, which is not in the SHIP allowlist in scripts/build.mjs.`);
  }
}

for (const [size, path] of Object.entries(manifest.icons || {})) requireFile(path, `icons.${size}`);
for (const [size, path] of Object.entries((manifest.action && manifest.action.default_icon) || {})) {
  requireFile(path, `action.default_icon.${size}`);
}
requireFile(manifest.action && manifest.action.default_popup, 'action.default_popup');
requireFile(manifest.options_page, 'options_page');
requireFile(manifest.background && manifest.background.service_worker, 'background.service_worker');

for (const [i, entry] of (manifest.content_scripts || []).entries()) {
  for (const js of entry.js || []) requireFile(js, `content_scripts[${i}].js`);
  for (const css of entry.css || []) requireFile(css, `content_scripts[${i}].css`);
  if (!entry.matches || !entry.matches.length) fail(`content_scripts[${i}] has no matches.`);
}

/* ------------------------------------------- 3. HTML asset references      */

const HTML_REF = /(?:src|href)\s*=\s*["']([^"']+)["']/gi;

for (const shipPath of SHIP.filter((p) => p.endsWith('.html'))) {
  const abs = join(ROOT, shipPath);
  if (!existsSync(abs)) { fail(`SHIP lists ${shipPath} but the file is missing.`); continue; }
  const html = readFileSync(abs, 'utf8');
  for (const match of html.matchAll(HTML_REF)) {
    const ref = match[1];
    if (/^(https?:|data:|mailto:|#|chrome-extension:)/i.test(ref)) {
      if (/^https?:/i.test(ref)) {
        fail(`${shipPath} loads a remote resource (${ref}). Manifest V3 forbids remotely hosted code and the store will reject it.`);
      }
      continue;
    }
    const target = resolve(dirname(abs), ref.split('?')[0]);
    if (!existsSync(target)) fail(`${shipPath} references missing asset: ${ref}`);
    else {
      const rel = relative(ROOT, target).split(sep).join('/');
      if (!SHIP.includes(rel)) fail(`${shipPath} references ${rel}, which is not in the SHIP allowlist.`);
    }
  }
  if (/\son[a-z]+\s*=\s*["']/i.test(html)) {
    fail(`${shipPath} contains an inline event handler attribute. The MV3 content security policy blocks these.`);
  }
  if (/<script(?![^>]*\bsrc\b)[^>]*>[\s\S]*?\S[\s\S]*?<\/script>/i.test(html)) {
    fail(`${shipPath} contains an inline <script> block. MV3 requires all script to be in separate files.`);
  }
}

/* --------------------------------------------- 4. store asset presence     */

for (const asset of STORE_ASSETS) {
  if (!existsSync(join(ROOT, asset))) {
    note(`Store asset missing: ${asset}. Run "python scripts/make-icons.py" before submitting.`);
  }
}

/* --------------------------------------------- report before packaging     */

if (problems.length) {
  console.error('\nBuild failed. Fix these first:\n');
  for (const p of problems) console.error('  ✗ ' + p);
  console.error('');
  process.exit(1);
}

/* ------------------------------------------------------ 5. stage the files */

rmSync(DIST, { recursive: true, force: true });
mkdirSync(UNPACKED, { recursive: true });

for (const rel of SHIP) {
  const from = join(ROOT, rel);
  const to = join(UNPACKED, rel);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}

/* ------------------------------------------------------------ 6. write zip */

function collect(dir, base = dir) {
  const out = [];
  for (const name of readdirSync(dir).sort()) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...collect(abs, base));
    else out.push({ abs, name: relative(base, abs).split(sep).join(posix.sep) });
  }
  return out;
}

function dosDateTime(date) {
  const time = ((date.getHours() & 0x1f) << 11) | ((date.getMinutes() & 0x3f) << 5) | ((date.getSeconds() / 2) & 0x1f);
  const day = (((date.getFullYear() - 1980) & 0x7f) << 9) | (((date.getMonth() + 1) & 0x0f) << 5) | (date.getDate() & 0x1f);
  return { time, day };
}

function buildZip(entries) {
  // Fixed timestamp keeps the archive byte-reproducible across builds.
  const { time, day } = dosDateTime(new Date(2024, 0, 1, 0, 0, 0));
  const locals = [];
  const central = [];
  let offset = 0;

  for (const entry of entries) {
    const raw = readFileSync(entry.abs);
    const deflated = deflateRawSync(raw, { level: 9 });
    const useDeflate = deflated.length < raw.length;
    const payload = useDeflate ? deflated : raw;
    const method = useDeflate ? 8 : 0;
    const checksum = crc32(raw) >>> 0;
    const nameBuf = Buffer.from(entry.name, 'utf8');

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);            // version needed
    local.writeUInt16LE(0x0800, 6);        // UTF-8 filename flag
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(day, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);            // extra field length
    nameBuf.copy(local, 30);

    locals.push(local, payload);

    const dir = Buffer.alloc(46 + nameBuf.length);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(20, 4);              // version made by
    dir.writeUInt16LE(20, 6);              // version needed
    dir.writeUInt16LE(0x0800, 8);
    dir.writeUInt16LE(method, 10);
    dir.writeUInt16LE(time, 12);
    dir.writeUInt16LE(day, 14);
    dir.writeUInt32LE(checksum, 16);
    dir.writeUInt32LE(payload.length, 20);
    dir.writeUInt32LE(raw.length, 24);
    dir.writeUInt16LE(nameBuf.length, 28);
    dir.writeUInt16LE(0, 30);              // extra
    dir.writeUInt16LE(0, 32);              // comment
    dir.writeUInt16LE(0, 34);              // disk number
    dir.writeUInt16LE(0, 36);              // internal attrs
    dir.writeUInt32LE(0, 38);              // external attrs
    dir.writeUInt32LE(offset, 42);
    nameBuf.copy(dir, 46);
    central.push(dir);

    offset += local.length + payload.length;
  }

  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...locals, centralBuf, end]);
}

const entries = collect(UNPACKED);
const zipName = `promptshrink-${manifest.version}.zip`;
const zipPath = join(DIST, zipName);
writeFileSync(zipPath, buildZip(entries));

/* ---------------------------------------------------------------- 7. report */

const zipKb = (statSync(zipPath).size / 1024).toFixed(1);
const unpackedKb = (entries.reduce((sum, e) => sum + statSync(e.abs).size, 0) / 1024).toFixed(1);

console.log(`\n  ${manifest.name}`);
console.log(`  version ${manifest.version}\n`);
console.log(`  ✓ manifest valid`);
console.log(`  ✓ ${entries.length} files staged (${unpackedKb} KB) → ${relative(ROOT, UNPACKED)}`);
console.log(`  ✓ package written (${zipKb} KB)              → ${relative(ROOT, zipPath)}`);

for (const n of notes) console.log(`  ! ${n}`);

console.log(`
  Next:
    Load locally   chrome://extensions → Developer mode → Load unpacked → ${relative(ROOT, UNPACKED)}
    Submit         upload ${zipName} at https://chrome.google.com/webstore/devconsole
    Listing copy   docs/STORE_LISTING.md
`);
