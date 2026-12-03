// Layout for /atlas/: the 113 series images as a map. Home sits at the centre; each section is a
// cluster on a ring around it, with its hub image at the cluster centre and its pages in a
// sunflower (phyllotaxis) spiral, so clusters stay round and evenly packed at any size.
const series = require('./seriesImages.json');

const CARD_W = 240, CARD_H = 126, GAP = 1.18;
const order = ['music', 'video', 'art', 'data'];
const accent = { home: '#a78bfa', music: '#f472b6', video: '#2dd4bf', data: '#22d3ee', art: '#fbbf24' };
const names = { home: 'Home', music: 'Music', video: 'Video', data: 'Data & Tech', art: 'Art' };
const golden = Math.PI * (3 - Math.sqrt(5));
const spacing = CARD_W * 0.62 * GAP;

const clusters = [];
const cards = [];
const homeItem = series.sections.home[0];
cards.push({ ...homeItem, x: 0, y: 0, w: CARD_W * 2.2, h: CARD_H * 2.2, section: 'home', hub: true });

// Four quadrants around home, far enough apart that the largest spiral (35 cards) never meets its neighbours.
const centres = { music: [1750, -1200], video: [1750, 1200], art: [-1750, 1200], data: [-1750, -1200] };
order.forEach(key => {
  const [cx, cy] = centres[key];
  const items = series.sections[key];
  let radius = 0;
  items.forEach((item, i) => {
    const hub = i === 0;
    let x = cx, y = cy;
    if (!hub) {
      const n = i + 1.6; // leave room for the larger hub card
      const r = spacing * Math.sqrt(n);
      x = cx + Math.cos(n * golden) * r * 1.25;
      y = cy + Math.sin(n * golden) * r * 0.78;
      radius = Math.max(radius, Math.hypot((x - cx) / 1.25, (y - cy) / 0.78));
    }
    cards.push({ ...item, x: Math.round(x), y: Math.round(y), w: hub ? CARD_W * 1.6 : CARD_W, h: hub ? CARD_H * 1.6 : CARD_H, section: key, hub });
  });
  clusters.push({ key, name: names[key], accent: accent[key], count: items.length, x: cx, y: cy, labelY: Math.round(cy - radius * 0.78 - CARD_H * 1.4) });
});

const xs = cards.flatMap(c => [c.x - c.w / 2, c.x + c.w / 2]);
const ys = cards.flatMap(c => [c.y - c.h / 2, c.y + c.h / 2]).concat(clusters.map(c => c.labelY - 60));
const pad = 160;
const bounds = { minX: Math.min(...xs) - pad, minY: Math.min(...ys) - pad, maxX: Math.max(...xs) + pad, maxY: Math.max(...ys) + pad };
bounds.width = bounds.maxX - bounds.minX;
bounds.height = bounds.maxY - bounds.minY;

module.exports = {
  bounds,
  clusters,
  accent,
  // Offset everything so the plane's top-left is (0,0).
  cards: cards.map(c => ({ ...c, left: Math.round(c.x - c.w / 2 - bounds.minX), top: Math.round(c.y - c.h / 2 - bounds.minY) })),
  labels: clusters.map(c => ({ ...c, left: Math.round(c.x - bounds.minX), top: Math.round(c.labelY - bounds.minY) })),
  home: { left: Math.round(-bounds.minX), top: Math.round(-bounds.minY - CARD_H * 1.6) },
};
