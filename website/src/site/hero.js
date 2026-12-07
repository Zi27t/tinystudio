// البداية: المشهد ثلاثي الأبعاد مثبّت، ويا السكرول تقوم الشاشة وتبدأ جولة على أجزاء الواجهة
import { $, $$, reduced, clamp } from './util.js';

const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function glOk() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export function initHero() {
  const hero = $('.hero');
  if (!hero) return;
  const canvas = $('#stage3d');
  const copy = $('.hero-copy');
  const hint = $('.scroll-hint');
  const tour = $('.tour');
  const cap = $('.tour-cap');
  const steps = $$('.tour-steps li');
  const dots = $$('.tour-dots i');
  const veil = $('.tour-veil .veil');
  const ring = $('.tour-veil .spot-ring');
  const goStatic = () => {
    hero.classList.add('static');
    steps.forEach((s) => s.classList.add('on'));
  };
  if (reduced || !glOk()) return goStatic();

  // الجولة تبدأ من هنا (رابط «الواجهة» وزر التشغيل)
  const tourTop = () => hero.offsetTop + (hero.offsetHeight - innerHeight) * 0.36;
  const goTour = (e) => {
    e && e.preventDefault();
    window.scrollTo({ top: tourTop(), behavior: 'smooth' });
  };
  $$('a[href="#product"]').forEach((a) => a.addEventListener('click', goTour));

  let seg = -2;
  let lastCopy = -1;
  function onFrame(s) {
    // نص البداية يطلع لفوك ويختفي
    const a = 1 - smooth(0.012, 0.13, s.p);
    if (Math.abs(a - lastCopy) > 0.001) {
      lastCopy = a;
      copy.style.opacity = a;
      copy.style.transform = `translate3d(0, ${(-s.p * 220).toFixed(1)}px, 0) scale(${(1 - (1 - a) * 0.04).toFixed(4)})`;
      copy.style.visibility = a < 0.01 ? 'hidden' : '';
      hint.style.opacity = 1 - smooth(0, 0.035, s.p);
      hint.style.visibility = s.p > 0.04 ? 'hidden' : '';
    }
    if (s.seg !== seg) {
      seg = s.seg;
      steps.forEach((el, i) => el.classList.toggle('on', i === seg));
      dots.forEach((el, i) => el.classList.toggle('on', i === seg));
      tour.classList.toggle('active', seg >= 0);
    }
    if (seg >= 0 && s.rect) {
      const { x, y, w, h } = s.rect;
      const W = innerWidth;
      const H = innerHeight;
      const r = Math.min(16, w / 8, h / 8);
      // ستارة فاتحة على كل شي عدا الجزء المشروح
      veil.setAttribute(
        'd',
        `M-10-10H${W + 10}V${H + 10}H-10Z M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`,
      );
      ring.setAttribute('x', x);
      ring.setAttribute('y', y);
      ring.setAttribute('width', Math.max(0, w));
      ring.setAttribute('height', Math.max(0, h));
      ring.setAttribute('rx', r);
      ring.setAttribute('ry', r);
    }
  }

  // المساحة اللي يحتاجها المشهد: تحت نص البداية، وفوك بطاقة الشرح
  // (offsetTop ما يتأثر بحركة النص ويا السكرول)
  const layout = () => ({
    introTop: Math.min(innerHeight * 0.8, copy.offsetTop + copy.offsetHeight + 26),
    capH: cap.offsetHeight + 40,
    navH: 86,
  });

  const start = () =>
    import('/assets/js/hero3d.js')
      .then((m) =>
        m.mount(canvas, {
          track: hero,
          onFrame,
          layout,
          onPlay: goTour,
          onReady: () => hero.classList.add('ready'),
        }),
      )
      .catch((err) => {
        console.warn('3D', err);
        goStatic();
      });
  // بعد ما يظهر نص البداية، حتى ما يزاحمه تجهيز المشهد
  setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 700 }) : start()), 350);
}
