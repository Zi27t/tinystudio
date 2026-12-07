// واضح برو · موقع TinyStudio: نقطة البداية (يُبنى بـ esbuild إلى public/assets/js/site.js)
import { $, $$, reduced, finePointer, onView } from './util.js';
import { initHero } from './hero.js';
import { initDemo } from './demo.js';
import { initBento, initHow } from './bento.js';

// ---------- كلمات العناوين ----------
function splitWords(el) {
  const walk = (node) => {
    for (const ch of [...node.childNodes]) {
      if (ch.nodeType === 3) {
        const parts = ch.textContent.split(/(\s+)/);
        const frag = document.createDocumentFragment();
        for (const p of parts) {
          if (!p) continue;
          if (/^\s+$/.test(p)) frag.append(p);
          else {
            const s = document.createElement('span');
            s.className = 'w';
            s.textContent = p;
            frag.append(s);
          }
        }
        ch.replaceWith(frag);
      } else if (ch.nodeType === 1 && ch.tagName !== 'BR') walk(ch);
    }
  };
  walk(el);
  $$('.w', el).forEach((w, i) => w.style.setProperty('--i', i));
}
$$('[data-split]').forEach(splitWords);

// ---------- الظهور ويا السكرول ----------
const io = new IntersectionObserver(
  (es) => {
    for (const e of es) if (e.isIntersecting) e.target.classList.add('in'), io.unobserve(e.target);
  },
  { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
);
$$('.reveal, [data-split]').forEach((el) => (el.closest('.hero') ? requestAnimationFrame(() => el.classList.add('in')) : io.observe(el)));

// ---------- أرقام تدور مثل العدّاد ----------
$$('.odo').forEach((el) => {
  const txt = el.textContent;
  el.textContent = '';
  el.setAttribute('aria-label', txt);
  let k = 0;
  for (const c of txt) {
    if (/\d/.test(c)) {
      const d = document.createElement('span');
      d.className = 'dg';
      d.setAttribute('aria-hidden', 'true');
      const col = document.createElement('i');
      const n = 10 + Number(c); // لفّة كاملة وبعدها الرقم
      for (let j = 0; j <= n; j++) {
        const s = document.createElement('span');
        s.textContent = j % 10;
        col.append(s);
      }
      col.style.setProperty('--n', n);
      col.style.setProperty('--k', k++);
      d.append(col);
      d.dataset.d = c;
      el.append(d);
    } else {
      const s = document.createElement('span');
      s.setAttribute('aria-hidden', 'true');
      s.textContent = c;
      el.append(s);
    }
  }
  // كل عمود بعرض رقمه الأخير، حتى ما تطلع فراغات بين الأرقام
  document.fonts.ready.then(() => {
    const fs = parseFloat(getComputedStyle(el).fontSize) || 1;
    $$('.dg', el).forEach((d) => {
      const m = document.createElement('span');
      m.textContent = d.dataset.d;
      m.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';
      el.append(m);
      d.style.width = `${(m.getBoundingClientRect().width / fs).toFixed(3)}em`;
      m.remove();
    });
  });
  onView(el, () => el.classList.add('in'), 0.6);
});

// ---------- الشريط العائم ----------
const nav = $('.nav');
const sentinel = document.createElement('div');
sentinel.style.cssText = 'position:absolute;top:0;height:40px;width:1px';
document.body.prepend(sentinel);
new IntersectionObserver(([e]) => nav.classList.toggle('scrolled', !e.isIntersecting)).observe(sentinel);
const burger = $('.burger');
const setMenu = (on) => {
  document.body.classList.toggle('menu-open', on);
  burger.setAttribute('aria-expanded', on);
  $('.menu').setAttribute('aria-hidden', !on);
};
burger.addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open')));
$$('.menu a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
addEventListener('keydown', (e) => e.key === 'Escape' && setMenu(false));
// القسم الحالي يتلوّن بالشريط
const links = new Map($$('.nav-links a').map((a) => [a.getAttribute('href').slice(1), a]));
const secIO = new IntersectionObserver(
  (es) => {
    for (const e of es) {
      const a = links.get(e.target.id);
      if (a && e.isIntersecting) {
        links.forEach((l) => l.classList.remove('on'));
        a.classList.add('on');
      }
    }
  },
  { rootMargin: '-45% 0px -50% 0px' },
);
['demo', 'features', 'how', 'faq'].forEach((id) => $('#' + id) && secIO.observe($('#' + id)));

// ---------- التحميل: آخر نسخة وحجمها ----------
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
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    }
  }),
);

// ---------- أزرار مغناطيسية ----------
if (finePointer && !reduced) {
  $$('.magnet').forEach((b) => {
    let raf = 0;
    b.addEventListener('pointermove', (e) => {
      const r = b.getBoundingClientRect();
      const x = (e.clientX - r.left - r.width / 2) * 0.22;
      const y = (e.clientY - r.top - r.height / 2) * 0.35;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => (b.style.transform = `translate(${x}px, ${y}px)`));
    });
    b.addEventListener('pointerleave', () => {
      cancelAnimationFrame(raf);
      b.style.transform = '';
    });
  });
  // أيقونة الختام تميل ويا الماوس
  const icon = $('.final-icon');
  const card = $('.final-card');
  if (icon && card) {
    card.addEventListener('pointermove', (e) => {
      const r = icon.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / innerWidth;
      const dy = (e.clientY - (r.top + r.height / 2)) / innerHeight;
      icon.style.setProperty('--ry', `${dx * 40}deg`);
      icon.style.setProperty('--rx', `${-dy * 40}deg`);
    });
    card.addEventListener('pointerleave', () => {
      icon.style.setProperty('--ry', '0deg');
      icon.style.setProperty('--rx', '0deg');
    });
  }
}

initHero();
initDemo();
initBento();
initHow();
