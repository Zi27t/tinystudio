// الأسعار والعملات: المصدر الوحيد للأسعار بالموقع
// الأسعار الأصلية بالدينار العراقي، والدولار والريال يتحسبون منها ويتقرّبون لأقرب رقم صحيح
export const IQD = {
  basic: { 1: 20000, 3: 50000, 12: 150000 },
  pro: { 1: 30000, 3: 65000, 12: 175000 },
};
// كم دينار بالوحدة (سعر الصرف الرسمي للبنك المركزي العراقي، والريال مربوط بالدولار 3.75)
export const RATE = { IQD: 1, USD: 1310, SAR: 1310 / 3.75 };
export const CUR = {
  IQD: { flag: 'iq', name: 'دينار عراقي', short: 'د.ع', word: 'دينار' },
  USD: { flag: 'us', name: 'دولار أمريكي', short: '$', word: 'دولار' },
  SAR: { flag: 'sa', name: 'ريال سعودي', short: 'ر.س', word: 'ريال' },
};
export const PER = { 1: 'بالشهر', 3: 'لثلاثة أشهر', 12: 'بالسنة' };
export const PLAN_NAME = { 1: 'شهر', 3: '3 أشهر', 12: 'سنة' };
export const TIER_NAME = { basic: 'العادية', pro: 'الاحترافية' };

export const amount = (iqd, cur) => (cur === 'IQD' ? iqd : Math.round(iqd / RATE[cur]));
export const fmt = (n) => n.toLocaleString('en-US');
export const priceText = (iqd, cur) => `${fmt(amount(iqd, cur))} ${CUR[cur].short}`;
export const saving = (tier, m) => Math.round((1 - IQD[tier][m] / (IQD[tier][1] * m)) * 100);
export const maxSaving = (m) => Math.max(saving('basic', m), saving('pro', m));

// العملة: اختيار الزائر المحفوظ، وإلا حسب منطقته الزمنية ولغته
export function getCur() {
  try {
    const c = localStorage.getItem('ts-cur');
    if (c && CUR[c]) return c;
  } catch {}
  const tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || '').toLowerCase();
  const lang = (navigator.language || '').toLowerCase();
  if (tz === 'asia/baghdad' || lang === 'ar-iq') return 'IQD';
  if (tz === 'asia/riyadh' || lang === 'ar-sa') return 'SAR';
  return 'USD';
}
export function setCur(c) {
  try {
    localStorage.setItem('ts-cur', c);
  } catch {}
  document.dispatchEvent(new CustomEvent('curchange', { detail: c }));
}

// زر العملة: علم + اسم
export function renderSwitch(el) {
  if (!el) return;
  el.innerHTML = Object.entries(CUR)
    .map(([k, v]) => `<button type="button" data-cur="${k}" aria-pressed="false" title="${v.name}"><img src="/assets/img/flags/${v.flag}.svg" alt="" width="22" height="16" /><span>${v.word}</span></button>`)
    .join('');
  const paint = (c) =>
    el.querySelectorAll('button').forEach((b) => {
      const on = b.dataset.cur === c;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
  paint(getCur());
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-cur]');
    if (b) setCur(b.dataset.cur);
  });
  document.addEventListener('curchange', (e) => paint(e.detail));
}

// يبدّل رقم السعر بحركة خفيفة
export function swapPrice(el, iqd, cur) {
  const amt = el.querySelector('.amt');
  const cu = el.querySelector('.cur');
  const next = fmt(amount(iqd, cur));
  if (amt.textContent === next && cu.textContent === CUR[cur].short) return;
  el.classList.add('swap');
  setTimeout(() => {
    amt.textContent = next;
    cu.textContent = CUR[cur].short;
    el.classList.remove('swap');
  }, 180);
}
