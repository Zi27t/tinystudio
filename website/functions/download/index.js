// /download: ملف التثبيت لآخر نسخة، ينزل من wadih.pro نفسه (نمرره من صفحة الإصدارات)
// وكل تحميل ينحسب بجدول downloads_daily حتى يبين بلوحة المطور
import { latest } from '../../lib/latest.js';

function count(env, version, request) {
  if (!env.DB) return null;
  // تكملة تحميل منقطع (Range من النص) ما تنحسب مرة ثانية
  const range = request.headers.get('range') || '';
  if (range && !/^bytes=0-/.test(range)) return null;
  const day = new Date().toISOString().slice(0, 10);
  return env.DB.prepare('INSERT INTO downloads_daily (day, version, n) VALUES (?, ?, 1) ON CONFLICT(day, version) DO UPDATE SET n = n + 1')
    .bind(day, version)
    .run()
    .catch(() => {});
}

export async function onRequestGet({ request, env, waitUntil }) {
  let info;
  try {
    info = await latest();
  } catch {
    return new Response('التحميل غير متاح الآن. حاول بعد قليل.', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '60' } });
  }
  const r = await fetch(info.url, { redirect: 'follow', cf: { cacheEverything: true, cacheTtl: 86400 } });
  if (!r.ok || !r.body) return new Response('تعذّر تجهيز ملف التثبيت. حاول بعد قليل.', { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const c = count(env, info.version, request);
  if (c) waitUntil(c);
  const h = new Headers({
    'content-type': 'application/vnd.microsoft.portable-executable',
    'content-disposition': `attachment; filename="${info.file}"`,
    'cache-control': 'public, max-age=600',
    'x-content-type-options': 'nosniff',
  });
  const len = r.headers.get('content-length');
  if (len) h.set('content-length', len);
  return new Response(r.body, { status: 200, headers: h });
}

export async function onRequestHead() {
  try {
    const info = await latest();
    return new Response(null, { headers: { 'content-type': 'application/vnd.microsoft.portable-executable', 'content-length': String(info.size), 'content-disposition': `attachment; filename="${info.file}"` } });
  } catch {
    return new Response(null, { status: 503 });
  }
}
