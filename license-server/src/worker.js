// سيرفر اشتراكات TinyStudio على Cloudflare Workers + D1
// - البرنامج: /api/activate (تفعيل كود على جهاز)، /api/check (تحقق دوري)، /api/deactivate، /api/info
// - الداشبورد: / (صفحة) و /admin/api/* (محمية بكلمة سر)
// كل رد ناجح للبرنامج يجي ويه «توكن» موقّع بمفتاح Ed25519 خاص (SIGNING_KEY) والبرنامج يتحقق منه بالمفتاح العام
import ADMIN_HTML from './admin.html';

const DAY = 86400000;
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // بدون I O 0 1 حتى ما تنلخبط
const DEFAULT_SETTINGS = {
  contact: '',
  download: 'https://github.com/Zi27t/tinystudio-releases/releases/latest',
  template: 'كود اشتراك TinyStudio:\n{code}\n\nالمدة: {plan}\nعدد الأجهزة: {devices}\n\nالتحميل: {download}\nبعد التثبيت افتح البرنامج والصق الكود.',
  // إعلان يطلع داخل البرنامج لكل المشتركين: JSON {id, text, link} أو فارغ
  announce: '',
};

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
      if (p === '/api/deactivate' && req.method === 'POST') return json(await deactivate(req, env));
      if (p.startsWith('/admin/api/')) return json(await admin(req, env, p.slice('/admin/api/'.length), url));
      return json({ error: 'not_found' }, 404);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.code, ...e.extra }, e.status);
      console.error(e && e.stack ? e.stack : e);
      return json({ error: 'server_error' }, 500);
    }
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
async function body(req) {
  try {
    const t = await req.text();
    if (t.length > 20000) throw 0;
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
function announceOf(s) {
  try {
    const a = JSON.parse(s.announce || 'null');
    if (a && a.text) return { id: String(a.id || ''), text: clip(a.text, 600), link: /^https:\/\//.test(a.link || '') ? clip(a.link, 500) : '' };
  } catch {}
  return null;
}
async function publicInfo(env) {
  const s = await getSettings(env);
  return { contact: s.contact, download: s.download, announce: announceOf(s) };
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
  const dev = await env.DB.prepare('SELECT device FROM devices WHERE code = ? AND device = ?').bind(code, device).first();
  if (!dev) {
    if (!allowBind) throw new HttpError(403, 'device_removed');
    const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM devices WHERE code = ?').bind(code).first()).n;
    if (n >= row.max_devices) {
      await logEvent(env, code, device, 'in_use', ip);
      throw new HttpError(409, 'in_use');
    }
    await env.DB.prepare('INSERT INTO devices (code, device, name, version, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?)').bind(code, device, name, version, now, now).run();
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
  const expires = row.expires_at || 0;
  const token = await sign(env, { v: 1, c: code, d: device, p: row.plan, e: expires, t: now });
  return { ok: true, token, plan: row.plan, expires, now };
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

  if (route === 'stats' && req.method === 'GET') {
    const q = (sql, ...a) => env.DB.prepare(sql).bind(...a).first();
    const [all, revoked, unused, expired, devices, recent] = await Promise.all([
      q('SELECT COUNT(*) AS n FROM codes'),
      q("SELECT COUNT(*) AS n FROM codes WHERE status = 'revoked'"),
      q("SELECT COUNT(*) AS n FROM codes WHERE status != 'revoked' AND activated_at IS NULL"),
      q("SELECT COUNT(*) AS n FROM codes WHERE status != 'revoked' AND expires_at IS NOT NULL AND expires_at <= ?", now),
      q('SELECT COUNT(*) AS n FROM devices'),
      q('SELECT COUNT(*) AS n FROM devices WHERE last_seen > ?', now - 7 * DAY),
    ]);
    return {
      codes: all.n,
      revoked: revoked.n,
      unused: unused.n,
      expired: expired.n,
      active: all.n - revoked.n - unused.n - expired.n,
      devices: devices.n,
      recent: recent.n,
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
    if (term) {
      where.push('(c.code LIKE ? OR c.note LIKE ? OR c.code IN (SELECT code FROM devices WHERE name LIKE ?))');
      const like = '%' + term.replace(/[%_]/g, '') + '%';
      args.push(like.toUpperCase(), like, like);
    }
    const sql = `SELECT c.*, (SELECT COUNT(*) FROM devices d WHERE d.code = c.code) AS used, (SELECT MAX(last_seen) FROM devices d WHERE d.code = c.code) AS last_seen
      FROM codes c ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY c.created_at DESC LIMIT 500`;
    const rows = (await env.DB.prepare(sql).bind(...args).all()).results || [];
    return { now, codes: rows.map((r) => ({ ...r, state: statusOf(r, now) })) };
  }

  if (route === 'codes' && req.method === 'POST') {
    const b = await body(req);
    const count = Math.max(1, Math.min(100, Math.floor(+b.count || 1)));
    const days = Math.max(0, Math.min(36500, Math.floor(+b.days || 0)));
    const maxDevices = Math.max(1, Math.min(20, Math.floor(+b.max_devices || 1)));
    const plan = clip(b.plan || (days ? days + ' يوم' : 'مدى الحياة'), 40);
    const note = clip(b.note, 200);
    const made = [];
    const stmt = env.DB.prepare('INSERT OR IGNORE INTO codes (code, plan, days, max_devices, note, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
    while (made.length < count) {
      const batch = [];
      for (let i = made.length; i < count; i++) batch.push(newCode());
      const res = await env.DB.batch(batch.map((c) => stmt.bind(c, plan, days, maxDevices, note, 'active', now)));
      res.forEach((r, i) => r.meta && r.meta.changes && made.push(batch[i]));
    }
    await logEvent(env, made.length === 1 ? made[0] : null, null, 'create:' + made.length, ip);
    return { ok: true, codes: made, plan, days, max_devices: maxDevices };
  }

  if (route === 'code' && req.method === 'GET') {
    const code = normCode(url.searchParams.get('code'));
    const row = code && (await env.DB.prepare('SELECT * FROM codes WHERE code = ?').bind(code).first());
    if (!row) throw new HttpError(404, 'bad_code');
    const devices = (await env.DB.prepare('SELECT device, name, version, first_seen, last_seen FROM devices WHERE code = ? ORDER BY first_seen').bind(code).all()).results || [];
    const log = (await env.DB.prepare('SELECT at, event, device, ip FROM log WHERE code = ? ORDER BY at DESC LIMIT 40').bind(code).all()).results || [];
    return { now, code: { ...row, state: statusOf(row, now) }, devices, log };
  }

  if (route === 'code' && req.method === 'POST') {
    const b = await body(req);
    const code = normCode(b.code);
    const row = code && (await env.DB.prepare('SELECT * FROM codes WHERE code = ?').bind(code).first());
    if (!row) throw new HttpError(404, 'bad_code');
    const run = (sql, ...a) => env.DB.prepare(sql).bind(...a).run();
    switch (b.action) {
      case 'revoke':
        await run("UPDATE codes SET status = 'revoked' WHERE code = ?", code);
        break;
      case 'restore':
        await run("UPDATE codes SET status = 'active' WHERE code = ?", code);
        break;
      case 'extend': {
        const days = Math.max(1, Math.min(36500, Math.floor(+b.days || 0)));
        if (!row.activated_at) await run('UPDATE codes SET days = days + ? WHERE code = ? AND days > 0', days, code);
        else if (row.expires_at) await run('UPDATE codes SET expires_at = ? WHERE code = ?', Math.max(row.expires_at, now) + days * DAY, code);
        break;
      }
      case 'lifetime':
        await run("UPDATE codes SET days = 0, expires_at = NULL, plan = 'مدى الحياة' WHERE code = ?", code);
        break;
      case 'note':
        await run('UPDATE codes SET note = ? WHERE code = ?', clip(b.note, 200), code);
        break;
      case 'devices':
        await run('UPDATE codes SET max_devices = ? WHERE code = ?', Math.max(1, Math.min(20, Math.floor(+b.max_devices || 1))), code);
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

  if (route === 'settings' && req.method === 'GET') return await getSettings(env);
  if (route === 'settings' && req.method === 'POST') {
    const b = await body(req);
    const stmts = Object.keys(DEFAULT_SETTINGS)
      .filter((k) => typeof b[k] === 'string')
      .map((k) => env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, clip(b[k], 2000)));
    if (stmts.length) await env.DB.batch(stmts);
    return await getSettings(env);
  }

  if (route === 'log' && req.method === 'GET') {
    const rows = (await env.DB.prepare("SELECT at, code, device, event, ip FROM log WHERE event NOT IN ('admin_login') ORDER BY at DESC LIMIT 150").all()).results || [];
    return { now, log: rows };
  }

  throw new HttpError(404, 'not_found');
}
