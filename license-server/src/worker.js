// سيرفر اشتراكات TinyStudio على Cloudflare Workers + D1
// - البرنامج: /api/activate (تفعيل كود على جهاز)، /api/check (تحقق دوري)، /api/deactivate، /api/info، /api/report (تقارير الأخطاء)
// - الداشبورد: / (صفحة) و /admin/api/* (محمية بكلمة سر)
// - نسخة احتياطية يومية (cron) لقاعدة البيانات بـ KV
// كل رد ناجح للبرنامج يجي ويه «توكن» موقّع بمفتاح Ed25519 خاص (SIGNING_KEY) والبرنامج يتحقق منه بالمفتاح العام.
// التوكن بيه الباقة والميزات المفتوحة وأقل نسخة مسموحة، فما ينعدلن بدون ما ينكسر التوقيع
import ADMIN_HTML from './admin.html';

const DAY = 86400000;
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // بدون I O 0 1 حتى ما تنلخبط
// الميزات الي تتوزع على الباقات (الاحترافية بيها الكل)
const FEATURES = ['advanced', 'captions', 'effects', 'keyframes', 'mixer', 'export4k', 'queue', 'publish', 'shorts', 'channels', 'autoprod', 'brand'];
const TIERS = ['basic', 'pro'];
const PAYS = ['zaincash', 'asia', 'cash', 'transfer', 'free', 'other'];
const DEFAULT_SETTINGS = {
  contact: '',
  download: 'https://wadih.pro',
  template: 'كود اشتراك TinyStudio:\n{code}\n\nالباقة: {tier}\nالمدة: {plan}\nعدد الأجهزة: {devices}\n\nالتحميل: {download}\nبعد التثبيت افتح البرنامج والصق الكود.',
  remind: 'هلا {note} 👋\nاشتراكك بـ TinyStudio ({tier}) ينتهي {when}.\nإذا تريد تجدد، راسلني وأمددلك نفس الكود.',
  // إعلان يطلع داخل البرنامج لكل المشتركين: JSON {id, text, link} أو فارغ
  announce: '',
  // الميزات المفتوحة بالباقة العادية (40% من الميزات افتراضياً)
  tiers: JSON.stringify({ basic: ['captions', 'effects', 'keyframes', 'mixer'] }),
  // أقل نسخة مسموحة من البرنامج (الأقدم تطلب تحديث)؛ فارغ = كل النسخ
  min_version: '',
  // الإحالة: كل مشترك عنده كود دعوة؛ صديقه يكتبه وقت التفعيل والاثنين ياخذون أيام هدية
  ref_enabled: '1',
  ref_days_referrer: '7',
  ref_days_friend: '7',
  // الموقع wadih.pro: الأعمال المعروضة (JSON [{id, kind, title}]) ومفاتيح Turnstile لنموذج «اطلب كود»
  showcase: '[]',
  turnstile_site: '',
  turnstile_secret: '',
};
const dayKey = (t = Date.now()) => new Date(t + 3 * 3600e3).toISOString().slice(0, 10); // يوم بتوقيت بغداد
const normRef = (s) => {
  const r = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return /^R[A-Z0-9]{6}$/.test(r) && [...r.slice(1)].every((c) => ALPHA.includes(c)) ? r : null;
};
function newRef() {
  const b = crypto.getRandomValues(new Uint8Array(6));
  let s = 'R';
  for (const x of b) s += ALPHA[x & 31];
  return s;
}

class HttpError extends Error {
  constructor(status, code, extra) {
    super(code);
    this.status = status;
    this.code = code;
    this.extra = extra || {};
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;
    try {
      if (req.method === 'GET' && (p === '/' || p === '/admin')) return page(ADMIN_HTML);
      if (p === '/api/info' && req.method === 'GET') return json(await publicInfo(env));
      if (p === '/api/activate' && req.method === 'POST') return json(await activate(req, env, true));
      if (p === '/api/check' && req.method === 'POST') return json(await activate(req, env, false));
      if (p === '/api/usage' && req.method === 'POST') return json(await liveUsage(req, env));
      if (p === '/api/deactivate' && req.method === 'POST') return json(await deactivate(req, env));
      if (p === '/api/report' && req.method === 'POST') return json(await report(req, env));
      if (p === '/api/audio' && req.method === 'GET') return await audioSearch(req, env, url);
      if (req.method === 'GET' && /^\/r\/[A-Za-z0-9-]+$/.test(p)) return page(await invitePage(env, p.slice(3)));
      if (p.startsWith('/admin/api/')) {
        const r = await admin(req, env, p.slice('/admin/api/'.length), url);
        return r instanceof Response ? r : json(r);
      }
      return json({ error: 'not_found' }, 404);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.code, ...e.extra }, e.status);
      console.error(e && e.stack ? e.stack : e);
      return json({ error: 'server_error' }, 500);
    }
  },
  // نسخة احتياطية يومية
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(makeBackup(env).then(() => prune(env)));
  },
};

// ---------- أدوات ----------
function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });
}
function page(html) {
  return new Response(html, {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'",
    },
  });
}
async function body(req, max = 20000) {
  try {
    const t = await req.text();
    if (t.length > max) throw 0;
    return JSON.parse(t || '{}') || {};
  } catch {
    throw new HttpError(400, 'bad_request');
  }
}
const ipOf = (req) => req.headers.get('CF-Connecting-IP') || req.headers.get('x-forwarded-for') || 'local';
const enc = new TextEncoder();
function b64u(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64(s) {
  s = String(s).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
const clip = (s, n) => String(s == null ? '' : s).slice(0, n);
const int = (v, lo, hi, d = 0) => Math.max(lo, Math.min(hi, Math.floor(Number.isFinite(+v) ? +v : d)));
// مقارنة نسخ مثل 0.9.0
function verCmp(a, b) {
  const pa = String(a || '0').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '0').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
const isVer = (v) => /^\d+\.\d+\.\d+$/.test(String(v || ''));

export function normCode(s) {
  let raw = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (raw.length === 14 && raw.startsWith('TS')) raw = raw.slice(2);
  if (raw.length !== 12 || [...raw].some((c) => !ALPHA.includes(c))) return null;
  return `TS-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
}
function newCode() {
  const r = crypto.getRandomValues(new Uint8Array(12));
  let s = '';
  for (const b of r) s += ALPHA[b & 31]; // 256 تنقسم على 32 بالضبط: توزيع متساوي
  return normCode(s);
}

async function logEvent(env, code, device, event, ip) {
  await env.DB.prepare('INSERT INTO log (at, code, device, event, ip) VALUES (?, ?, ?, ?, ?)').bind(Date.now(), code, device, event, ip || '').run();
}
async function tooMany(env, ip, event, max, windowMs) {
  const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM log WHERE ip = ? AND event = ? AND at > ?').bind(ip, event, Date.now() - windowMs).first();
  return r.n >= max;
}

// ---------- التوقيع ----------
let signKey = null;
async function sign(env, payload) {
  if (!env.SIGNING_KEY) throw new HttpError(500, 'not_configured');
  if (!signKey) signKey = await crypto.subtle.importKey('pkcs8', unb64(env.SIGNING_KEY), { name: 'Ed25519' }, false, ['sign']);
  const data = enc.encode(JSON.stringify(payload));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, signKey, data));
  return b64u(data) + '.' + b64u(sig);
}

// ---------- الإعدادات ----------
async function getSettings(env) {
  const rows = (await env.DB.prepare('SELECT key, value FROM settings').all()).results || [];
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) if (r.key in out) out[r.key] = r.value;
  return out;
}
function tiersOf(s) {
  let basic = [];
  try {
    basic = (JSON.parse(s.tiers || '{}').basic || []).filter((f) => FEATURES.includes(f));
  } catch {}
  return { basic, pro: [...FEATURES] };
}
function ytId(url) {
  const s = String(url || '').trim();
  const m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{11})/.exec(s) || /^([A-Za-z0-9_-]{11})$/.exec(s);
  return m ? m[1] : '';
}
function showcaseOf(s) {
  try {
    const a = JSON.parse(s.showcase || '[]');
    return Array.isArray(a) ? a.filter((x) => x && /^[A-Za-z0-9_-]{11}$/.test(x.id || '')) : [];
  } catch {
    return [];
  }
}
function announceOf(s) {
  try {
    const a = JSON.parse(s.announce || 'null');
    if (a && a.text) return { id: String(a.id || ''), text: clip(a.text, 600), link: /^https:\/\//.test(a.link || '') ? clip(a.link, 500) : '' };
  } catch {}
  return null;
}
async function publicInfo(env) {
  const s = await getSettings(env);
  return { contact: s.contact, download: s.download, announce: announceOf(s), minVersion: isVer(s.min_version) ? s.min_version : '', features: FEATURES, tiers: tiersOf(s) };
}

// ---------- البرنامج ----------
function statusOf(row, now = Date.now()) {
  if (row.status === 'revoked') return 'revoked';
  if (!row.activated_at) return 'unused';
  if (row.expires_at && row.expires_at <= now) return 'expired';
  return 'active';
}

async function activate(req, env, allowBind) {
  const ip = ipOf(req);
  const b = await body(req);
  const device = String(b.device || '').toLowerCase();
  if (!/^[a-f0-9]{16,64}$/.test(device)) throw new HttpError(400, 'bad_device');
  if (await tooMany(env, ip, 'bad_code', 15, 3600e3)) throw new HttpError(429, 'too_many');
  const code = normCode(b.code);
  const row = code && (await env.DB.prepare('SELECT * FROM codes WHERE code = ?').bind(code).first());
  if (!row) {
    await logEvent(env, code, device, 'bad_code', ip);
    throw new HttpError(404, 'bad_code');
  }
  const now = Date.now();
  if (row.status === 'revoked') throw new HttpError(403, 'revoked');
  if (row.expires_at && row.expires_at <= now) throw new HttpError(403, 'expired', { expires: row.expires_at });

  const name = clip(b.name, 80);
  const version = clip(b.version, 20);
  let referral = null;
  const dev = await env.DB.prepare('SELECT device FROM devices WHERE code = ? AND device = ?').bind(code, device).first();
  if (!dev) {
    if (!allowBind) throw new HttpError(403, 'device_removed');
    const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM devices WHERE code = ?').bind(code).first()).n;
    if (n >= row.max_devices) {
      await logEvent(env, code, device, 'in_use', ip);
      throw new HttpError(409, 'in_use');
    }
    await env.DB.prepare('INSERT INTO devices (code, device, name, version, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?)').bind(code, device, name, version, now, now).run();
    if (!row.activated_at && b.ref) referral = await applyReferral(env, row, b.ref, now);
    if (!row.activated_at) {
      row.activated_at = now;
      row.expires_at = row.days > 0 ? now + row.days * DAY : null;
      await env.DB.prepare('UPDATE codes SET activated_at = ?, expires_at = ? WHERE code = ?').bind(row.activated_at, row.expires_at, code).run();
    }
    await logEvent(env, code, device, 'activate', ip);
  } else {
    await env.DB.prepare('UPDATE devices SET last_seen = ?, name = ?, version = ? WHERE code = ? AND device = ?').bind(now, name, version, code, device).run();
    if (allowBind) await logEvent(env, code, device, 'reactivate', ip);
  }
  const s = await getSettings(env);
  const tier = TIERS.includes(row.tier) ? row.tier : 'pro';
  const features = tiersOf(s)[tier];
  const mv = isVer(s.min_version) ? s.min_version : '';
  const expires = row.expires_at || 0;
  await recordUsage(env, code, device, version, b.usage, b.stats !== false);
  const ref = await refInfo(env, row, s);
  const token = await sign(env, { v: 1, c: code, d: device, p: row.plan, k: tier, f: features, mv, e: expires, t: now });
  return { ok: true, token, plan: row.plan, tier, features, minVersion: mv, expires, now, ref, referral };
}

// ---------- إحصائيات الاستخدام (التوكنز والميزات، تجي ويه التحقق الدوري) ----------
async function recordUsage(env, code, device, version, u, share) {
  const day = dayKey();
  const n = (v) => Math.max(0, Math.min(1e10, Math.round(+v || 0)));
  const add = share && u && typeof u === 'object' ? u : {};
  const row = await env.DB.prepare('SELECT features FROM usage_daily WHERE day = ? AND device = ?').bind(day, device).first();
  let feats = {};
  try {
    feats = JSON.parse((row && row.features) || '{}');
  } catch {}
  for (const [k, v] of Object.entries(add.features || {})) if (/^[a-z0-9_:-]{1,30}$/i.test(k)) feats[k] = (feats[k] || 0) + n(v);
  await env.DB.prepare(
    `INSERT INTO usage_daily (day, device, code, version, tin, tout, cr, cw, cost, msgs, features, pings, last_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
     ON CONFLICT(day, device) DO UPDATE SET code = excluded.code, version = excluded.version, tin = tin + excluded.tin, tout = tout + excluded.tout,
     cr = cr + excluded.cr, cw = cw + excluded.cw, cost = cost + excluded.cost, msgs = msgs + excluded.msgs, features = excluded.features, pings = pings + 1,
     last_at = CASE WHEN excluded.msgs > 0 OR excluded.tout > 0 THEN excluded.last_at ELSE last_at END`,
  )
    .bind(day, device, code, version, n(add.tin), n(add.tout), n(add.cr), n(add.cw), Math.max(0, Math.min(1e6, +add.cost || 0)), n(add.msgs), JSON.stringify(feats), n(add.msgs) || n(add.tout) ? Date.now() : 0)
    .run();
}

// ---------- الاستهلاك المباشر (1.2) ----------
// البرنامج يرسل استهلاك Claude بعد كل دور (بأقصى حد مرة بالدقيقة)، بدون انتظار التحقق الدوري
async function liveUsage(req, env) {
  const b = await body(req);
  const code = normCode(b.code);
  const device = String(b.device || '');
  if (!code || !/^[a-f0-9]{16,64}$/.test(device)) throw new HttpError(400, 'bad_request');
  const dev = await env.DB.prepare('SELECT d.device FROM devices d JOIN codes c ON c.code = d.code WHERE d.code = ? AND d.device = ? AND c.status != ?').bind(code, device, 'revoked').first();
  if (!dev) throw new HttpError(403, 'unknown_device');
  // 1.3: أقل نسخة مسموحة ترجع ويه كل رد، فالتحديث الإجباري يوصل للبرنامج وهو شغال
  const s = await getSettings(env);
  const minVersion = isVer(s.min_version) ? s.min_version : '';
  if (b.stats === false || !b.usage || typeof b.usage !== 'object') return { ok: true, skipped: true, minVersion };
  await recordUsage(env, code, device, clip(b.version, 20), b.usage, true);
  return { ok: true, minVersion };
}

// ---------- الإحالة ----------
async function refInfo(env, row, s) {
  if (s.ref_enabled !== '1') return null;
  let ref = row.ref;
  if (!ref) {
    for (let i = 0; i < 5 && !ref; i++) {
      const r = newRef();
      const res = await env.DB.prepare('UPDATE codes SET ref = ? WHERE code = ? AND ref IS NULL AND NOT EXISTS (SELECT 1 FROM codes WHERE ref = ?)').bind(r, row.code, r).run();
      if (res.meta && res.meta.changes) ref = r;
    }
    if (!ref) ref = (await env.DB.prepare('SELECT ref FROM codes WHERE code = ?').bind(row.code).first()).ref;
  }
  const st = await env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(days_referrer), 0) AS d FROM referrals WHERE referrer = ?').bind(row.code).first();
  return { code: ref, count: st.n, days: st.d, give: +s.ref_days_friend || 0, get: +s.ref_days_referrer || 0 };
}
// أول تفعيل لكود جديد ويه كود دعوة: الصديق ياخذ أيام، وصاحب الدعوة ياخذ أيام
async function applyReferral(env, row, refRaw, now) {
  const s = await getSettings(env);
  if (s.ref_enabled !== '1' || row.referred_by) return null;
  const ref = normRef(refRaw);
  const owner = ref && (await env.DB.prepare('SELECT * FROM codes WHERE ref = ?').bind(ref).first());
  if (!owner || owner.code === row.code || owner.status === 'revoked') return { applied: false };
  const df = int(s.ref_days_friend, 0, 3650, 7);
  const dr = int(s.ref_days_referrer, 0, 3650, 7);
  if (df && row.days > 0) row.days += df;
  await env.DB.prepare('UPDATE codes SET referred_by = ?, days = ? WHERE code = ?').bind(ref, row.days, row.code).run();
  if (dr) {
    if (owner.activated_at && owner.expires_at) await env.DB.prepare('UPDATE codes SET expires_at = ? WHERE code = ?').bind(Math.max(owner.expires_at, now) + dr * DAY, owner.code).run();
    else if (!owner.activated_at && owner.days > 0) await env.DB.prepare('UPDATE codes SET days = days + ? WHERE code = ?').bind(dr, owner.code).run();
  }
  await env.DB.prepare('INSERT INTO referrals (at, referrer, friend, ref, days_referrer, days_friend) VALUES (?, ?, ?, ?, ?, ?)').bind(now, owner.code, row.code, ref, dr, df).run();
  return { applied: true, days: df };
}
// صفحة رابط الدعوة
async function invitePage(env, raw) {
  const s = await getSettings(env);
  const ref = normRef(raw);
  const owner = ref && s.ref_enabled === '1' && (await env.DB.prepare('SELECT code FROM codes WHERE ref = ?').bind(ref).first());
  const e = (t) => String(t || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const contact = e(s.contact).replace(/(https:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, '<br>');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>دعوة لـ TinyStudio</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:radial-gradient(900px 500px at 50% -10%,rgba(10,132,255,.25),transparent 70%),#111113;color:#f2f2f7;font-family:"Segoe UI","IBM Plex Sans Arabic",Tahoma,sans-serif;padding:20px}
.c{max-width:440px;width:100%;background:#1c1c1e;border:1px solid #2c2c2e;border-radius:20px;padding:30px 26px;text-align:center;box-shadow:0 30px 80px rgba(0,0,0,.5)}
.m{width:64px;height:64px;border-radius:16px;margin:0 auto 14px;background:linear-gradient(145deg,#409cff,#0a6cff);display:grid;place-items:center;font:800 22px "Segoe UI";color:#fff}
h1{font-size:22px;margin:0 0 8px}p{color:#c7c7cc;line-height:1.8;margin:8px 0}.code{display:inline-block;margin:14px 0 6px;padding:12px 20px;border-radius:12px;background:#2c2c2e;font:700 24px Consolas,monospace;letter-spacing:2px;color:#409cff;direction:ltr}
a.b{display:inline-block;margin-top:16px;padding:12px 26px;border-radius:12px;background:#0a84ff;color:#fff;text-decoration:none;font-weight:700}a{color:#409cff}.k{margin-top:18px;padding:14px;border-radius:12px;background:#232325;font-size:14px}</style></head>
<body><div class="c"><div class="m">TS</div>${owner ? `<h1>صديقك دعاك لـ TinyStudio</h1><p>استوديو مونتاج عربي يبني حلقاتك بالذكاء الاصطناعي. لما تفعّل اشتراكك اكتب كود الدعوة هذا، وتاخذ <b>${+s.ref_days_friend || 0} أيام هدية</b>:</p><div class="code">${ref}</div>` : `<h1>TinyStudio</h1><p>رابط الدعوة هذا ما يشتغل.</p>`}
<div><a class="b" href="${e(s.download)}">تحميل البرنامج</a></div>${contact ? `<div class="k"><b>للاشتراك:</b><br>${contact}</div>` : ''}</div></body></html>`;
}

// ---------- مكتبة الصوتيات المجانية (Openverse: Jamendo وFreesound وغيرها، رخص تسمح بالاستخدام التجاري والتعديل) ----------
async function audioSearch(req, env, url) {
  const ip = ipOf(req);
  if (await tooMany(env, ip, 'audio', 240, 3600e3)) throw new HttpError(429, 'too_many');
  const q = clip(url.searchParams.get('q'), 80).trim();
  const type = url.searchParams.get('type') === 'sfx' ? 'sfx' : 'music';
  const page = int(url.searchParams.get('page'), 1, 20, 1);
  const params = new URLSearchParams({ page_size: '20', page: String(page), mature: 'false' });
  if (q) params.set('q', q);
  if (type === 'sfx') params.set('source', 'freesound'), params.set('license', 'cc0,by');
  else params.set('category', 'music'), params.set('license', 'cc0,by,by-sa,pdm');
  const api = 'https://api.openverse.org/v1/audio/?' + params;
  const cache = caches.default;
  const key = new Request(api);
  let res = await cache.match(key);
  if (!res) {
    await logEvent(env, null, null, 'audio', ip);
    const r = await fetch(api, { headers: { 'user-agent': 'TinyStudio/1.0 (https://github.com/Zi27t/tinystudio-releases)' } });
    if (!r.ok) throw new HttpError(502, 'audio_source');
    const j = await r.json();
    const out = {
      total: j.result_count || 0,
      pages: j.page_count || 0,
      results: (j.results || []).map((x) => ({ id: x.id, title: clip(x.title, 120), creator: clip(x.creator, 80), license: x.license, version: x.license_version, duration: x.duration || 0, url: x.url, page: x.foreign_landing_url, provider: x.provider, attribution: clip(x.attribution, 300) })).filter((x) => /^https:\/\//.test(x.url || '')),
    };
    res = new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=86400' } });
    await cache.put(key, res.clone());
  }
  return new Response(res.body, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}

async function deactivate(req, env) {
  const ip = ipOf(req);
  const b = await body(req);
  const code = normCode(b.code);
  const device = String(b.device || '').toLowerCase();
  if (!code || !/^[a-f0-9]{16,64}$/.test(device)) throw new HttpError(400, 'bad_request');
  const r = await env.DB.prepare('DELETE FROM devices WHERE code = ? AND device = ?').bind(code, device).run();
  if (r.meta && r.meta.changes) await logEvent(env, code, device, 'deactivate', ip);
  return { ok: true };
}

// تقرير خطأ من البرنامج (بموافقة المستخدم)
async function report(req, env) {
  const ip = ipOf(req);
  const b = await body(req, 40000);
  const device = String(b.device || '').toLowerCase();
  if (!/^[a-f0-9]{16,64}$/.test(device)) throw new HttpError(400, 'bad_device');
  if (await tooMany(env, ip, 'report', 30, 3600e3)) throw new HttpError(429, 'too_many');
  const code = normCode(b.code);
  await env.DB.prepare('INSERT INTO reports (at, code, device, name, version, kind, message, stack, ctx, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(Date.now(), code, device, clip(b.name, 80), clip(b.version, 20), clip(b.kind, 30), clip(b.message, 500), clip(b.stack, 4000), clip(b.ctx, 2000), ip)
    .run();
  await logEvent(env, code, device, 'report', ip);
  return { ok: true };
}

// ---------- النسخة الاحتياطية ----------
async function snapshot(env) {
  const all = async (sql) => (await env.DB.prepare(sql).all()).results || [];
  const safe = (sql) => all(sql).catch(() => []);
  const [codes, devices, sales, settings, leads, downloads] = await Promise.all([all('SELECT * FROM codes'), all('SELECT * FROM devices'), all('SELECT * FROM sales'), all('SELECT * FROM settings'), safe('SELECT * FROM leads'), safe('SELECT * FROM downloads_daily')]);
  return { app: 'tinystudio-license', v: 3, at: Date.now(), codes, devices, sales, settings, leads, downloads };
}
// تنظيف دوري (مثل ما مكتوب بسياسة الخصوصية): السجل والتقارير بعد 6 أشهر، والإحصائيات اليومية بعد 400 يوم
async function prune(env) {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM log WHERE at < ?').bind(now - 180 * 86400e3),
    env.DB.prepare('DELETE FROM reports WHERE at < ?').bind(now - 180 * 86400e3),
    env.DB.prepare('DELETE FROM usage_daily WHERE day < ?').bind(dayKey(now - 400 * 86400e3)),
  ]);
}
async function makeBackup(env) {
  if (!env.BACKUPS) return null;
  const snap = await snapshot(env);
  const key = 'backup-' + new Date(snap.at + 3 * 3600e3).toISOString().slice(0, 10);
  await env.BACKUPS.put(key, JSON.stringify(snap), { metadata: { at: snap.at, codes: snap.codes.length, sales: snap.sales.length } });
  // نخلي آخر 30 نسخة
  const list = await env.BACKUPS.list({ prefix: 'backup-' });
  const keys = list.keys.map((k) => k.name).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 30))) await env.BACKUPS.delete(k);
  return key;
}

// ---------- الداشبورد ----------
let macKey = null;
let macFor = '';
async function adminKey(env) {
  const seed = env.ADMIN_PASSWORD + '|' + (env.SIGNING_KEY || '');
  if (!macKey || macFor !== seed) {
    const raw = await crypto.subtle.digest('SHA-256', enc.encode('tinystudio-admin|' + seed));
    macKey = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    macFor = seed;
  }
  return macKey;
}
async function sameSecret(a, b) {
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  if (crypto.subtle.timingSafeEqual) return crypto.subtle.timingSafeEqual(x, y);
  const u = new Uint8Array(x);
  const v = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < u.length; i++) d |= u[i] ^ v[i];
  return d === 0;
}
async function makeSession(env) {
  const data = enc.encode(JSON.stringify({ exp: Date.now() + 14 * DAY }));
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', await adminKey(env), data));
  return b64u(data) + '.' + b64u(mac);
}
async function checkSession(req, env) {
  const m = /^Bearer (.+)$/.exec(req.headers.get('authorization') || '');
  if (!m || !env.ADMIN_PASSWORD) return false;
  const [d, s] = m[1].split('.');
  if (!d || !s) return false;
  try {
    const data = unb64(d);
    const ok = await crypto.subtle.verify('HMAC', await adminKey(env), unb64(s), data);
    return ok && JSON.parse(new TextDecoder().decode(data)).exp > Date.now();
  } catch {
    return false;
  }
}
// شهر بتوقيت بغداد (UTC+3)
const MONTH_SQL = "strftime('%Y-%m', at / 1000 + 10800, 'unixepoch')";

async function admin(req, env, route, url) {
  const ip = ipOf(req);
  if (route === 'login' && req.method === 'POST') {
    if (!env.ADMIN_PASSWORD) throw new HttpError(503, 'not_configured');
    if (await tooMany(env, ip, 'admin_fail', 8, 15 * 60e3)) throw new HttpError(429, 'too_many');
    const b = await body(req);
    if (!(await sameSecret(String(b.password || ''), env.ADMIN_PASSWORD))) {
      await logEvent(env, null, null, 'admin_fail', ip);
      throw new HttpError(401, 'wrong_password');
    }
    await logEvent(env, null, null, 'admin_login', ip);
    return { ok: true, session: await makeSession(env) };
  }
  if (!(await checkSession(req, env))) throw new HttpError(401, 'login_required');
  const now = Date.now();
  const q1 = (sql, ...a) => env.DB.prepare(sql).bind(...a).first();
  const qa = async (sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results || [];

  if (route === 'stats' && req.method === 'GET') {
    const month = new Date(now + 3 * 3600e3).toISOString().slice(0, 7);
    const [all, revoked, unused, expired, devices, recent, soon, rev, reports, leads] = await Promise.all([
      q1('SELECT COUNT(*) AS n FROM codes'),
      q1("SELECT COUNT(*) AS n FROM codes WHERE status = 'revoked'"),
      q1("SELECT COUNT(*) AS n FROM codes WHERE status != 'revoked' AND activated_at IS NULL"),
      q1("SELECT COUNT(*) AS n FROM codes WHERE status != 'revoked' AND expires_at IS NOT NULL AND expires_at <= ?", now),
      q1('SELECT COUNT(*) AS n FROM devices'),
      q1('SELECT COUNT(*) AS n FROM devices WHERE last_seen > ?', now - 7 * DAY),
      q1("SELECT COUNT(*) AS n FROM codes WHERE status != 'revoked' AND expires_at IS NOT NULL AND expires_at > ? AND expires_at <= ?", now, now + 7 * DAY),
      q1(`SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS n FROM sales WHERE ${MONTH_SQL} = ?`, month),
      q1('SELECT COUNT(*) AS n FROM reports WHERE seen = 0'),
      q1("SELECT COUNT(*) AS n FROM leads WHERE status = 'new'").catch(() => ({ n: 0 })),
    ]);
    return {
      codes: all.n,
      revoked: revoked.n,
      unused: unused.n,
      expired: expired.n,
      active: all.n - revoked.n - unused.n - expired.n,
      devices: devices.n,
      recent: recent.n,
      soon: soon.n,
      revenueMonth: rev.total,
      salesMonth: rev.n,
      reports: reports.n,
      leadsNew: leads.n,
    };
  }

  if (route === 'codes' && req.method === 'GET') {
    const filter = url.searchParams.get('filter') || 'all';
    const term = clip(url.searchParams.get('q'), 60).trim();
    const where = [];
    const args = [];
    if (filter === 'revoked') where.push("c.status = 'revoked'");
    if (filter === 'unused') where.push("c.status != 'revoked' AND c.activated_at IS NULL");
    if (filter === 'expired') where.push("c.status != 'revoked' AND c.expires_at IS NOT NULL AND c.expires_at <= ?"), args.push(now);
    if (filter === 'active') where.push("c.status != 'revoked' AND c.activated_at IS NOT NULL AND (c.expires_at IS NULL OR c.expires_at > ?)"), args.push(now);
    if (filter === 'soon') where.push("c.status != 'revoked' AND c.expires_at IS NOT NULL AND c.expires_at > ? AND c.expires_at <= ?"), args.push(now, now + 7 * DAY);
    if (filter === 'basic' || filter === 'pro') where.push('c.tier = ?'), args.push(filter);
    if (term) {
      where.push('(c.code LIKE ? OR c.note LIKE ? OR c.code IN (SELECT code FROM devices WHERE name LIKE ?))');
      const like = '%' + term.replace(/[%_]/g, '') + '%';
      args.push(like.toUpperCase(), like, like);
    }
    const sql = `SELECT c.*, (SELECT COUNT(*) FROM devices d WHERE d.code = c.code) AS used, (SELECT MAX(last_seen) FROM devices d WHERE d.code = c.code) AS last_seen,
      (SELECT COALESCE(SUM(amount), 0) FROM sales s WHERE s.code = c.code) AS paid
      FROM codes c ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY c.created_at DESC LIMIT 500`;
    const rows = await qa(sql, ...args);
    return { now, codes: rows.map((r) => ({ ...r, state: statusOf(r, now) })) };
  }

  if (route === 'codes' && req.method === 'POST') {
    const b = await body(req);
    const count = int(b.count, 1, 100, 1);
    const days = int(b.days, 0, 36500, 0);
    const maxDevices = int(b.max_devices, 1, 20, 1);
    const tier = TIERS.includes(b.tier) ? b.tier : 'pro';
    const price = int(b.price, 0, 1e9, 0);
    const pay = PAYS.includes(b.pay) ? b.pay : price ? 'other' : '';
    const plan = clip(b.plan || (days ? days + ' يوم' : 'مدى الحياة'), 40);
    const note = clip(b.note, 200);
    const made = [];
    const stmt = env.DB.prepare('INSERT OR IGNORE INTO codes (code, plan, days, max_devices, note, status, created_at, tier, price, pay) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    while (made.length < count) {
      const batch = [];
      for (let i = made.length; i < count; i++) batch.push(newCode());
      const res = await env.DB.batch(batch.map((c) => stmt.bind(c, plan, days, maxDevices, note, 'active', now, tier, price, pay)));
      res.forEach((r, i) => r.meta && r.meta.changes && made.push(batch[i]));
    }
    // كل كود مدفوع ينحسب بيعة
    if (price > 0 || pay) {
      const s = env.DB.prepare('INSERT INTO sales (at, code, amount, pay, kind, note) VALUES (?, ?, ?, ?, ?, ?)');
      await env.DB.batch(made.map((c) => s.bind(now, c, price, pay, 'new', note)));
    }
    let referral = null;
    if (made.length === 1 && b.ref) {
      const row = await q1('SELECT * FROM codes WHERE code = ?', made[0]);
      referral = await applyReferral(env, row, b.ref, now);
    }
    await logEvent(env, made.length === 1 ? made[0] : null, null, 'create:' + made.length, ip);
    return { ok: true, codes: made, plan, days, max_devices: maxDevices, tier, price, pay, referral };
  }

  if (route === 'code' && req.method === 'GET') {
    const code = normCode(url.searchParams.get('code'));
    const row = code && (await q1('SELECT * FROM codes WHERE code = ?', code));
    if (!row) throw new HttpError(404, 'bad_code');
    const [devices, log, sales] = await Promise.all([
      qa('SELECT device, name, version, first_seen, last_seen FROM devices WHERE code = ? ORDER BY first_seen', code),
      qa('SELECT at, event, device, ip FROM log WHERE code = ? ORDER BY at DESC LIMIT 40', code),
      qa('SELECT at, amount, pay, kind, note FROM sales WHERE code = ? ORDER BY at DESC', code),
    ]);
    return { now, code: { ...row, state: statusOf(row, now) }, devices, log, sales };
  }

  if (route === 'code' && req.method === 'POST') {
    const b = await body(req);
    const code = normCode(b.code);
    const row = code && (await q1('SELECT * FROM codes WHERE code = ?', code));
    if (!row) throw new HttpError(404, 'bad_code');
    const run = (sql, ...a) => env.DB.prepare(sql).bind(...a).run();
    const sale = async (kind) => {
      const price = int(b.price, 0, 1e9, 0);
      const pay = PAYS.includes(b.pay) ? b.pay : price ? 'other' : '';
      if (price > 0 || pay) await run('INSERT INTO sales (at, code, amount, pay, kind, note) VALUES (?, ?, ?, ?, ?, ?)', now, code, price, pay, kind, clip(b.saleNote || row.note, 200));
    };
    switch (b.action) {
      case 'revoke':
        await run("UPDATE codes SET status = 'revoked' WHERE code = ?", code);
        break;
      case 'restore':
        await run("UPDATE codes SET status = 'active' WHERE code = ?", code);
        break;
      case 'extend': {
        const days = int(b.days, 1, 36500, 30);
        if (!row.activated_at) await run('UPDATE codes SET days = days + ? WHERE code = ? AND days > 0', days, code);
        else if (row.expires_at) await run('UPDATE codes SET expires_at = ? WHERE code = ?', Math.max(row.expires_at, now) + days * DAY, code);
        await sale('renew');
        break;
      }
      case 'lifetime':
        await run("UPDATE codes SET days = 0, expires_at = NULL, plan = 'مدى الحياة' WHERE code = ?", code);
        await sale('renew');
        break;
      case 'tier':
        if (!TIERS.includes(b.tier)) throw new HttpError(400, 'bad_tier');
        await run('UPDATE codes SET tier = ? WHERE code = ?', b.tier, code);
        await sale('upgrade');
        break;
      case 'note':
        await run('UPDATE codes SET note = ? WHERE code = ?', clip(b.note, 200), code);
        break;
      case 'devices':
        await run('UPDATE codes SET max_devices = ? WHERE code = ?', int(b.max_devices, 1, 20, 1), code);
        break;
      case 'remove_device':
        await run('DELETE FROM devices WHERE code = ? AND device = ?', code, String(b.device || ''));
        break;
      case 'delete':
        await env.DB.batch([env.DB.prepare('DELETE FROM devices WHERE code = ?').bind(code), env.DB.prepare('DELETE FROM codes WHERE code = ?').bind(code)]);
        break;
      default:
        throw new HttpError(400, 'bad_action');
    }
    await logEvent(env, code, b.device || null, 'admin:' + b.action, ip);
    return { ok: true };
  }

  // ---------- المبيعات ----------
  if (route === 'sales' && req.method === 'GET') {
    const months = await qa(`SELECT ${MONTH_SQL} AS month, COALESCE(SUM(amount), 0) AS total, COUNT(*) AS n FROM sales GROUP BY month ORDER BY month DESC LIMIT 12`);
    const month = new Date(now + 3 * 3600e3).toISOString().slice(0, 7);
    const byPay = await qa(`SELECT pay, COALESCE(SUM(amount), 0) AS total, COUNT(*) AS n FROM sales WHERE ${MONTH_SQL} = ? GROUP BY pay ORDER BY total DESC`, month);
    const byTier = await qa("SELECT c.tier AS tier, COUNT(*) AS n FROM codes c WHERE c.status != 'revoked' AND c.activated_at IS NOT NULL AND (c.expires_at IS NULL OR c.expires_at > ?) GROUP BY c.tier", now);
    const recent = await qa('SELECT s.*, c.note AS customer, c.tier AS tier, c.plan AS plan FROM sales s LEFT JOIN codes c ON c.code = s.code ORDER BY s.at DESC LIMIT 200');
    return { now, month, months, byPay, byTier, recent };
  }
  if (route === 'sale' && req.method === 'POST') {
    const b = await body(req);
    if (b.action === 'delete') await env.DB.prepare('DELETE FROM sales WHERE id = ?').bind(int(b.id, 0, 1e12)).run();
    else throw new HttpError(400, 'bad_action');
    return { ok: true };
  }
  // منو ينتهي قريب (أو انتهى قبل أيام) حتى تذكّره
  if (route === 'expiring' && req.method === 'GET') {
    const days = int(url.searchParams.get('days'), 1, 60, 7);
    const rows = await qa(
      `SELECT c.*, (SELECT MAX(last_seen) FROM devices d WHERE d.code = c.code) AS last_seen FROM codes c
       WHERE c.status != 'revoked' AND c.expires_at IS NOT NULL AND c.expires_at > ? AND c.expires_at <= ? ORDER BY c.expires_at ASC LIMIT 200`,
      now - 7 * DAY,
      now + days * DAY,
    );
    return { now, codes: rows.map((r) => ({ ...r, state: statusOf(r, now) })) };
  }

  // ---------- تقارير الأخطاء ----------
  if (route === 'reports' && req.method === 'GET') {
    const rows = await qa('SELECT r.*, c.note AS customer FROM reports r LEFT JOIN codes c ON c.code = r.code ORDER BY r.at DESC LIMIT 200');
    return { now, reports: rows };
  }
  if (route === 'reports' && req.method === 'POST') {
    const b = await body(req);
    if (b.action === 'seen') await env.DB.prepare('UPDATE reports SET seen = 1 WHERE seen = 0').run();
    else if (b.action === 'delete') await env.DB.prepare('DELETE FROM reports WHERE id = ?').bind(int(b.id, 0, 1e12)).run();
    else if (b.action === 'clear') await env.DB.prepare('DELETE FROM reports').run();
    else throw new HttpError(400, 'bad_action');
    return { ok: true };
  }

  // ---------- النسخ الاحتياطية ----------
  if (route === 'backups' && req.method === 'GET') {
    if (!env.BACKUPS) return { enabled: false, backups: [] };
    const list = await env.BACKUPS.list({ prefix: 'backup-' });
    return { enabled: true, backups: list.keys.map((k) => ({ key: k.name, ...(k.metadata || {}) })).sort((a, b) => (a.key < b.key ? 1 : -1)) };
  }
  if (route === 'backups' && req.method === 'POST') {
    const key = await makeBackup(env);
    if (!key) throw new HttpError(503, 'no_backup_store');
    return { ok: true, key };
  }
  if (route === 'backup' && req.method === 'GET') {
    const key = url.searchParams.get('key');
    let text;
    if (key === 'now') text = JSON.stringify(await snapshot(env));
    else {
      if (!env.BACKUPS || !/^backup-\d{4}-\d{2}-\d{2}$/.test(key || '')) throw new HttpError(404, 'not_found');
      text = await env.BACKUPS.get(key);
      if (!text) throw new HttpError(404, 'not_found');
    }
    const name = (key === 'now' ? 'tinystudio-' + new Date(now + 3 * 3600e3).toISOString().slice(0, 10) : 'tinystudio-' + key) + '.json';
    return new Response(text, { headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="${name}"`, 'cache-control': 'no-store' } });
  }

  // ---------- الإعدادات ----------
  if (route === 'settings' && req.method === 'GET') return { ...(await getSettings(env)), features: FEATURES };
  if (route === 'settings' && req.method === 'POST') {
    const b = await body(req);
    if (typeof b.tiers === 'string') {
      let basic = [];
      try {
        basic = (JSON.parse(b.tiers).basic || []).filter((f) => FEATURES.includes(f));
      } catch {
        throw new HttpError(400, 'bad_tiers');
      }
      b.tiers = JSON.stringify({ basic });
    }
    if (typeof b.min_version === 'string' && b.min_version && !isVer(b.min_version)) throw new HttpError(400, 'bad_version');
    const stmts = Object.keys(DEFAULT_SETTINGS)
      .filter((k) => typeof b[k] === 'string')
      .map((k) => env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, clip(b[k], 2000)));
    if (stmts.length) await env.DB.batch(stmts);
    return { ...(await getSettings(env)), features: FEATURES };
  }

  // ---------- الموقع wadih.pro ----------
  if (route === 'site' && req.method === 'GET') {
    const utc = (t) => new Date(t).toISOString().slice(0, 10);
    const [dl, act, tot, today, ver, leadsNew] = await Promise.all([
      qa('SELECT day, SUM(n) AS n FROM downloads_daily WHERE day >= ? GROUP BY day', utc(now - 29 * DAY)),
      qa("SELECT strftime('%Y-%m-%d', activated_at / 1000, 'unixepoch') AS day, COUNT(*) AS n FROM codes WHERE activated_at >= ? GROUP BY day", now - 30 * DAY),
      q1('SELECT COALESCE(SUM(n), 0) AS n FROM downloads_daily'),
      q1('SELECT COALESCE(SUM(n), 0) AS n FROM downloads_daily WHERE day = ?', utc(now)),
      qa('SELECT version, SUM(n) AS n FROM downloads_daily GROUP BY version ORDER BY n DESC LIMIT 8'),
      q1("SELECT COUNT(*) AS n FROM leads WHERE status = 'new'"),
    ]);
    return { now, downloads: dl, activations: act, total: tot.n, today: today.n, versions: ver, leadsNew: leadsNew.n };
  }
  if (route === 'leads' && req.method === 'GET') {
    const rows = await qa("SELECT id, at, name, contact, tier, plan, currency, note, country, status FROM leads ORDER BY CASE status WHEN 'new' THEN 0 ELSE 1 END, at DESC LIMIT 300");
    return { now, leads: rows };
  }
  if (route === 'leads' && req.method === 'POST') {
    const b = await body(req);
    const id = Number(b.id) || 0;
    if (b.action === 'delete') await env.DB.prepare('DELETE FROM leads WHERE id = ?').bind(id).run();
    else if (b.action === 'done' || b.action === 'new') await env.DB.prepare('UPDATE leads SET status = ? WHERE id = ?').bind(b.action, id).run();
    else throw new HttpError(400, 'bad_action');
    return { ok: true };
  }
  if (route === 'showcase' && req.method === 'GET') {
    const s = await getSettings(env);
    return { items: showcaseOf(s) };
  }
  if (route === 'showcase' && req.method === 'POST') {
    const b = await body(req);
    let items = showcaseOf(await getSettings(env));
    if (b.action === 'add') {
      const url = clip(b.url, 300);
      const id = ytId(url);
      if (!id) throw new HttpError(400, 'bad_video');
      if (items.some((x) => x.id === id)) throw new HttpError(409, 'exists');
      const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id)).catch(() => null);
      if (!r || !r.ok) throw new HttpError(400, 'video_unavailable');
      const meta = await r.json().catch(() => ({}));
      const kind = /\/shorts\//.test(url) || b.kind === 'short' ? 'short' : 'video';
      items = [{ id, kind, title: clip(meta.title || '', 140) }, ...items].slice(0, 40);
    } else if (b.action === 'remove') items = items.filter((x) => x.id !== b.id);
    else if (b.action === 'move') {
      const i = items.findIndex((x) => x.id === b.id);
      const j = i + (b.dir === 'up' ? -1 : 1);
      if (i >= 0 && j >= 0 && j < items.length) [items[i], items[j]] = [items[j], items[i]];
    } else throw new HttpError(400, 'bad_action');
    await env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind('showcase', JSON.stringify(items)).run();
    return { items };
  }

  if (route === 'log' && req.method === 'GET') {
    const rows = await qa("SELECT at, code, device, event, ip FROM log WHERE event NOT IN ('admin_login', 'report', 'audio') ORDER BY at DESC LIMIT 150");
    return { now, log: rows };
  }

  // ---------- إحصائيات الاستخدام ----------
  if (route === 'live' && req.method === 'GET') {
    const today = dayKey(now);
    const rows = await qa(
      `SELECT u.code AS code, c.note AS note, c.tier AS tier, u.version AS version, u.tin + u.tout + u.cr + u.cw AS tokens, u.tout AS output, u.cost AS cost, u.msgs AS msgs, u.last_at AS last_at
       FROM usage_daily u LEFT JOIN codes c ON c.code = u.code WHERE u.day = ? AND u.last_at > 0 ORDER BY u.last_at DESC LIMIT 60`,
      today,
    );
    const active = rows.filter((r) => now - r.last_at < 5 * 60e3).length;
    const tokens = rows.reduce((s, r) => s + (r.tokens || 0), 0);
    return { now, active, tokens, rows };
  }
  if (route === 'insights' && req.method === 'GET') {
    const d30 = dayKey(now - 29 * DAY);
    const d7 = dayKey(now - 6 * DAY);
    const today = dayKey(now);
    const [dau, versions, featRows, top, tot] = await Promise.all([
      qa('SELECT day, COUNT(DISTINCT device) AS n FROM usage_daily WHERE day >= ? GROUP BY day ORDER BY day', d30),
      qa('SELECT u.version AS version, COUNT(*) AS n FROM usage_daily u JOIN (SELECT device, MAX(day) AS d FROM usage_daily WHERE day >= ? GROUP BY device) m ON u.device = m.device AND u.day = m.d GROUP BY u.version ORDER BY n DESC', d7),
      qa('SELECT features FROM usage_daily WHERE day >= ?', d30),
      qa(`SELECT u.code AS code, c.note AS note, c.tier AS tier, SUM(u.tin + u.tout + u.cr + u.cw) AS tokens, SUM(u.tout) AS output, SUM(u.cost) AS cost, SUM(u.msgs) AS msgs, COUNT(DISTINCT u.day) AS days
          FROM usage_daily u LEFT JOIN codes c ON c.code = u.code WHERE u.day >= ? AND u.code IS NOT NULL GROUP BY u.code ORDER BY tokens DESC LIMIT 20`, d30),
      q1('SELECT COUNT(DISTINCT CASE WHEN day = ? THEN device END) AS today, COUNT(DISTINCT CASE WHEN day >= ? THEN device END) AS week, COUNT(DISTINCT device) AS month, COALESCE(SUM(tin + tout + cr + cw), 0) AS tokens FROM usage_daily WHERE day >= ?', today, d7, d30),
    ]);
    const features = {};
    for (const r of featRows) {
      try {
        for (const [k, v] of Object.entries(JSON.parse(r.features || '{}'))) features[k] = (features[k] || 0) + v;
      } catch {}
    }
    return { now, dau, versions, features: Object.entries(features).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })), top, totals: tot };
  }
  if (route === 'referrals' && req.method === 'GET') {
    const list = await qa('SELECT r.*, a.note AS referrer_note, b.note AS friend_note FROM referrals r LEFT JOIN codes a ON a.code = r.referrer LEFT JOIN codes b ON b.code = r.friend ORDER BY r.at DESC LIMIT 200');
    const top = await qa('SELECT r.referrer AS code, c.note AS note, c.ref AS ref, COUNT(*) AS n, SUM(r.days_referrer) AS days FROM referrals r LEFT JOIN codes c ON c.code = r.referrer GROUP BY r.referrer ORDER BY n DESC LIMIT 20');
    return { now, list, top };
  }

  throw new HttpError(404, 'not_found');
}


