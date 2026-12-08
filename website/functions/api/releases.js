// /api/releases: سجل التحديثات من ملاحظات الإصدارات على GitHub (خلاصة Atom، بدون حدود الـ API)
import { json, cached } from '../../lib/http.js';
import { REPO } from '../../lib/latest.js';

const unescape = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

// ملاحظات الإصدارات من مستودعنا، بس ننظّفها احتياطًا: وسوم بسيطة فقط وبدون سكربتات أو خصائص
const ALLOWED = new Set(['p', 'br', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'code', 'pre', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'a', 'hr']);
function sanitize(html) {
  return html
    .replace(/<(script|style|iframe|object|embed|svg|math)[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/?([a-z0-9-]+)([^>]*)>/gi, (m, tag, attrs) => {
      const t = tag.toLowerCase();
      if (!ALLOWED.has(t)) return '';
      if (m.startsWith('</')) return `</${t}>`;
      if (t === 'a') {
        const href = /href\s*=\s*"(https:\/\/[^"]+)"/i.exec(attrs);
        return href ? `<a href="${href[1]}" rel="noopener">` : '<a>';
      }
      return `<${t}>`;
    });
}
const tag = (xml, name) => {
  const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(xml);
  return m ? m[1].trim() : '';
};

export async function onRequestGet({ waitUntil }) {
  return cached('releases-v1', 900, waitUntil, async () => {
    let xml = '';
    try {
      const r = await fetch(`https://github.com/${REPO}/releases.atom`, { headers: { 'user-agent': 'wadih.pro', accept: 'application/atom+xml' } });
      if (!r.ok) throw new Error(String(r.status));
      xml = await r.text();
    } catch {
      return json({ error: 'unavailable' }, 503);
    }
    const items = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)]
      .map(([, e]) => {
        const link = (/<link[^>]*href="([^"]+)"/.exec(e) || [])[1] || '';
        const ver = (/\/tag\/v?([0-9][0-9A-Za-z.\-]*)/.exec(link) || [])[1] || unescape(tag(e, 'title')).replace(/^v/, '');
        return { version: ver, date: tag(e, 'updated'), url: link, html: sanitize(unescape(tag(e, 'content'))) };
      })
      .filter((x) => x.version)
      .slice(0, 30);
    return json({ items });
  });
}
