// واضح برو · موقع TinyStudio: الظهور ويه السكرول، القائمة، معلومات التحميل، والمشهد ثلاثي الأبعاد
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ظهور ناعم (بدون مستمع سكرول)
const io = new IntersectionObserver(
  (es) => {
    for (const e of es) if (e.isIntersecting) e.target.classList.add('in'), io.unobserve(e.target);
  },
  { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
);
$$('.reveal').forEach((el) => (el.closest('.hero') ? el.classList.add('in') : io.observe(el)));

// صورة البرنامج تستقيم وهي تدخل الشاشة
const tilt = $('.tilt');
if (tilt) new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && tilt.classList.add('flat')), { threshold: 0.35 }).observe(tilt);

// الشريط العائم
const nav = $('.nav');
const top = document.createElement('div');
top.style.cssText = 'position:absolute;top:0;height:40px;width:1px';
document.body.prepend(top);
new IntersectionObserver(([e]) => nav.classList.toggle('scrolled', !e.isIntersecting)).observe(top);
const burger = $('.burger');
const setMenu = (on) => {
  document.body.classList.toggle('menu-open', on);
  burger.setAttribute('aria-expanded', on);
  $('.menu').setAttribute('aria-hidden', !on);
};
burger.addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open')));
$$('.menu a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
addEventListener('keydown', (e) => e.key === 'Escape' && setMenu(false));

// التحميل: آخر نسخة وحجمها
const mb = (n) => `${Math.round(n / 1048576)} MB`;
fetch('/download/info', { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : null))
  .then((info) => {
    if (!info || !info.version) return;
    $$('[data-version]').forEach((el) => (el.textContent = `الإصدار ${info.version}`));
    $$('[data-dl-meta]').forEach((el) => (el.textContent = `ويندوز 10 و11 · 64-bit · الإصدار ${info.version} · ${mb(info.size)}`));
  })
  .catch(() => {});
const isWindows = /Windows/i.test(navigator.userAgent) || /Win/i.test(navigator.platform || '');
const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
if (!isWindows) $('.os-note').hidden = false;
$$('[data-download]').forEach((a) =>
  a.addEventListener('click', (e) => {
    if (mobile) {
      e.preventDefault();
      $('.os-note').hidden = false;
      $('.os-note').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }),
);

// المشهد ثلاثي الأبعاد (يتحمّل بعد الصفحة، وبدونه صورة ثابتة)
const stage = $('.hero-stage');
const canvas = $('#stage3d');
function glOk() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}
if (glOk()) {
  const start = () =>
    import('/assets/js/hero3d.js?v=9cae9fcfca')
      .then((m) => m.mount(canvas, { reduced, onReady: () => stage.classList.add('ready') }))
      .catch(() => stage.classList.add('nogl'));
  // بعد ما يظهر نص البداية، حتى ما يزاحمه تجهيز المشهد
  setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 900 }) : start()), reduced ? 0 : 650);
} else stage.classList.add('nogl');
