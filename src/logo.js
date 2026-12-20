// Finds a company's logo from its website, for the personalised estimate page.
// Used by the Worker when an estimate is created, and by scripts/set-logo.mjs for existing estimates.
// Returns { bytes: Uint8Array, type, from } or null. Never throws.
//
// Order: the research file's logo_url if given; then the site's app icon (apple-touch-icon, square and
// usually on a solid background, so it shows well on white); then a large declared icon; then an <img>
// in the page whose name says "logo"; then /favicon.ico.

const MAX_HTML = 1_000_000;
const MAX_IMG = 400_000;
const TIMEOUT = 8000;

const UA = 'Mozilla/5.0 (compatible; AstrisLogoFetcher/1.0)';

function httpsUrl(u, base) {
  try {
    const x = new URL(u, base);
    if (x.protocol !== 'https:' || !x.hostname.includes('.')) return null;
    return x.href;
  } catch { return null; }
}

async function get(url, max) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const r = await fetch(url, { redirect: 'follow', signal: ctl.signal, headers: { 'User-Agent': UA, Accept: '*/*' } });
    if (!r.ok || !r.body) return null;
    if (!httpsUrl(r.url || url)) return null; // redirected off https
    const len = parseInt(r.headers.get('Content-Length') || '0', 10);
    if (len > max) return null;
    const reader = r.body.getReader();
    const parts = []; let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > max) { try { await reader.cancel(); } catch { /* already closed */ } return null; }
      parts.push(value);
    }
    const bytes = new Uint8Array(n); let o = 0;
    for (const p of parts) { bytes.set(p, o); o += p.length; }
    return { bytes, type: (r.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase(), url: r.url || url };
  } catch { return null; } finally { clearTimeout(t); }
}

// Sniff the real format from the bytes; the server's Content-Type is often wrong for icons.
function sniff(b) {
  const h = (i, ...v) => v.every((x, k) => b[i + k] === x);
  if (h(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (h(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (h(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (h(0, 0x52, 0x49, 0x46, 0x46) && h(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  if (h(0, 0, 0, 1, 0)) return 'image/x-icon';
  if (h(4, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66)) return 'image/avif';
  const head = new TextDecoder().decode(b.slice(0, 1000)).toLowerCase();
  if (head.includes('<svg')) return 'image/svg+xml';
  return null; // not an image we recognise, whatever the server called it
}

// Pixel width where cheap to read (PNG, GIF, ICO largest entry); null when unknown.
function width(b, type) {
  if (type === 'image/png' && b.length > 24) return (b[16] << 24 | b[17] << 16 | b[18] << 8 | b[19]) >>> 0;
  if (type === 'image/gif' && b.length > 8) return b[6] | b[7] << 8;
  if (type === 'image/x-icon' && b.length > 6) {
    let w = 0; const n = b[4] | b[5] << 8;
    for (let i = 0; i < n && 6 + i * 16 < b.length; i++) w = Math.max(w, b[6 + i * 16] || 256);
    return w;
  }
  return null;
}

async function image(url, minWidth) {
  const r = await get(url, MAX_IMG);
  if (!r || r.bytes.length < 100) return null;
  const type = sniff(r.bytes);
  if (!type) return null;
  const w = width(r.bytes, type);
  if (w !== null && w < minWidth) return null;
  return { bytes: r.bytes, type, from: r.url };
}

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? (m[2] ?? m[3] ?? m[4] ?? '').replace(/&amp;/g, '&') : '';
};

function candidates(html, base) {
  const touch = [], icons = [], imgs = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    const rel = attr(tag, 'rel').toLowerCase(), href = httpsUrl(attr(tag, 'href'), base);
    if (!href) continue;
    if (rel.includes('apple-touch-icon')) touch.push(href);
    else if (/(^|\s)icon(\s|$)/.test(rel)) {
      const size = Math.max(0, ...(attr(tag, 'sizes').match(/\d+/g) || ['0']).map(Number));
      icons.push({ href, size: /\.svg(\?|$)/i.test(href) ? 512 : size });
    }
  }
  for (const tag of html.match(/<img\b[^>]*>/gi) || []) {
    const src = attr(tag, 'src') || attr(tag, 'data-src');
    const label = (src + ' ' + attr(tag, 'alt') + ' ' + attr(tag, 'class') + ' ' + attr(tag, 'id')).toLowerCase();
    if (/logo/.test(label)) { const u = httpsUrl(src, base); if (u) imgs.push(u); }
    if (imgs.length >= 2) break;
  }
  icons.sort((a, b) => b.size - a.size);
  return [
    ...touch.map(u => [u, 100]),
    ...icons.filter(i => i.size >= 96).map(i => [i.href, 96]),
    ...imgs.map(u => [u, 48]),
    ...icons.filter(i => i.size < 96).map(i => [i.href, 32]),
    [httpsUrl('/favicon.ico', base), 32],
  ];
}

export async function findLogo(company) {
  const tried = new Set(), start = Date.now();
  // Bounded: at most 8 images and about 20 seconds, so it finishes inside the Worker's after-reply window.
  const attempt = async (u, min) => {
    if (!u || tried.has(u) || tried.size >= 8 || Date.now() - start > 20000) return null;
    tried.add(u);
    return image(u, min);
  };
  if (company.logo_url) {
    const r = await attempt(httpsUrl(company.logo_url), 1);
    if (r) return r;
  }
  if (!company.website) return null;
  const site = httpsUrl('https://' + String(company.website).replace(/^https?:\/\//i, '').replace(/\/.*$/, '') + '/');
  if (!site) return null;
  const page = await get(site, MAX_HTML);
  const base = page ? page.url : site;
  const html = page ? new TextDecoder().decode(page.bytes) : '';
  for (const [u, min] of candidates(html, base)) {
    const r = await attempt(u, min);
    if (r) return r;
  }
  return null;
}
