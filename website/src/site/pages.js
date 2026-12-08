// الصفحات الداخلية: دليل التثبيت، سجل التحديثات، مركز المساعدة، الأعمال + أجزاء الرئيسية
import { $, $$, sleep, watchView, reduced } from './util.js';
import { IQD, getCur, renderSwitch, swapPrice } from './prices.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const isWindows = /Windows/i.test(navigator.userAgent) || /Win/i.test(navigator.platform || '');
export const isMobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

// ---------- الرئيسية: الأسعار باختصار ----------
export function initPriceTeaser() {
  const box = $('.price-teaser');
  if (!box) return;
  renderSwitch($('.cur-switch', box));
  const paint = (c) => $$('.pt-price', box).forEach((el) => swapPrice(el, IQD[el.dataset.tier][1], c));
  paint(getCur());
  document.addEventListener('curchange', (e) => paint(e.detail));
}

// ---------- الأعمال (صفحة الأعمال + شريط الرئيسية) ----------
const thumb = (id) => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg`;
function workCard(it) {
  return `<div class="sc-card"><button class="vid" type="button" data-yt="${esc(it.id)}" style="background-image:url('${thumb(it.id)}')" aria-label="شغّل: ${esc(it.title || 'فيديو')}"><span class="play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" /></svg></span>${it.title ? `<span class="t">${esc(it.title)}</span>` : ''}</button></div>`;
}
function bindPlay(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-yt]');
    if (!b) return;
    const f = document.createElement('iframe');
    f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(b.dataset.yt)}?autoplay=1&rel=0`;
    f.title = b.getAttribute('aria-label') || 'فيديو';
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    f.allowFullscreen = true;
    b.replaceWith(f);
  });
}
async function works() {
  try {
    const r = await fetch('/api/showcase');
    if (!r.ok) return [];
    return (await r.json()).items || [];
  } catch {
    return [];
  }
}
export async function initWorksStrip() {
  const sec = $('#works');
  if (!sec) return;
  const items = (await works()).filter((x) => x.kind !== 'short').slice(0, 3);
  if (!items.length) return;
  $('.works-row', sec).innerHTML = items.map(workCard).join('');
  bindPlay(sec);
  sec.hidden = false;
}
export async function initShowcase() {
  const grid = $('[data-works]');
  const items = await works();
  const vids = items.filter((x) => x.kind !== 'short');
  const shorts = items.filter((x) => x.kind === 'short');
  grid.innerHTML = vids.map(workCard).join('');
  grid.hidden = !vids.length;
  if (shorts.length) {
    $('[data-shorts]').innerHTML = shorts.map(workCard).join('');
    $('.sc-shorts-wrap').hidden = false;
  }
  $('[data-works-empty]').hidden = items.length > 0;
  bindPlay($('.sc'));
}

// ---------- دليل التثبيت ----------
export function initInstall(info) {
  const params = new URLSearchParams(location.search);
  const card = $('.dl-card');
  const state = $('[data-dl-state]');
  const title = $('[data-dl-title]');
  const ok = isWindows && !isMobile;
  if (!ok) $('.os-note').hidden = false;
  info.then((d) => {
    if (!d) return;
    $$('[data-dl-file]').forEach((el) => (el.textContent = d.file));
    $$('[data-dl-size]').forEach((el) => (el.textContent = `${Math.round(d.size / 1048576)} MB · اكتمل`));
    if (!card.classList.contains('going')) state.textContent = `الإصدار ${d.version} · ${Math.round(d.size / 1048576)} MB · ويندوز 10 و11`;
  });
  if (params.get('start') === '1' && ok) {
    title.textContent = 'التحميل بدأ.';
    card.classList.add('going');
    state.textContent = 'يبدأ التحميل خلال لحظات… إذا لم يبدأ، اضغط «تحميل».';
    setTimeout(() => {
      location.href = '/download';
      history.replaceState(null, '', '/install/');
    }, 900);
  }
  // رسالة حماية ويندوز: المؤشر يضغط «More info» ثم «Run anyway»
  const ss = $('[data-ss]');
  if (ss && !reduced) {
    let vis = false;
    let running = false;
    watchView(ss, (v) => {
      vis = v;
      if (v && !running) loop();
    });
    const go = (el) => {
      const r = el.getBoundingClientRect();
      const b = ss.getBoundingClientRect();
      ss.style.setProperty('--cx', `${r.left - b.left + r.width / 2}px`);
      ss.style.setProperty('--cy', `${r.top - b.top + r.height / 2}px`);
    };
    async function loop() {
      running = true;
      while (vis) {
        ss.classList.remove('s2');
        $$('.hl', ss).forEach((x) => x.classList.remove('hl'));
        ss.style.setProperty('--cx', '85%');
        ss.style.setProperty('--cy', '30%');
        await sleep(900);
        const more = $('.ss-more', ss);
        go(more);
        await sleep(1000);
        more.classList.add('hl');
        await sleep(700);
        ss.classList.add('s2');
        const run = $('.ss-run', ss);
        await sleep(500);
        go(run);
        await sleep(1000);
        run.classList.add('hl');
        await sleep(2200);
      }
      running = false;
    }
  }
  // شاشة التفعيل: الكود ينكتب
  const gate = $('.mock-gate');
  if (gate && !reduced) {
    const out = $('.mg-type', gate);
    const code = '4KQ7-M2XD-9PRA';
    let vis = false;
    let running = false;
    watchView(gate, (v) => {
      vis = v;
      if (v && !running) loop();
    });
    async function loop() {
      running = true;
      while (vis) {
        gate.classList.remove('ready');
        out.textContent = '';
        await sleep(700);
        for (let i = 1; i <= code.length; i++) {
          out.textContent = code.slice(0, i);
          await sleep(90);
        }
        gate.classList.add('ready');
        await sleep(2600);
      }
      running = false;
    }
  }
  $$('.sg').forEach((s) => watchView(s, (v) => s.classList.toggle('in-view', v), 0.3));
}

// ---------- سجل التحديثات ----------
export async function initChangelog() {
  const list = $('[data-releases]');
  const df = new Intl.DateTimeFormat('ar-IQ-u-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' });
  try {
    const r = await fetch('/api/releases');
    const d = await r.json();
    if (!r.ok || !d.items || !d.items.length) throw new Error('empty');
    list.innerHTML = d.items
      .map(
        (it, i) => `<li class="cl-item reveal in" id="v${esc(it.version)}">
        <div class="cl-side"><span class="cl-v">${esc(it.version)}</span><span class="cl-d">${it.date ? df.format(new Date(it.date)) : ''}</span>${i === 0 ? '<span class="cl-new">أحدث إصدار</span>' : ''}</div>
        <div class="cl-body">${it.html}${i === 0 ? '<div class="cl-dl"><a class="btn btn-ink btn-sm" href="/install/?start=1" data-download><span>تحميل هذا الإصدار</span><span class="btn-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19.5h14" /></svg></span></a></div>' : ''}</div>
      </li>`,
      )
      .join('');
  } catch {
    list.innerHTML = '<li class="cl-err">تعذّر تحميل سجل التحديثات الآن. يمكنك رؤية كل الإصدارات على <a href="https://github.com/Zi27t/tinystudio-releases/releases" rel="noopener">GitHub</a>.</li>';
  }
}

// ---------- مركز المساعدة ----------
const norm = (s) =>
  s
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[گ]/g, 'ك');
export function initHelp() {
  const q = $('[data-help-q]');
  const arts = $$('.hp-art');
  const toc = $$('.hp-toc a');
  const empty = $('[data-help-empty]');
  const count = $('[data-help-count]');
  const idx = arts.map((a) => norm(a.textContent));
  const run = () => {
    const words = norm(q.value.trim()).split(/\s+/).filter(Boolean);
    let shown = 0;
    arts.forEach((a, i) => {
      const hit = !words.length || words.every((w) => idx[i].includes(w));
      a.hidden = !hit;
      toc[i] && toc[i].classList.toggle('dim', !hit);
      if (hit) shown++;
    });
    empty.hidden = shown > 0;
    count.textContent = words.length ? `${shown} من ${arts.length} مواضيع` : `${arts.length} موضوعًا`;
  };
  q.addEventListener('input', run);
  run();
  addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== q && !/input|textarea|select/i.test(document.activeElement.tagName)) {
      e.preventDefault();
      q.focus();
    }
  });
  // الموضوع الحالي بالقائمة الجانبية
  const io = new IntersectionObserver(
    (es) => {
      for (const e of es)
        if (e.isIntersecting) {
          const i = arts.indexOf(e.target);
          toc.forEach((t, j) => t.classList.toggle('on', j === i));
        }
    },
    { rootMargin: '-30% 0px -60% 0px' },
  );
  arts.forEach((a) => io.observe(a));
}
