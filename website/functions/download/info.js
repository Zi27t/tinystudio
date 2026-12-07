// /download/info: رقم آخر نسخة وحجمها (للأزرار بالموقع)
import { latest } from '../../lib/latest.js';

export async function onRequestGet() {
  try {
    const { version, file, size, date } = await latest();
    return new Response(JSON.stringify({ version, file, size, date }), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=300' } });
  } catch {
    return new Response(JSON.stringify({ error: 'unavailable' }), { status: 503, headers: { 'content-type': 'application/json; charset=utf-8' } });
  }
}
