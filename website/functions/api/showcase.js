// /api/showcase: الأعمال اللي ينضيفها المطور من لوحة التحكم (إعداد showcase)
import { json, cached, setting } from '../../lib/http.js';

export async function onRequestGet({ env, waitUntil }) {
  return cached('showcase-v1', 120, waitUntil, async () => {
    let list = [];
    try {
      list = JSON.parse((await setting(env, 'showcase')) || '[]');
    } catch {}
    const items = (Array.isArray(list) ? list : [])
      .filter((x) => x && /^[A-Za-z0-9_-]{6,20}$/.test(x.id || ''))
      .map((x) => ({ id: x.id, kind: x.kind === 'short' ? 'short' : 'video', title: String(x.title || '').slice(0, 140) }));
    return json({ items });
  });
}
