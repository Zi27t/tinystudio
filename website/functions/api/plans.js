// /api/plans: الميزات المفتوحة بكل باقة (من خادم الاشتراكات نفسه) + مفتاح Turnstile العام إذا مفعّل
import { json, cached, setting } from '../../lib/http.js';

const LIC = 'https://tinystudio-license.zii27t.workers.dev/api/info';
const LABELS = {
  advanced: 'التعديل المتقدم للعناصر',
  captions: 'الترجمة التلقائية',
  effects: 'المؤثرات وقوالب النصوص',
  keyframes: 'الكيفريمات',
  mixer: 'الخلاط وخفض الموسيقى التلقائي',
  export4k: 'تصدير 4K',
  queue: 'طابور التصدير',
  publish: 'حزمة النشر (صور مصغّرة وعنوان ووصف وفصول)',
  shorts: 'صانع الشورتس',
  channels: 'أكثر من قناة',
  autoprod: 'طابور إنتاج Claude (بالليل)',
  brand: 'هوية القناة (شعار ومقدمة وخاتمة)',
};

export async function onRequestGet({ env, waitUntil }) {
  return cached('plans-v1', 300, waitUntil, async () => {
    let tiers = null;
    try {
      const r = await fetch(LIC, { headers: { 'user-agent': 'wadih.pro' } });
      if (r.ok) tiers = (await r.json()).tiers || null;
    } catch {}
    if (!tiers) return json({ error: 'unavailable' }, 503);
    // تسميات للميزات المعروفة فقط (أي ميزة جديدة بالخادم تطلع باسمها البرمجي لحد ما تنضاف هنا)
    const labels = { ...LABELS };
    for (const f of tiers.pro || []) if (!labels[f]) labels[f] = f;
    return json({ labels, tiers, turnstile: await setting(env, 'turnstile_site') });
  });
}
