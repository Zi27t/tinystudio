// آخر نسخة من TinyStudio: نقرا latest.yml من صفحة الإصدارات (نفس الي يستخدمه التحديث التلقائي)
export const REPO = 'Zi27t/tinystudio-releases';

export async function latest() {
  const url = `https://github.com/${REPO}/releases/latest/download/latest.yml`;
  const cache = caches.default;
  const key = new Request('https://wadih.pro/__cache/latest.yml');
  let res = await cache.match(key);
  if (!res) {
    const r = await fetch(url, { redirect: 'follow', headers: { 'user-agent': 'wadih.pro' } });
    if (!r.ok) throw new Error(`latest.yml ${r.status}`);
    const text = await r.text();
    res = new Response(text, { headers: { 'cache-control': 'public, max-age=300' } });
    await cache.put(key, res.clone());
  }
  const y = await res.text();
  const pick = (k) => {
    const m = new RegExp(`^${k}:\\s*'?([^'\\n]+)'?`, 'm').exec(y);
    return m ? m[1].trim() : '';
  };
  const version = pick('version');
  const file = pick('path');
  const sizeM = /size:\s*(\d+)/.exec(y);
  if (!version || !/^[\w.-]+\.exe$/.test(file)) throw new Error('bad latest.yml');
  return { version, file, size: sizeM ? +sizeM[1] : 0, date: pick('releaseDate'), url: `https://github.com/${REPO}/releases/download/v${version}/${file}` };
}
