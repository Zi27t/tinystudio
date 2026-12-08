// أدوات مشتركة لوظائف الموقع
export const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...extra } });

// كاش على حافة Cloudflare لنتيجة وظيفة (مفتاح ثابت)
export async function cached(key, ttl, waitUntil, make) {
  const cache = caches.default;
  const req = new Request(`https://wadih.pro/__cache/${key}`);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await make();
  if (res.ok) {
    const copy = new Response(res.clone().body, res);
    copy.headers.set('cache-control', `public, max-age=${ttl}`);
    waitUntil(cache.put(req, copy));
  }
  return res;
}

export async function setting(env, key) {
  if (!env.DB) return '';
  try {
    const row = await env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first();
    return (row && row.value) || '';
  } catch {
    return '';
  }
}

export async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
