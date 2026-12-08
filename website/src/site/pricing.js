// صفحة الأسعار: العملة، المدة، الباقتان، المقارنة، ونافذة «الاشتراكات مغلقة»
import { $, $$ } from './util.js';
import { IQD, CUR, PER, PLAN_NAME, TIER_NAME, getCur, renderSwitch, swapPrice, saving, maxSaving, amount, fmt, priceText } from './prices.js';
import { initRequestForms, prefill } from './request.js';

// الأساسيات بكل الباقات (موجودة بالبرنامج لكل المشتركين)
const CORE = ['Claude يخطط اللقطات ويبنيها', 'التايملاين وأدوات المونتاج كاملة', 'ملاحظة بالصوت وشريط Claude الكامل', 'مكتبة الصوتيات المجانية', 'تصدير 1080p ومسودة سريعة', 'نقل الحلقات بملف واحد', 'تحديثات تلقائية'];
// نفس ما يرجعه خادم الاشتراكات حاليًا (يُستبدل بالقيم الحية)
let PLANS = {
  labels: {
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
  },
  tiers: { basic: ['captions', 'effects', 'keyframes', 'mixer'], pro: ['advanced', 'captions', 'effects', 'keyframes', 'mixer', 'export4k', 'queue', 'publish', 'shorts', 'channels', 'autoprod', 'brand'] },
  turnstile: '',
};

export function initPricing() {
  let cur = getCur();
  let months = 1;
  $$('.cur-switch').forEach(renderSwitch);

  // وفّر حتى…
  $$('[data-save]').forEach((el) => (el.innerHTML = `وفّر <span dir="ltr">${maxSaving(Number(el.dataset.save))}%</span>`));
  const fx = $('[data-fx]');

  function paint() {
    for (const card of $$('.plan')) {
      const tier = card.dataset.tier;
      swapPrice($('.price', card), IQD[tier][months], cur);
      $('.per', card).textContent = PER[months];
      const eq = $('.eq', card);
      const off = $('.off', card);
      if (months > 1) {
        eq.textContent = `يعني ${fmt(amount(Math.round(IQD[tier][months] / months), cur))} ${CUR[cur].short} بالشهر`;
        off.innerHTML = `وفّر <span dir="ltr">${saving(tier, months)}%</span>`;
      } else {
        eq.textContent = 'تجدّد كل شهر';
        off.innerHTML = '';
      }
    }
    if (fx) fx.textContent = cur === 'IQD' ? 'الأسعار بالدينار العراقي.' : cur === 'USD' ? 'الأسعار بالدولار تقريبية، محسوبة من السعر بالدينار (1 دولار = 1,310 دينار).' : 'الأسعار بالريال تقريبية، محسوبة من السعر بالدينار (1 دولار = 1,310 دينار = 3.75 ريال).';
  }

  $$('.seg.dur button').forEach((b) =>
    b.addEventListener('click', () => {
      months = Number(b.dataset.m);
      $$('.seg.dur button').forEach((x) => {
        x.classList.toggle('on', x === b);
        x.setAttribute('aria-pressed', x === b);
      });
      paint();
    }),
  );
  document.addEventListener('curchange', (e) => {
    cur = e.detail;
    paint();
  });
  paint();

  // قوائم الميزات + جدول المقارنة (من خادم الاشتراكات)
  function lists() {
    const { labels, tiers } = PLANS;
    const basic = tiers.basic || [];
    const extra = (tiers.pro || []).filter((f) => !basic.includes(f));
    $('[data-list="basic"]').innerHTML = [...CORE.slice(0, 4), ...basic.map((f) => labels[f])].map((t) => `<li>${t}</li>`).join('');
    $('[data-list="pro"]').innerHTML = ['<li class="strong">كل ما في العادية، ومعها:</li>', ...extra.map((f) => `<li>${labels[f]}</li>`)].join('');
    const row = (t, b, p) => `<tr><td>${t}</td><td class="${b ? 'y' : 'n'}">${b ? '✓' : '—'}</td><td class="${p ? 'y' : 'n'}">${p ? '✓' : '—'}</td></tr>`;
    $('[data-cmp]').innerHTML =
      '<tr class="grp"><td colspan="3">الأساسيات</td></tr>' +
      CORE.map((t) => row(t, true, true)).join('') +
      '<tr class="grp"><td colspan="3">الميزات</td></tr>' +
      Object.keys(labels)
        .map((f) => row(labels[f], basic.includes(f), (tiers.pro || []).includes(f)))
        .join('');
  }
  lists();
  fetch('/api/plans')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d && d.tiers && d.labels) {
        PLANS = d;
        lists();
      }
      initRequestForms(d && d.turnstile);
    })
    .catch(() => initRequestForms(''));

  // الاشتراك: الاشتراكات مغلقة حاليًا
  const sheet = $('#buy-sheet');
  const pick = $('[data-pick]', sheet);
  const open = (tier) => {
    pick.textContent = `${TIER_NAME[tier]} · ${PLAN_NAME[months]} · ${priceText(IQD[tier][months], cur)}`;
    prefill($('form', sheet), { tier, plan: months });
    if (typeof sheet.showModal === 'function') {
      sheet.showModal();
      void sheet.offsetWidth; // يبدي الحركة من الحالة المخفية حتى لو المتصفح ما رسم إطار بعد
      sheet.classList.add('in');
    } else location.hash = 'request';
  };
  const close = () => {
    sheet.classList.remove('in');
    setTimeout(() => sheet.open && sheet.close(), 450);
  };
  $$('[data-buy]').forEach((b) => b.addEventListener('click', () => open(b.dataset.buy)));
  $$('[data-close]', sheet).forEach((b) => b.addEventListener('click', close));
  sheet.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  sheet.addEventListener('click', (e) => e.target === sheet && close());

  // روابط #basic و #pro من الرئيسية
  const h = location.hash.slice(1);
  if (h === 'basic' || h === 'pro') setTimeout(() => $(`#${h}`).scrollIntoView({ block: 'center' }), 50);
}
