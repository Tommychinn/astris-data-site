// Astris Data — private estimate pages (/q/<token>) and their admin (/admin).
// Everything else on astrisdata.com is the static site in ./public, served untouched.
// Company data lives only in the QUOTES KV namespace, never in this (public) repository.
//
// Security model
// - Each estimate has a random 128-bit link token and its own generated password (about 59 bits).
//   Only a PBKDF2-SHA256 hash of the password is stored.
// - Wrong passwords: at most FAIL_LIMIT tries per link per FAIL_WINDOW seconds.
// - A correct password sets a signed, HttpOnly, Secure, SameSite=Strict cookie scoped to that one link.
//   Changing the password invalidates every existing session for that link.
// - Unknown links get the same password screen and the same "wrong password" answer, so links can't be probed.
// - /admin is behind Cloudflare Access, and this Worker also verifies the Access token itself
//   (signature, audience, issuer, expiry, allowed email). If that configuration is missing it refuses.
// - Strict Content-Security-Policy with a per-request script nonce; every response is no-store and noindex.

import QUOTE_PAGE from './quote-page.html';
import ADMIN_PAGE from './admin-page.html';
import { findLogo } from './logo.js';

const CATS = ['support', 'proj', 'chat', 'docs', 'crm', 'fin', 'code', 'calls', 'email', 'hr'];
const CAT_NAMES = { support: 'Support desk', proj: 'Project tracking', chat: 'Team chat', docs: 'Documents and wiki', crm: 'CRM', fin: 'Finance', code: 'Code', calls: 'Call recordings', email: 'Email', hr: 'HR' };
const INDUSTRIES = ['law', 'healthcare', 'insurance', 'financial services', 'accounting', 'contact centre', 'software', 'agency', 'other'];
const REGIONS = ['us', 'ca_uk_eu_au', 'elsewhere'];
const IND_LABELS = { law: 'Law', healthcare: 'Healthcare', insurance: 'Insurance', 'financial services': 'Financial services', accounting: 'Accounting', 'contact centre': 'Contact centre', software: 'Software', agency: 'Agency', other: 'Other' }; // same fallback the page shows
const TOKEN_RE = /^[A-Za-z0-9_-]{22}$/;
const PBKDF2_ITER = 100000;
const SESSION_DAYS = 30;
const FAIL_LIMIT = 8;
const FAIL_WINDOW = 900;
const SAVES_PER_HOUR = 60;
const NOTIFY_GAP = 600;
const enc = new TextEncoder();

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (p === '/admin' || p.startsWith('/admin/')) return await admin(req, env, url, ctx);
      if (p === '/api/submit') return await submit(req, env, ctx, url);
      if (p.startsWith('/api/')) return notFound();
      const m = p.match(/^\/q\/([^/]+)(?:\/(unlock|data|save|logo))?\/?$/);
      if (m) return await quote(req, env, ctx, url, m[1], m[2] || '');
      if (p.startsWith('/q/') || p === '/q') return notFound();
      return env.ASSETS.fetch(req);
    } catch (e) {
      console.error(`[quotes] ${req.method} ${p.replace(/\/q\/[^/]+/, '/q/<token>')} failed: ${e && e.stack || e}`);
      return json({ error: 'server' }, 500);
    }
  },
};

/* ---------------- responses ---------------- */

function secure(h, nonce) {
  h.set('Cache-Control', 'no-store');
  h.set('X-Robots-Tag', 'noindex, nofollow');
  h.set('Referrer-Policy', 'no-referrer');
  h.set('X-Frame-Options', 'DENY');
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Strict-Transport-Security', 'max-age=31536000');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), interest-cohort=()');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Content-Security-Policy', [
    "default-src 'none'",
    nonce ? `script-src 'nonce-${nonce}'` : "script-src 'none'",
    "style-src 'unsafe-inline' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    "img-src 'self' data:",
    "connect-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; '));
  return h;
}
function json(obj, status = 200, extra) {
  const h = secure(new Headers({ 'Content-Type': 'application/json; charset=utf-8' }));
  if (extra) for (const [k, v] of Object.entries(extra)) h.append(k, v);
  return new Response(JSON.stringify(obj), { status, headers: h });
}
function page(tpl, vars) {
  const nonce = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const h = secure(new Headers({ 'Content-Type': 'text/html; charset=utf-8' }), nonce);
  // One pass, so text inserted for one placeholder is never re-read as another.
  const all = Object.assign({ TITLE: 'Your Astris Data estimate', GATE_MARK: '', GATE_H1: 'Your data estimate', HAS_LOGO: '' }, vars, { NONCE: nonce });
  const html = tpl.replace(/\{\{([A-Z0-9_]+)\}\}/g, (m, k) => (k in all ? all[k] : m));
  return new Response(html, { headers: h });
}
const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function notFound() {
  return new Response('Not found', { status: 404, headers: secure(new Headers({ 'Content-Type': 'text/plain' })) });
}
const methodNotAllowed = () => json({ error: 'method' }, 405);

/* ---------------- encoding + crypto helpers ---------------- */

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlBytes(str) {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4));
  return Uint8Array.from(s, c => c.charCodeAt(0));
}
const b64urlText = s => new TextDecoder().decode(b64urlBytes(s));
function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
const newToken = () => b64url(crypto.getRandomValues(new Uint8Array(16)));
function newPassword() {
  // 12 characters from 31 unambiguous ones (no 0/o, 1/l/i) ≈ 59 bits, shown as xxxx-xxxx-xxxx.
  const A = 'abcdefghjkmnpqrstuvwxyz23456789';
  const out = [];
  while (out.length < 12) {
    for (const b of crypto.getRandomValues(new Uint8Array(24))) {
      if (b < 248 && out.length < 12) out.push(A[b % 31]); // 248 = 8 × 31, so no bias
    }
  }
  return `${out.slice(0, 4).join('')}-${out.slice(4, 8).join('')}-${out.slice(8).join('')}`;
}
const normPassword = p => String(p || '').toLowerCase().replace(/[^a-z0-9]/g, '');
async function hashPassword(pw, saltB64) {
  const salt = saltB64 ? b64urlBytes(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(normPassword(pw)), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITER }, key, 256));
  return { salt: b64url(salt), hash: b64url(bits), iter: PBKDF2_ITER };
}
async function hmacKey(env) {
  if (!env.SESSION_KEY || env.SESSION_KEY.length < 32) throw new Error('SESSION_KEY missing');
  return crypto.subtle.importKey('raw', enc.encode(env.SESSION_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

/* ---------------- sessions (one cookie per estimate link) ---------------- */

const COOKIE = 'astris_q';
async function makeSession(env, token, pwv) {
  const body = b64url(enc.encode(JSON.stringify({ t: token, v: pwv, e: Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400 })));
  const sig = b64url(new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(env), enc.encode(body))));
  return `${COOKIE}=${body}.${sig}; Path=/q/${token}; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; Secure; SameSite=Strict`;
}
async function readSession(req, env, token) {
  const raw = (req.headers.get('Cookie') || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  if (!raw) return null;
  const [body, sig] = raw.slice(COOKIE.length + 1).split('.');
  if (!body || !sig) return null;
  let ok = false;
  try { ok = await crypto.subtle.verify('HMAC', await hmacKey(env), b64urlBytes(sig), enc.encode(body)); } catch { return null; }
  if (!ok) return null;
  let s;
  try { s = JSON.parse(b64urlText(body)); } catch { return null; }
  if (s.t !== token || !(s.e > Date.now() / 1000)) return null;
  return s;
}

/* ---------------- storage ---------------- */

const qKey = t => `q:${t}`;
const logoKey = t => `logo:${t}`;
// Logo bytes live in their own key (base64), so the estimate record stays small.
async function saveLogo(env, token, company) {
  const found = await findLogo(company);
  if (!found) { console.log(`[quotes] no logo found for ${company.name}`); return false; }
  let bin = ''; for (const b of found.bytes) bin += String.fromCharCode(b);
  await env.QUOTES.put(logoKey(token), btoa(bin), { metadata: { type: found.type, from: found.from.slice(0, 300) } });
  console.log(`[quotes] logo saved for ${company.name} (${found.type}, ${found.bytes.length} bytes)`);
  return true;
}
async function getQuote(env, token) {
  return env.QUOTES.get(qKey(token), 'json');
}
async function putQuote(env, token, rec) {
  await env.QUOTES.put(qKey(token), JSON.stringify(rec), {
    metadata: { name: rec.research.company.name.slice(0, 100), created: rec.created, savedAt: rec.saved ? rec.saved.at : null, saves: rec.saved ? rec.saved.version : 0 },
  });
}

/* ---------------- estimate pages ---------------- */

// Cloudflare's rate-limiting binding: counts are enforced at the edge, unlike KV read-then-write.
async function allowed(limiter, key) {
  if (!limiter) return true; // not available in some local setups; KV limits still apply
  try { return (await limiter.limit({ key })).success; } catch (e) { console.error(`[quotes] rate limiter failed: ${e}`); return true; }
}
function sameOrigin(req, url) {
  return req.headers.get('Origin') === url.origin;
}
async function readJson(req, max) {
  if (!(req.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) return null;
  const len = parseInt(req.headers.get('Content-Length') || '0', 10);
  if (len > max) return null;
  const txt = await req.text();
  if (txt.length > max) return null;
  try { return JSON.parse(txt); } catch { return null; }
}

async function quote(req, env, ctx, url, token, action) {
  if (!TOKEN_RE.test(token)) return notFound();

  if (action === '') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return methodNotAllowed();
    // The company's name and logo show on the password screen, so the page feels like theirs.
    // The link itself is the secret (128 bits); the figures and research still need the password.
    const [rec, logo] = await Promise.all([getQuote(env, token), env.QUOTES.get(logoKey(token))]);
    const name = rec ? rec.research.company.name : '';
    const poss = name ? name + (/s$/i.test(name) ? '’' : '’s') : 'Your';
    const hasLogo = !!(rec && logo);
    const initials = name.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
    const mark = !name ? '' : hasLogo ? `<img src="/q/${token}/logo" alt="">` : `<span>${escHtml(initials)}</span>`;
    return page(QUOTE_PAGE, {
      TITLE: escHtml(name ? `${name} · data estimate` : 'Your Astris Data estimate'),
      GATE_MARK: mark ? `<div class="gmark" aria-hidden="true">${mark}</div>` : '',
      GATE_H1: escHtml(`${poss} data estimate`),
      HAS_LOGO: hasLogo ? '1' : '',
    });
  }

  if (action === 'logo') {
    if (req.method !== 'GET' && req.method !== 'HEAD') return methodNotAllowed();
    const { value, metadata } = await env.QUOTES.getWithMetadata(logoKey(token), 'text');
    if (!value || !metadata || !/^image\/(png|jpeg|gif|webp|avif|x-icon|svg\+xml)$/.test(metadata.type)) return notFound();
    const bin = atob(value), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const h = secure(new Headers({ 'Content-Type': metadata.type }));
    // An SVG opened directly must not run anything on our domain.
    h.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    h.set('Cache-Control', 'private, max-age=86400');
    h.set('Cross-Origin-Resource-Policy', 'same-origin');
    return new Response(req.method === 'HEAD' ? null : bytes, { headers: h });
  }

  if (action === 'unlock') {
    if (req.method !== 'POST') return methodNotAllowed();
    if (!sameOrigin(req, url)) return json({ error: 'origin' }, 403);
    const ip = req.headers.get('CF-Connecting-IP') || 'local';
    if (!await allowed(env.UNLOCK_LIMIT, ip)) return json({ error: 'locked' }, 429);
    const body = await readJson(req, 1000);
    if (!body || typeof body.password !== 'string') return json({ error: 'bad' }, 400);
    // Lockout is per link and per network address, so someone else can't lock the real client out.
    const failKey = `fail:${token}:${ip}`;
    const fails = parseInt(await env.QUOTES.get(failKey) || '0', 10);
    if (fails >= FAIL_LIMIT) return json({ error: 'locked' }, 429);
    const rec = await getQuote(env, token);
    // Hash even when the link doesn't exist, so timing says nothing about which links are real.
    const pw = rec ? rec.pw : { salt: 'AAAAAAAAAAAAAAAAAAAAAA', hash: '', iter: PBKDF2_ITER };
    const h = await hashPassword(body.password, pw.salt);
    if (!rec || !sameBytes(b64urlBytes(h.hash), b64urlBytes(pw.hash))) {
      if (rec) { // only real links are counted; the write happens after the answer so timing doesn't differ
        ctx.waitUntil(env.QUOTES.put(failKey, String(fails + 1), { expirationTtl: FAIL_WINDOW }));
        console.warn(`[quotes] wrong password for ${token.slice(0, 4)}… (${fails + 1}/${FAIL_LIMIT})`);
      }
      return json({ error: 'wrong' }, 401);
    }
    if (fails) ctx.waitUntil(env.QUOTES.delete(failKey));
    return json({ ok: true }, 200, { 'Set-Cookie': await makeSession(env, token, rec.pwv) });
  }

  // data + save need a valid session for this link and the current password version
  const s = await readSession(req, env, token);
  const rec = s && await getQuote(env, token);
  if (!rec || rec.pwv !== s.v) return json({ error: 'locked' }, 401);

  if (action === 'data') {
    if (req.method !== 'GET') return methodNotAllowed();
    return json({ research: rec.research, created: rec.created, saved: rec.saved ? { state: rec.saved.state, at: rec.saved.at } : null });
  }

  // save
  if (req.method !== 'POST') return methodNotAllowed();
  if (!sameOrigin(req, url)) return json({ error: 'origin' }, 403);
  if (!await allowed(env.SAVE_LIMIT, req.headers.get('CF-Connecting-IP') || 'local')) return json({ error: 'busy' }, 429);
  const hour = Math.floor(Date.now() / 3600000);
  const rateKey = `saves:${token}:${hour}`;
  const n = parseInt(await env.QUOTES.get(rateKey) || '0', 10);
  if (n >= SAVES_PER_HOUR) return json({ error: 'busy' }, 429);
  const body = await readJson(req, 32000);
  const clean = body && cleanState(body.state);
  if (!clean) return json({ error: 'bad' }, 400);
  const range = cleanRange(body.range), orig = cleanRange(body.orig);
  const at = new Date().toISOString();
  rec.saved = { state: clean, at, version: (rec.saved ? rec.saved.version : 0) + 1, range, orig };
  await putQuote(env, token, rec);
  ctx.waitUntil(env.QUOTES.put(rateKey, String(n + 1), { expirationTtl: 3700 }));
  ctx.waitUntil(notifySave(env, url, token, rec));
  return json({ ok: true, at });
}

/* ---------------- validation ---------------- */

const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').trim().slice(0, max) : '');
const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);
function cleanRange(v) {
  const s = str(v, 40);
  return /^[$0-9.,KM–\- ]+$/.test(s) ? s : '';
}
function cleanState(st) {
  if (!st || typeof st !== 'object') return null;
  const staff = int(st.staff, 1, 1000000), years = int(st.years, 1, 20);
  if (staff === null || years === null || !INDUSTRIES.includes(st.industry) || !REGIONS.includes(st.region)) return null;
  if (!st.cats || typeof st.cats !== 'object') return null;
  const cats = {};
  for (const id of CATS) {
    const c = st.cats[id];
    if (!c || typeof c.on !== 'boolean' || !Array.isArray(c.tools) || c.tools.length > 12) return null;
    const tools = [...new Set(c.tools.map(t => str(t, 60)).filter(Boolean))];
    cats[id] = { on: c.on, tools };
  }
  // Extra kinds of data: { name, tools } (older saves sent plain names; those still load).
  if (!Array.isArray(st.extras) || st.extras.length > 20) return null;
  const extras = [];
  for (const x of st.extras) {
    const o = typeof x === 'string' ? { name: x, tools: [] } : x;
    if (!o || typeof o !== 'object' || !Array.isArray(o.tools || []) || (o.tools || []).length > 12) return null;
    const name = str(o.name, 60);
    if (!name || extras.some(e => e.name.toLowerCase() === name.toLowerCase())) continue;
    extras.push({ name, tools: [...new Set((o.tools || []).map(t => str(t, 60)).filter(Boolean))] });
  }
  // industryLabel: the industry in the client's own words (shown to them); industry: our pricing bracket.
  return { staff, years, industry: st.industry, industryLabel: str(st.industryLabel, 60), region: st.region, cats, extras };
}
function cleanResearch(r) {
  const errors = [];
  if (!r || typeof r !== 'object') return { errors: ['Not a JSON object'] };
  const c = r.company || {};
  const name = str(c.name, 120);
  if (!name) errors.push('company.name is required');
  let website = str(c.website, 200).replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (website && !/^[a-z0-9.-]+\.[a-z]{2,}(\/[^\s]*)?$/i.test(website)) { errors.push('company.website is not a web address'); website = ''; }
  const industry = c.industry == null ? 'other' : String(c.industry).toLowerCase().trim();
  if (!INDUSTRIES.includes(industry)) errors.push(`company.industry must be one of: ${INDUSTRIES.join(', ')}`);
  const region = c.team_region == null ? 'us' : String(c.team_region).toLowerCase().trim();
  if (!REGIONS.includes(region)) errors.push(`company.team_region must be one of: ${REGIONS.join(', ')}`);
  const staff = c.staff == null ? null : int(c.staff, 1, 1000000);
  if (c.staff != null && staff === null) errors.push('company.staff must be a whole number from 1 to 1,000,000');
  const thisYear = new Date().getUTCFullYear();
  const founded = c.founded_year == null ? null : int(c.founded_year, 1800, thisYear);
  if (c.founded_year != null && founded === null) errors.push(`company.founded_year must be a year from 1800 to ${thisYear}`);
  const f = r.facts || {};
  const tools = [];
  if (r.tools != null && !Array.isArray(r.tools)) errors.push('tools must be a list');
  for (const [i, t] of (Array.isArray(r.tools) ? r.tools : []).slice(0, 100).entries()) {
    if (!t || !CATS.includes(t.category)) { errors.push(`tools[${i}].category must be one of: ${CATS.join(', ')}`); continue; }
    const n = str(t.name, 60);
    if (!n) { errors.push(`tools[${i}].name is required`); continue; }
    if (tools.some(x => x.category === t.category && x.name.toLowerCase() === n.toLowerCase())) continue;
    if (tools.filter(x => x.category === t.category).length >= 12) continue;
    const u = str(t.url, 500);
    tools.push({ category: t.category, name: n, evidence: str(t.evidence, 40), url: httpsUrl(u) });
  }
  const absent = [];
  for (const a of Array.isArray(r.categories_absent) ? r.categories_absent : []) {
    if (a && CATS.includes(a.category) && !absent.some(x => x.category === a.category)) absent.push({ category: a.category, reason: str(a.reason, 200) });
  }
  const relevantKinds = [];
  if (r.relevant_kinds != null && !Array.isArray(r.relevant_kinds)) errors.push('relevant_kinds must be a list');
  for (const k of Array.isArray(r.relevant_kinds) ? r.relevant_kinds : []) {
    const id = typeof k === 'string' ? k.trim().toLowerCase() : '';
    if (/^[a-z_]{2,40}$/.test(id) && !relevantKinds.includes(id) && relevantKinds.length < 50) relevantKinds.push(id);
  }
  const ct = r.contact || {};
  return {
    errors,
    research: {
      company: { name, website, industry_label: str(c.industry_label, 60), logo_url: typeof c.logo_url === 'string' && c.logo_url.length <= 500 ? httpsUrl(c.logo_url) : null, description: str(c.description, 160), location: str(c.location, 120), industry, team_region: region, staff, founded_year: founded },
      facts: { team: str(f.team, 160), customers: str(f.customers, 160), why_buyers_care: str(f.why_buyers_care, 160) },
      tools,
      categories_absent: absent,
      relevant_kinds: relevantKinds,
      contact: { name: str(ct.name, 80), role: str(ct.role, 80) },
    },
  };
}

function httpsUrl(u) {
  try { const x = new URL(u); return x.protocol === 'https:' && x.hostname.includes('.') ? x.href : null; } catch { return null; }
}

/* ---------------- Telegram alert on save ---------------- */

function baseline(research) {
  const c = research.company;
  const absent = new Set(research.categories_absent.map(a => a.category));
  const cats = {};
  for (const id of CATS) cats[id] = { on: !absent.has(id), tools: research.tools.filter(t => t.category === id).map(t => t.name) };
  const yrs = c.founded_year ? Math.max(1, Math.min(20, new Date().getUTCFullYear() - c.founded_year)) : 8;
  return { staff: c.staff || 50, years: yrs, industry: c.industry, industryLabel: c.industry_label || IND_LABELS[c.industry], region: c.team_region, cats, extras: [] };
}
function describeChanges(b, s) {
  const out = [];
  if (b.staff !== s.staff) out.push(`staff ${b.staff} → ${s.staff}`);
  if (b.years !== s.years) out.push(`years of records ${b.years} → ${s.years}`);
  if (s.industryLabel && b.industryLabel !== s.industryLabel) out.push(`industry (their words) ${b.industryLabel || b.industry} → ${s.industryLabel}`);
  if (b.industry !== s.industry) out.push(`pricing bracket ${b.industry} → ${s.industry}`);
  if (b.region !== s.region) out.push(`team based ${b.region} → ${s.region}`);
  const off = CATS.filter(id => b.cats[id].on && !s.cats[id].on).map(id => CAT_NAMES[id]);
  const on = CATS.filter(id => !b.cats[id].on && s.cats[id].on).map(id => CAT_NAMES[id]);
  if (off.length) out.push(`switched off: ${off.join(', ')}`);
  if (on.length) out.push(`switched on: ${on.join(', ')}`);
  const added = [], removed = [];
  for (const id of CATS) {
    const bt = new Set(b.cats[id].tools.map(x => x.toLowerCase())), st = new Set(s.cats[id].tools.map(x => x.toLowerCase()));
    for (const t of s.cats[id].tools) if (!bt.has(t.toLowerCase())) added.push(`${t} (${CAT_NAMES[id]})`);
    for (const t of b.cats[id].tools) if (!st.has(t.toLowerCase())) removed.push(`${t} (${CAT_NAMES[id]})`);
  }
  if (added.length) out.push(`tools added: ${added.join(', ')}`);
  if (removed.length) out.push(`tools removed: ${removed.join(', ')}`);
  if (s.extras.length) out.push(`other data: ${s.extras.map(x => typeof x === 'string' ? x : x.name + (x.tools.length ? ` (${x.tools.join(', ')})` : '')).join('; ')}`);
  return out;
}
async function notifySave(env, url, token, rec) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) { console.warn('[quotes] Telegram alert skipped: not configured'); return; }
  const gapKey = `notified:${token}`;
  if (await env.QUOTES.get(gapKey)) return; // one alert per estimate per NOTIFY_GAP seconds
  await env.QUOTES.put(gapKey, '1', { expirationTtl: NOTIFY_GAP });
  const changes = describeChanges(baseline(rec.research), rec.saved.state);
  const lines = [
    `Astris estimate saved: ${rec.research.company.name}`,
    rec.saved.range ? `Estimate now ${rec.saved.range}${rec.saved.orig && rec.saved.orig !== rec.saved.range ? ` (ours was ${rec.saved.orig})` : ''}` : '',
    changes.length ? `Changes from our research (tool names as they typed them): ${changes.join('; ')}` : 'No changes from our research.',
    `Saved ${rec.saved.version} time${rec.saved.version === 1 ? '' : 's'} in total.`,
    `${url.origin}/admin`,
  ].filter(Boolean);
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: lines.join('\n').slice(0, 4000), disable_web_page_preview: true }),
  });
  if (!r.ok) console.error(`[quotes] Telegram alert failed for ${token.slice(0, 4)}…: HTTP ${r.status}`);
}

/* ---------------- site forms: applications and referrals (Tommy msg 3889, "db cloudflare" msg 3897) ----------------
   The page checks every box as the visitor types; these checks repeat the essentials so nothing malformed is stored.
   Rows go to the SUBMISSIONS D1 database; each one also sends a Telegram alert. */

const SUBMIT_FIELDS = {
  application: { name: 120, email: 254, phone: 40, phone_country: 2, company: 200, website: 253, country: 60 },
  referral: { name: 120, email: 254, phone: 40, phone_country: 2, company: 200, website: 253, relationship: 200, contact: 120, headcount: 40 },
};
const SUBMIT_OPTIONAL = new Set(['contact', 'phone_country']);
const EMAIL_RE = /^[^\s@]+@([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i;
const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
const siteHost = v => v.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^www\./, '').split(/[\/?#:]/)[0];

function cleanSubmission(b) {
  if (!b || typeof b !== 'object') return { error: 'bad' };
  const kind = b.kind;
  const spec = SUBMIT_FIELDS[kind];
  if (!spec) return { error: 'kind' };
  const row = { kind };
  for (const [k, max] of Object.entries(spec)) {
    const v = typeof b[k] === 'string' ? b[k].trim().replace(/\s+/g, ' ') : '';
    if (!v && !SUBMIT_OPTIONAL.has(k)) return { error: `missing ${k}` };
    if (v.length > max) return { error: `long ${k}` };
    row[k] = v || null;
  }
  if (!EMAIL_RE.test(row.email)) return { error: 'email' };
  const digits = row.phone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15 || /[^\d\s+().-]/.test(row.phone)) return { error: 'phone' };
  if (row.phone_country && !/^[A-Z]{2}$/.test(row.phone_country)) return { error: 'phone_country' };
  if (!DOMAIN_RE.test(siteHost(row.website))) return { error: 'website' };
  if (kind === 'application') {
    const a = b.answers;
    if (!a || typeof a !== 'object' || Array.isArray(a)) return { error: 'answers' };
    const ans = {};
    for (const k of ['size', 'years', 'data', 'industry', 'role']) {
      const v = a[k];
      if (Array.isArray(v)) { if (v.length > 12 || !v.every(x => typeof x === 'string' && x.length <= 60)) return { error: 'answers' }; ans[k] = v; }
      else if (typeof v === 'string' && v.length <= 60) ans[k] = v;
      else if (v != null) return { error: 'answers' };
    }
    row.answers = JSON.stringify(ans);
    row.fit = b.fit === 'good' || b.fit === 'soft' ? b.fit : null;
  }
  const src = b.source && typeof b.source === 'object' ? b.source : {};
  const source = {};
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'referrer', 'landing']) {
    if (typeof src[k] === 'string' && src[k]) source[k] = src[k].slice(0, 500);
  }
  row.source = Object.keys(source).length ? JSON.stringify(source) : null;
  return { row };
}

async function submit(req, env, ctx, url) {
  if (req.method !== 'POST') return methodNotAllowed();
  if (!sameOrigin(req, url)) return json({ error: 'origin' }, 403);
  if (!await allowed(env.SUBMIT_LIMIT, req.headers.get('CF-Connecting-IP') || 'local')) return json({ error: 'busy' }, 429);
  const body = await readJson(req, 8000);
  if (body && typeof body.hp === 'string' && body.hp) return json({ ok: true }); // hidden box only bots fill in
  const { row, error } = cleanSubmission(body);
  if (error) { console.warn(`[forms] submission refused: ${error}`); return json({ error }, 400); }
  row.visitor_country = (req.cf && req.cf.country) || null;
  row.user_agent = (req.headers.get('User-Agent') || '').slice(0, 300) || null;
  const cols = Object.keys(row);
  const res = await env.SUBMISSIONS.prepare(`INSERT INTO submissions (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`)
    .bind(...cols.map(c => row[c])).run();
  const id = res.meta && res.meta.last_row_id;
  console.log(`[forms] stored ${row.kind} #${id}`);
  ctx.waitUntil(notifySubmission(env, row, id).catch(e => console.error(`[forms] Telegram alert for #${id} failed: ${e}`)));
  return json({ ok: true });
}

async function notifySubmission(env, r, id) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) { console.warn('[forms] Telegram alert skipped: not configured'); return; }
  const a = r.answers ? JSON.parse(r.answers) : {};
  const lines = r.kind === 'application' ? [
    `New Astris application #${id}${r.fit ? ` (${r.fit === 'good' ? 'strong fit' : 'possible fit'})` : ''}`,
    `${r.name}, ${a.role || 'role not given'}`,
    `${r.company} · ${r.website} · ${r.country}`,
    `Email: ${r.email}`,
    `Phone: ${r.phone}`,
    `Staff: ${a.size || '?'} · Records: ${a.years || '?'} · Industry: ${a.industry || '?'}`,
    `Data: ${(a.data || []).join(', ') || '?'}`,
    'They were shown the booking calendar.',
  ] : [
    `New Astris referral #${id}`,
    `From: ${r.name} (${r.relationship})`,
    `Email: ${r.email}`,
    `Phone: ${r.phone}`,
    `Company: ${r.company} · ${r.website} · ${r.headcount} staff`,
    r.contact ? `Decision-maker: ${r.contact}` : '',
  ];
  const resp = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: lines.filter(Boolean).join('\n').slice(0, 4000), disable_web_page_preview: true }),
  });
  if (!resp.ok) console.error(`[forms] Telegram alert for #${id} failed: HTTP ${resp.status}`);
}

/* ---------------- admin (Cloudflare Access + our own token check) ---------------- */

let certCache = { at: 0, keys: null };
async function accessKeys(team) {
  if (certCache.keys && Date.now() - certCache.at < 600000) return certCache.keys;
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error(`Access certs HTTP ${r.status}`);
  certCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  return certCache.keys;
}
async function adminIdentity(req, env, url) {
  if (env.LOCAL_ADMIN_BYPASS === '1' && url.hostname === 'localhost') return 'local';
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  const jwt = req.headers.get('Cf-Access-Jwt-Assertion');
  if (!jwt) return null;
  const [h, p, s] = jwt.split('.');
  if (!h || !p || !s) return null;
  let head, pay;
  try { head = JSON.parse(b64urlText(h)); pay = JSON.parse(b64urlText(p)); } catch { return null; }
  if (head.alg !== 'RS256') return null;
  const jwk = (await accessKeys(env.ACCESS_TEAM_DOMAIN)).find(k => k.kid === head.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(s), enc.encode(`${h}.${p}`))) return null;
  const now = Date.now() / 1000;
  if (!(pay.exp > now) || (pay.nbf && pay.nbf > now + 60)) return null;
  if (pay.iss !== `https://${env.ACCESS_TEAM_DOMAIN}`) return null;
  if (!(Array.isArray(pay.aud) ? pay.aud : [pay.aud]).includes(env.ACCESS_AUD)) return null;
  const emails = (env.ADMIN_EMAILS || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
  if (pay.email && emails.includes(String(pay.email).toLowerCase())) return pay.email;
  const services = (env.ADMIN_SERVICE_IDS || '').split(',').map(x => x.trim()).filter(Boolean);
  if (pay.common_name && services.includes(pay.common_name)) return `service ${pay.common_name.slice(0, 8)}`;
  return null;
}

async function admin(req, env, url, ctx) {
  const who = await adminIdentity(req, env, url);
  if (!who) {
    console.warn(`[quotes] admin refused: ${req.method} ${url.pathname}`);
    return json({ error: 'forbidden' }, 403);
  }
  const p = url.pathname.replace(/\/+$/, '');
  // Browsers send Origin on POST; API callers using a service token may not. A foreign Origin is always refused.
  if (req.method === 'POST' && req.headers.get('Origin') && !sameOrigin(req, url)) return json({ error: 'origin' }, 403);

  if (p === '/admin') return req.method === 'GET' ? page(ADMIN_PAGE) : methodNotAllowed();

  if (p === '/admin/api/quotes' && req.method === 'GET') {
    const items = [];
    let cursor;
    do {
      const r = await env.QUOTES.list({ prefix: 'q:', cursor });
      for (const k of r.keys) items.push({ token: k.name.slice(2), url: `${url.origin}/q/${k.name.slice(2)}`, ...(k.metadata || {}) });
      cursor = r.list_complete ? null : r.cursor;
    } while (cursor);
    items.sort((a, b) => String(b.created).localeCompare(String(a.created)));
    return json({ quotes: items });
  }

  if (p === '/admin/api/quotes' && req.method === 'POST') {
    const body = await readJson(req, 100000);
    if (!body) return json({ error: 'Send the research as JSON (Content-Type: application/json), under 100 KB.' }, 400);
    const { errors, research } = cleanResearch(body);
    if (errors.length) return json({ error: 'The research file has problems.', problems: errors }, 400);
    const token = newToken(), password = newPassword();
    const rec = { v: 1, created: new Date().toISOString(), createdBy: who, research, pw: await hashPassword(password), pwv: 1, saved: null };
    await putQuote(env, token, rec);
    // Look for the logo after replying; the page shows initials until one is found.
    ctx.waitUntil(saveLogo(env, token, research.company).catch(e => console.error(`[quotes] logo lookup failed for ${research.company.name}: ${e}`)));
    console.log(`[quotes] created ${token.slice(0, 4)}… for ${research.company.name} by ${who}`);
    return json({ url: `${url.origin}/q/${token}`, password, company: research.company.name });
  }

  const m = p.match(/^\/admin\/api\/quotes\/([A-Za-z0-9_-]{22})\/password$/);
  if (m && req.method === 'POST') {
    const rec = await getQuote(env, m[1]);
    if (!rec) return json({ error: 'not found' }, 404);
    const password = newPassword();
    rec.pw = await hashPassword(password);
    rec.pwv = (rec.pwv || 1) + 1; // signs out everyone who opened it with the old password
    await putQuote(env, m[1], rec);
    for (const k of (await env.QUOTES.list({ prefix: `fail:${m[1]}:` })).keys) await env.QUOTES.delete(k.name);
    console.log(`[quotes] new password for ${m[1].slice(0, 4)}… by ${who}`);
    return json({ password, url: `${url.origin}/q/${m[1]}` });
  }

  return notFound();
}
