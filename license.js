// اشتراك TinyStudio: البرنامج ما يشتغل بدون كود مفعّل على هذا الجهاز
// - السيرفر يرجّع «توكن» موقّع بمفتاح Ed25519 خاص، ونتحقق منه هنا بالمفتاح العام (license-config.json)
// - التوكن مربوط ببصمة الجهاز، ويشتغل بدون نت 3 أيام من آخر تحقق، ونتحقق كل 6 ساعات
// هذا الملف لازم يبقى داخل app.asar (مو مفكوك) حتى ما ينعدل بسهولة
const { app, net } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { writeJsonSafe, readJsonSafe } = require('./lib/safefile');

const DAY = 86400000;
const GRACE = 3 * DAY;
const RECHECK = 6 * 3600e3;
const INFO_POLL = process.env.TS_INFO_POLL && DEV_ENV() ? +process.env.TS_INFO_POLL : 5 * 60e3;
function DEV_ENV() {
  return fs.existsSync(path.join(__dirname, 'electron-builder.config.js'));
}
const HARD = new Set(['revoked', 'expired', 'device_removed', 'bad_code']);
// نسخة التطوير (من الكود مباشرة) ما تحتاج كود، إلا إذا TS_LICENSE_FORCE=1 للتجربة
const DEV = fs.existsSync(path.join(__dirname, 'electron-builder.config.js'));

let cfg = {};
try {
  cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'license-config.json'), 'utf8'));
} catch {}
if (DEV) {
  if (process.env.TS_LICENSE_SERVER) cfg.server = process.env.TS_LICENSE_SERVER;
  if (process.env.TS_LICENSE_PUBKEY) cfg.publicKeys = [process.env.TS_LICENSE_PUBKEY];
}
const ENFORCED = !DEV || process.env.TS_LICENSE_FORCE === '1';
const KEYS = (cfg.publicKeys || []).map((k) => crypto.createPublicKey({ key: Buffer.from(k, 'base64'), format: 'der', type: 'spki' }));

let saved = null; // { code, token, lastSeen, reason }
let current = { state: 'none' };
let onChange = () => {};
let info = null;
let infoAt = 0;
let infoMv = '';
// إحصائيات الاستخدام: تنرسل ويه التحقق الدوري (مو طلب منفصل)، وتنصفّر بعد ما توصل
let usageHook = null;
function setUsageHook(get, sent) {
  usageHook = { get, sent };
}

// مقارنة نسخ مثل 0.9.0
function verCmp(a, b) {
  const pa = String(a || '0').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '0').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}
let timers = [];

const file = () => path.join(app.getPath('userData'), 'license.json');

let mid = null;
function machineId() {
  if (mid) return mid;
  let raw = '';
  try {
    const out = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64'], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
    raw = (/MachineGuid\s+REG_SZ\s+(\S+)/i.exec(out) || [])[1] || '';
  } catch {}
  if (!raw) raw = [os.hostname(), os.userInfo().username, (os.cpus()[0] || {}).model, os.totalmem()].join('|');
  mid = crypto.createHash('sha256').update('tinystudio-device|' + raw.toLowerCase()).digest('hex').slice(0, 32);
  return mid;
}

function verify(token) {
  try {
    const [d, s] = String(token || '').split('.');
    const data = Buffer.from(d, 'base64url');
    const sig = Buffer.from(s, 'base64url');
    if (!KEYS.some((k) => crypto.verify(null, data, k, sig))) return null;
    const p = JSON.parse(data.toString('utf8'));
    return p && p.v === 1 && p.d === machineId() ? p : null;
  } catch {
    return null;
  }
}

// 1.3: حفظ آمن. قبل، ملف الاشتراك إذا انخرب (الحاسبة انطفت وقت الكتابة) يرجّع المشترك لصفحة التفعيل
function load() {
  saved = readJsonSafe(file(), null);
}
function save() {
  try {
    if (!saved) {
      fs.rmSync(file(), { force: true });
      fs.rmSync(`${file()}.bak`, { force: true });
      return;
    }
    writeJsonSafe(file(), JSON.stringify(saved));
  } catch {}
}

const mask = (c) => (c ? String(c).replace(/^(TS-[A-Z0-9]{4})-[A-Z0-9]{4}-([A-Z0-9]{4})$/, '$1-••••-$2') : '');

function evaluate() {
  const now = Date.now();
  if (!saved || !saved.code) return { state: 'none' };
  if (!saved.token) return { state: saved.reason || 'none', code: saved.code, expires: saved.expires || 0 };
  const p = verify(saved.token);
  if (!p) return { state: 'invalid', code: saved.code };
  // ما نقبل الساعة ترجع لورا: نستخدم أكبر وقت شفناه
  const clock = Math.max(now, saved.lastSeen || 0, p.t);
  // الباقة والميزات وأقل نسخة كلها داخل التوكن الموقّع (التوكنات القديمة بدونها = احترافية)
  const base = { code: p.c, plan: p.p, tier: p.k || 'pro', features: Array.isArray(p.f) ? p.f : null, mv: p.mv || '', expires: p.e || 0, lastCheck: p.t };
  if (p.e && clock >= p.e) return { ...base, state: 'expired' };
  if (clock - p.t > GRACE || now < p.t - 10 * 60e3) return { ...base, state: 'offline' };
  return { ...base, state: 'valid', daysLeft: p.e ? Math.max(0, Math.ceil((p.e - clock) / DAY)) : null };
}

function refresh() {
  const before = current;
  current = evaluate();
  if (saved && saved.token) {
    const now = Date.now();
    if (now > (saved.lastSeen || 0)) (saved.lastSeen = now), save();
  }
  const sig = (c) => [c.state, c.daysLeft, c.code, c.tier, (c.features || []).join(), c.mv].join('|');
  if (sig(before) !== sig(current)) onChange(status());
  return current;
}

// أقل نسخة مسموحة: من التوكن أو من معلومات السيرفر (الأحدث بيناتهم)
function minVersion() {
  const a = current.mv || '';
  return verCmp(infoMv, a) > 0 ? infoMv : a;
}
function updateRequired() {
  const mv = minVersion();
  return !!(ENFORCED && mv && verCmp(app.getVersion(), mv) < 0);
}
function ok() {
  return !ENFORCED || (current.state === 'valid' && !updateRequired());
}
// ميزة مفتوحة بباقة هذا المشترك؟
function has(feature) {
  if (!ENFORCED) return true;
  if (current.state !== 'valid') return false;
  return !current.features || current.features.includes(feature);
}

function status() {
  return {
    enforced: ENFORCED,
    ok: ok(),
    state: current.state,
    code: current.code || (saved && saved.code) || '',
    masked: mask(current.code || (saved && saved.code)),
    plan: current.plan || '',
    expires: current.expires || 0,
    daysLeft: current.daysLeft == null ? null : current.daysLeft,
    lastCheck: current.lastCheck || 0,
    tier: current.tier || 'pro',
    features: current.features || null,
    minVersion: minVersion(),
    updateRequired: updateRequired(),
    ref: (saved && saved.ref) || null,
    inviteBase: cfg.server ? cfg.server.replace(/\/$/, '') + '/r/' : '',
    device: os.hostname(),
    machine: machineId().slice(0, 8).toUpperCase(),
    version: app.getVersion(),
    configured: !!(cfg.server && KEYS.length),
  };
}

async function request(method, route, body) {
  if (!cfg.server) throw Object.assign(new Error('no_server'), { net: true });
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await net.fetch(cfg.server.replace(/\/$/, '') + route, {
      method,
      headers: { 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctl.signal,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'server_error'), { status: r.status, data: j });
    return j;
  } catch (e) {
    if (!e.status) e.net = true;
    throw e;
  } finally {
    clearTimeout(t);
  }
}

function payload(code) {
  const p = { code, device: machineId(), name: os.hostname().slice(0, 80), version: app.getVersion() };
  if (usageHook) {
    const u = usageHook.get();
    p.stats = u.share;
    if (u.share) p.usage = u.usage;
  }
  return p;
}
const usageSent = (p) => usageHook && p.usage && usageHook.sent(p.usage);

// 1.2: الاستهلاك يوصل للوحة بعد كل دور لـ Claude، بأقصى حد مرة بالدقيقة، وبالخلفية (ما يأخر شي)
let flushAt = 0;
let flushTimer = null;
function flushUsageSoon() {
  if (!saved || !saved.code || !usageHook || flushTimer) return;
  flushTimer = setTimeout(flushUsage, Math.max(3000, 60e3 - (Date.now() - flushAt)));
}
async function flushUsage() {
  flushTimer = null;
  const u = usageHook.get();
  if (!u.share || !saved || !saved.code) return;
  const usage = u.usage;
  if (!(usage.msgs || usage.tout || usage.tin)) return;
  flushAt = Date.now();
  try {
    const r = await request('POST', '/api/usage', { code: saved.code, device: machineId(), version: app.getVersion(), stats: true, usage });
    usageHook.sent(usage);
    // 1.3: السيرفر يرجّع أقل نسخة مسموحة ويه الاستهلاك، فالتحديث الإجباري يوصل أثناء الشغل مباشرة
    if (r && typeof r.minVersion === 'string') setMinVersion(r.minVersion);
  } catch {}
}
function setMinVersion(mv) {
  if ((mv || '') === infoMv) return;
  infoMv = mv || '';
  onChange(status());
}

// تفعيل كود (أول مرة، أو من جديد بعد ما صاحب البرنامج يمدده أو يرجّعه)
async function activate(code, ref) {
  try {
    const body = payload(String(code || '').trim());
    if (ref) body.ref = String(ref).trim().slice(0, 12);
    const r = await request('POST', '/api/activate', body);
    if (!verify(r.token)) throw new Error('bad_signature');
    usageSent(body);
    saved = { code: verify(r.token).c, token: r.token, lastSeen: Date.now(), ref: r.ref || null };
    save();
    refresh();
    return { ...status(), result: 'ok', referral: r.referral || null };
  } catch (e) {
    if (e.message === 'expired' && saved && saved.code) (saved.token = null), (saved.reason = 'expired'), (saved.expires = (e.data && e.data.expires) || 0), save(), refresh();
    return { ...status(), result: 'error', error: e.net ? 'network' : e.message, expiresAt: e.data && e.data.expires };
  }
}

// تحقق دوري: إذا السيرفر قال الكود انلغى أو انتهى ينقفل البرنامج؛ إذا ماكو نت نكمل على التوكن المحفوظ
async function check() {
  if (!ENFORCED || !saved || !saved.code) return status();
  if (!saved.token) return refresh(), status();
  try {
    const body = payload(saved.code);
    const r = await request('POST', '/api/check', body);
    if (verify(r.token)) (saved.token = r.token), (saved.reason = null);
    if (r.ref !== undefined) saved.ref = r.ref;
    usageSent(body);
    getInfo(true).catch(() => {});
  } catch (e) {
    if (HARD.has(e.message)) (saved.token = null), (saved.reason = e.message), (saved.expires = (e.data && e.data.expires) || 0);
  }
  save();
  refresh();
  return status();
}

// يشيل الكود من هذا الجهاز ويفرّغ مكانه (حتى ينفعل على حاسبة ثانية)
async function deactivate() {
  if (saved && saved.code) {
    try {
      await request('POST', '/api/deactivate', { code: saved.code, device: machineId() });
    } catch (e) {
      return { ...status(), result: 'error', error: e.net ? 'network' : e.message };
    }
  }
  saved = null;
  save();
  refresh();
  return { ...status(), result: 'ok' };
}

// معلومات عامة من السيرفر (رسالة التواصل والإعلان): تنحفظ ساعة
// تقرير خطأ لصاحب البرنامج (بس بالنسخة المثبتة، وبموافقة المستخدم: القرار بالعملية الرئيسية)
async function report(r) {
  if (!ENFORCED || !cfg.server) return false;
  try {
    await request('POST', '/api/report', { ...r, device: machineId(), code: (saved && saved.code) || '', name: os.hostname().slice(0, 80), version: app.getVersion() });
    return true;
  } catch {
    return false;
  }
}

async function getInfo(force) {
  if (!force && info && Date.now() - infoAt < 3600e3) return info;
  try {
    info = await request('GET', '/api/info');
    infoAt = Date.now();
    setMinVersion(info.minVersion || '');
  } catch {
    return info || { contact: '', download: '', announce: null };
  }
  return info;
}

function init(cb) {
  onChange = cb || onChange;
  load();
  current = evaluate();
  timers.forEach(clearInterval);
  timers = [];
  if (!ENFORCED) return;
  // أول تحقق بعد التشغيل بشوية، وبعدين كل 6 ساعات؛ ونعيد الحساب كل نص ساعة (انتهاء المدة وفترة بدون نت)
  timers.push(setTimeout(() => check(), 4000));
  timers.push(setTimeout(() => getInfo(), 5000));
  // 1.3: أقل نسخة مسموحة تنفحص كل 5 دقايق (طلب صغير)، فإذا صاحب البرنامج فرض تحديث يوقف البرنامج خلال دقايق
  timers.push(setInterval(() => getInfo(true).catch(() => {}), INFO_POLL));
  timers.push(setInterval(() => check(), RECHECK));
  timers.push(setInterval(() => refresh(), 30 * 60e3));
}
// لما المستخدم يرجع للنافذة: فحص سريع (بأقصى حد مرة بالدقيقة)
let pokeAt = 0;
function poke() {
  if (!ENFORCED || Date.now() - pokeAt < 60e3) return;
  pokeAt = Date.now();
  getInfo(true).catch(() => {});
}

const server = () => String(cfg.server || '').replace(/\/$/, '');
module.exports = { flushUsageSoon, server, setUsageHook, report, init, ok, has, status, activate, check, deactivate, info: () => getInfo(), enforced: () => ENFORCED, verCmp, poke, updateRequired };
