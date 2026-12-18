// Post-build step: make link previews (WhatsApp, Facebook, Telegram, X...) fast.
//
// Prerendered pages point og:image at the API (ghopon.com/.../api/item/image/...),
// which takes 2-3 s per image and returns the full-size file. WhatsApp builds the
// preview on the sender's phone and gives up quickly, so the card often never shows.
//
// For every prerendered page whose share image lives off-site, this script
// downloads it once, writes a 600px JPEG to dist/.../browser/og/ (served by
// CloudFront with the rest of the site), and points og:image, og:image:secure_url
// and twitter:image at that copy, with og:image:width/height/type added.
// JSON-LD keeps the original full-size image for Google.
//
// Downloads are cached in .og-cache/ (image files are content-addressed by the API,
// so a cached copy never goes stale). A 404/410 image is replaced by /og-default.jpg;
// any other failure leaves that page's original URL.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const browserDir = join(projectRoot, 'dist', 'ananda-store', 'browser');
const cacheDir = join(projectRoot, '.og-cache');
const cacheIndexPath = join(cacheDir, 'index.json');
const siteUrl = (process.env.SITE_URL || 'https://rengaa.in').replace(/\/+$/, '');
const MAX_SIDE = 600;
const CONCURRENCY = 6;
const ATTEMPTS = 3;
const TIMEOUT_MS = 30_000;

if (!existsSync(browserDir)) {
  console.error(`[og-images] ${browserDir} not found. Run the build first.`);
  process.exit(1);
}
mkdirSync(cacheDir, { recursive: true });
mkdirSync(join(browserDir, 'og'), { recursive: true });

const cache = existsSync(cacheIndexPath) ? JSON.parse(readFileSync(cacheIndexPath, 'utf8')) : {};

function findHtmlFiles(dir) {
  const files = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name !== 'og' && name !== 'media') files.push(...findHtmlFiles(full));
    } else if (name === 'index.html') {
      files.push(full);
    }
  }
  return files;
}

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const ogImageRe = /<meta property="og:image" content="([^"]+)">/;

async function download(url) {
  let lastError;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) {
        const error = new Error(`HTTP ${res.status}`);
        error.gone = res.status === 404 || res.status === 410;
        if (error.gone) throw error;
        throw Object.assign(error, { retry: true });
      }
      return Buffer.from(await res.arrayBuffer());
    } catch (error) {
      lastError = error;
      if (error.gone) break;
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
  throw lastError;
}

async function thumbnailFor(url) {
  if (cache[url] && existsSync(join(cacheDir, cache[url].file))) return cache[url];
  const source = await download(url);
  const file = `${createHash('sha1').update(url).digest('hex').slice(0, 20)}.jpg`;
  const { data, info } = await sharp(source)
    .rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  writeFileSync(join(cacheDir, file), data);
  cache[url] = { file, width: info.width, height: info.height };
  return cache[url];
}

function rewritePage(html, rawUrl, thumb) {
  const newUrl = new URL(`og/${thumb.file}`, `${siteUrl}/`).href;
  const escaped = rawUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  html = html
    .replace(new RegExp(`(<meta property="og:image" content=")${escaped}(">)`), `$1${newUrl}$2`)
    .replace(new RegExp(`(<meta property="og:image:secure_url" content=")${escaped}(">)`), `$1${newUrl}$2`)
    .replace(new RegExp(`(<meta name="twitter:image" content=")${escaped}(">)`), `$1${newUrl}$2`)
    .replace(/<meta property="og:image:(?:width|height|type)" content="[^"]*">/g, '');
  return html.replace(
    `<meta property="og:image" content="${newUrl}">`,
    `<meta property="og:image" content="${newUrl}">` +
      `<meta property="og:image:type" content="image/jpeg">` +
      `<meta property="og:image:width" content="${thumb.width}">` +
      `<meta property="og:image:height" content="${thumb.height}">`
  );
}

const pages = findHtmlFiles(browserDir)
  .map((path) => ({ path, html: readFileSync(path, 'utf8') }))
  .map((page) => ({ ...page, rawUrl: page.html.match(ogImageRe)?.[1] }))
  .filter((page) => page.rawUrl && !decode(page.rawUrl).startsWith(`${siteUrl}/`));

let done = 0;
let failed = 0;
let fallback = 0;
const DEFAULT_IMAGE = { file: '../og-default.jpg', width: 600, height: 600 };
const queue = [...pages];
async function worker() {
  for (let page = queue.shift(); page; page = queue.shift()) {
    try {
      const thumb = await thumbnailFor(decode(page.rawUrl));
      const target = join(browserDir, 'og', thumb.file);
      if (!existsSync(target)) writeFileSync(target, readFileSync(join(cacheDir, thumb.file)));
      writeFileSync(page.path, rewritePage(page.html, page.rawUrl, thumb));
      done++;
    } catch (error) {
      const where = page.path.slice(browserDir.length);
      if (error.gone) {
        // The image no longer exists, so the preview would have no picture: use the shop logo.
        writeFileSync(page.path, rewritePage(page.html, page.rawUrl, DEFAULT_IMAGE));
        fallback++;
        console.warn(`[og-images] ${where}: image ${error.message}, using /og-default.jpg`);
      } else {
        failed++;
        console.warn(`[og-images] ${where}: kept original image URL (${error.message})`);
      }
    }
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
writeFileSync(cacheIndexPath, JSON.stringify(cache, null, 2));
console.log(
  `[og-images] ${done} pages use fast share images, ${fallback} use the logo (image missing), ${failed} kept the original URL.`
);
