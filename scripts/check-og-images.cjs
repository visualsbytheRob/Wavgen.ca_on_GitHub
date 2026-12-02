#!/usr/bin/env node
// Open Graph image guard: every page in the sitemap must carry an og:image (and a matching
// twitter:image) that actually resolves to an image. Lists each failing page and exits 1.
//
//   node scripts/check-og-images.cjs          check the local build in _site/ (run after `npm run build`)
//   node scripts/check-og-images.cjs --live   check the deployed site, starting from https://wavgen.ca/sitemap.xml
//
// Standalone worlds/*.html pages that declare an og:image are checked too, because their images
// are shown when those pages are shared directly.
const fs = require('node:fs');
const path = require('node:path');

const live = process.argv.includes('--live');
const siteRoot = path.resolve(__dirname, '../_site');
const liveOrigin = 'https://wavgen.ca';

const metaContent = (html, attr, name) => {
  const tag = html.match(new RegExp(`<meta[^>]+${attr}=["']${name}["'][^>]*>`, 'i'));
  const content = tag && tag[0].match(/content=["']([^"']+)["']/i);
  return content ? content[1] : null;
};

async function getText(url) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

function localFileFor(loc) {
  const p = new URL(loc).pathname;
  const rel = p.endsWith('/') ? p + 'index.html' : p;
  return path.join(siteRoot, decodeURIComponent(rel));
}

const imageChecks = new Map();
function imageResolves(url) {
  if (!imageChecks.has(url)) {
    imageChecks.set(url, (async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch(url, { method: 'HEAD', redirect: 'follow' });
          const type = res.headers.get('content-type') || '';
          if (res.ok && type.startsWith('image/')) return null;
          if (res.status === 404) return `HTTP 404`;
          if (res.ok) return `not an image (${type || 'no content-type'})`;
          if (attempt === 2) return `HTTP ${res.status}`;
        } catch (e) {
          if (attempt === 2) return e.message;
        }
        await new Promise(r => setTimeout(r, 500 * (attempt + 1)));
      }
    })());
  }
  return imageChecks.get(url);
}

async function pool(items, size, fn) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (i < items.length) { const n = i++; out[n] = await fn(items[n]); }
  }));
  return out;
}

async function main() {
  const sitemap = live
    ? await getText(liveOrigin + '/sitemap.xml')
    : fs.readFileSync(path.join(siteRoot, 'sitemap.xml'), 'utf8');
  const pages = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim());
  if (!pages.length) throw Error('Sitemap lists no pages');

  const targets = pages.map(loc => ({ label: new URL(loc).pathname, loc, fromSitemap: true }));
  if (!live) {
    const worldsDir = path.join(siteRoot, 'worlds');
    for (const f of fs.existsSync(worldsDir) ? fs.readdirSync(worldsDir) : []) {
      if (f.endsWith('.html')) targets.push({ label: '/worlds/' + f, file: path.join(worldsDir, f) });
    }
  }

  const results = await pool(targets, 8, async t => {
    let html;
    try {
      html = t.file ? fs.readFileSync(t.file, 'utf8')
        : live ? await getText(liveOrigin + new URL(t.loc).pathname)
        : fs.readFileSync(localFileFor(t.loc), 'utf8');
    } catch (e) {
      return t.fromSitemap ? `${t.label}: page not readable (${e.message})` : null;
    }
    const og = metaContent(html, 'property', 'og:image');
    const tw = metaContent(html, 'name', 'twitter:image');
    if (!og) return t.fromSitemap ? `${t.label}: no og:image` : null; // standalone pages without one are skipped
    if (!/^https:\/\//.test(og)) return `${t.label}: og:image is not an absolute https URL (${og})`;
    if (tw && tw !== og) return `${t.label}: twitter:image differs from og:image (${tw})`;
    if (!tw && t.fromSitemap) return `${t.label}: no twitter:image`;
    const problem = await imageResolves(og);
    return problem ? `${t.label}: og:image ${og} does not resolve (${problem})` : null;
  });

  const failures = results.filter(Boolean);
  const checked = targets.length;
  if (failures.length) {
    console.error(`FAIL: ${failures.length} of ${checked} pages have an og:image problem${live ? ' (live)' : ''}:`);
    for (const f of failures) console.error('  ' + f);
    process.exit(1);
  }
  console.log(`PASS: all ${pages.length} sitemap pages${live ? '' : ` and ${checked - pages.length} standalone worlds pages`} have an og:image and twitter:image that resolve (${imageChecks.size} distinct images${live ? ', live' : ''}).`);
}

main().catch(e => { console.error('FAIL: ' + e.message); process.exit(1); });
