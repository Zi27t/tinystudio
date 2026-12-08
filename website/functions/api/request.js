// /api/request: «اطلب كود» من الموقع، يوصل لجدول leads ويبين بلوحة المطور
// حماية من السبام: حقل مخفي، ووقت أدنى قبل الإرسال، وحد 3 طلبات بالساعة لكل اتصال، و Turnstile إذا مفعّل من اللوحة
import { json, setting, sha256 } from '../../lib/http.js';

const clean = (v, n) =>
  String(v ?? '')
    .replace(/[\u0000-\u001f\u007f‎‏‪-‮]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'unavailable' }, 503);
  let b;
  try {
    b = await request.json();
  } catch {
    return json({ error: 'bad' }, 400);
  }
  // الروبوتات: نرد «تمام» بدون ما نحفظ شي
  if (b.website) return json({ ok: true });
  // وقت التعبئة يُقاس بمتصفح الزائر (مو مقارنة ساعته بساعة الخادم، حتى ما يضيع طلب إذا ساعته مقدّمة)
  if ((Number(b.e) || 0) < 2500) return json({ ok: true });

  const name = clean(b.name, 60);
  const contact = clean(b.contact, 80);
  const note = clean(b.note, 300);
  const tier = ['basic', 'pro'].includes(b.tier) ? b.tier : '';
  const plan = ['1', '3', '12'].includes(String(b.plan)) ? String(b.plan) : '';
  const currency = ['IQD', 'USD', 'SAR'].includes(b.currency) ? b.currency : '';
  const fields = {};
  if (name.length < 2) fields.name = 'short';
  if (contact.length < 5) fields.contact = 'short';
  if (Object.keys(fields).length) return json({ error: 'invalid', fields }, 400);

  const ip = request.headers.get('cf-connecting-ip') || '';
  const secret = await setting(env, 'turnstile_secret');
  if (secret) {
    const form = new FormData();
    form.append('secret', secret);
    form.append('response', String(b.ts || ''));
    if (ip) form.append('remoteip', ip);
    let pass = false;
    try {
      const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
      pass = !!(await r.json()).success;
    } catch {}
    if (!pass) return json({ error: 'captcha' }, 403);
  }

  // بصمة الاتصال (ما نحفظ الـ IP نفسه)، تتغيّر كل يوم
  const day = new Date().toISOString().slice(0, 10);
  const ipHash = (await sha256(`${ip}|${day}|wadih-leads`)).slice(0, 24);
  const hour = Date.now() - 3600000;
  const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM leads WHERE ip_hash = ? AND at > ?').bind(ipHash, hour).first();
  if (mine && mine.n >= 3) return json({ error: 'rate' }, 429);
  const all = await env.DB.prepare('SELECT COUNT(*) AS n FROM leads WHERE at > ?').bind(hour).first();
  if (all && all.n >= 120) return json({ error: 'rate' }, 429);

  await env.DB.prepare('INSERT INTO leads (at, name, contact, tier, plan, currency, note, country, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(Date.now(), name, contact, tier, plan, currency, note, (request.cf && request.cf.country) || '', ipHash)
    .run();
  return json({ ok: true });
}
