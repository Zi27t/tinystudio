// بطاقات المزايا التفاعلية + «طريقة العمل» المثبّتة
import { $, $$, sleep, onView, watchView, reduced, finePointer, clamp } from './util.js';

export function initBento() {
  const bento = $('.bento');
  if (!bento) return;
  const cards = $$('.card', bento);
  cards.forEach((c) => watchView(c, (v) => c.classList.toggle('in-view', v), 0.3));

  // ضوء ذهبي يتبع الماوس + ميلان خفيف
  if (finePointer && !reduced) {
    cards.forEach((c) => {
      const core = $('.core', c);
      let raf = 0;
      c.addEventListener('pointermove', (e) => {
        const r = c.getBoundingClientRect();
        const x = e.clientX - r.left;
        const y = e.clientY - r.top;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          core.style.setProperty('--mx', `${x}px`);
          core.style.setProperty('--my', `${y}px`);
          const rx = (y / r.height - 0.5) * -3;
          const ry = (x / r.width - 0.5) * 3;
          c.style.transform = `perspective(1400px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-2px)`;
        });
      });
      c.addEventListener('pointerleave', () => {
        cancelAnimationFrame(raf);
        c.style.transform = '';
      });
    });
  }

  shorts($('.b-shorts'));
  editor($('.b-edit'));
  publish($('.b-pub'));
  voice($('.b-voice'));
  sound($('.b-sound'));
  brand($('.b-brand'));
  ask($('.b-ask'));
  context($('.b-ctx'));
}

// ---------- الشورتس: أفقي ↔ عمودي، وترجمة كلمة كلمة ----------
function shorts(card) {
  if (!card) return;
  const frame = $('.sh-frame', card);
  const btns = $$('.seg button', card);
  const words = $$('.sh-cap span', card);
  let auto = true;
  const set = (v) => {
    frame.classList.toggle('v', v);
    btns.forEach((b) => {
      const on = (b.dataset.ar === 'v') === v;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
  };
  btns.forEach((b) =>
    b.addEventListener('click', () => {
      auto = false;
      set(b.dataset.ar === 'v');
    }),
  );
  let vis = false;
  watchView(card, (v) => (vis = v));
  let w = 0;
  let tick = 0;
  setInterval(() => {
    if (!vis || document.hidden) return;
    words.forEach((s, i) => s.classList.toggle('on', i === w));
    w = (w + 1) % (words.length + 2);
    if (auto && ++tick % 12 === 0) set(!frame.classList.contains('v'));
  }, 380);
}

// ---------- المونتاج: مؤشر يُسحب، ولقطات تتبدّل ----------
function editor(card) {
  if (!card) return;
  const DUR = 16;
  const tl = $('.ed-tl', card);
  const head = $('.ed-head b', card);
  const tc = $('.ed-tc', card);
  const playBtn = $('.ed-play', card);
  const clips = $$('.ed-trk.v i', card);
  const scenes = $$('.ed-scene', card);
  const wave = $('.ed-wave', card);
  // موجة صوت ثابتة الشكل
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 70; i++) {
    const b = document.createElement('b');
    const env = 0.35 + 0.65 * Math.abs(Math.sin(i * 0.21) * Math.cos(i * 0.047));
    b.style.height = `${Math.round((0.18 + rnd() * 0.82) * env * 100)}%`;
    wave.append(b);
  }
  const bounds = clips.map((c) => [Number(c.style.getPropertyValue('--a')), Number(c.style.getPropertyValue('--b'))]);
  let t = 0;
  let playing = false;
  let userTouched = false;
  let cur = -1;
  const draw = () => {
    const w = tl.clientWidth - 16;
    head.style.setProperty('--x', ((t / DUR) * w).toFixed(1));
    const s = Math.floor(t);
    const f = Math.floor((t - s) * 30);
    tc.textContent = `00:00:${String(s).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
    const i = bounds.findIndex(([a, b]) => t >= a && t < b);
    const idx = i < 0 ? bounds.length - 1 : i;
    if (idx !== cur) {
      cur = idx;
      clips.forEach((c, j) => c.classList.toggle('on', j === idx));
      scenes.forEach((c, j) => c.classList.toggle('on', j === idx));
    }
    tl.setAttribute('aria-valuenow', t.toFixed(1));
  };
  const setPlaying = (on) => {
    playing = on;
    playBtn.classList.toggle('playing', on);
    playBtn.setAttribute('aria-label', on ? 'إيقاف' : 'تشغيل');
    if (on) loop();
  };
  let last = 0;
  let raf = 0;
  let vis = false;
  function loop(now) {
    cancelAnimationFrame(raf);
    if (!playing || !vis) return;
    if (now && last) t = (t + Math.min(0.05, (now - last) / 1000)) % DUR;
    last = now || 0;
    draw();
    raf = requestAnimationFrame(loop);
  }
  watchView(card, (v) => {
    vis = v;
    if (v && !userTouched && !reduced) setPlaying(true);
    else if (v && playing) loop();
    last = 0;
  });
  playBtn.addEventListener('click', () => {
    userTouched = true;
    last = 0;
    setPlaying(!playing);
  });
  const fromX = (x) => {
    const r = tl.getBoundingClientRect();
    t = clamp((x - r.left - 8) / (r.width - 16)) * (DUR - 0.001);
    draw();
  };
  tl.addEventListener('pointerdown', (e) => {
    userTouched = true;
    setPlaying(false);
    tl.setPointerCapture(e.pointerId);
    fromX(e.clientX);
    const move = (ev) => fromX(ev.clientX);
    const up = () => {
      tl.removeEventListener('pointermove', move);
      tl.removeEventListener('pointerup', up);
      tl.removeEventListener('pointercancel', up);
    };
    tl.addEventListener('pointermove', move);
    tl.addEventListener('pointerup', up);
    tl.addEventListener('pointercancel', up);
  });
  tl.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 0.5, ArrowLeft: -0.5, ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (step !== undefined) {
      e.preventDefault();
      userTouched = true;
      setPlaying(false);
      t = clamp(t + step, 0, DUR - 0.001);
      draw();
    } else if (e.key === ' ') {
      e.preventDefault();
      userTouched = true;
      last = 0;
      setPlaying(!playing);
    }
  });
  new ResizeObserver(draw).observe(tl);
  draw();
}

// ---------- حزمة النشر: العنوان ينكتب ----------
function publish(card) {
  if (!card) return;
  const t = $('.pub-t', card);
  const text = t.dataset.type;
  onView(card, async () => {
    for (let i = 1; i <= text.length; i++) {
      t.textContent = text.slice(0, i);
      await sleep(38);
    }
  });
}

// ---------- ملاحظة بالصوت ----------
function voice(card) {
  if (!card) return;
  const b = $('.vo', card);
  const txt = $('.vo-txt', b);
  const lines = ['كبّر العنوان شوي، وخلّه بالنص', 'أضف خريطة للعراق بعد المقدمة', 'خلّ الموسيقى أهدأ تحت الكلام'];
  let n = 0;
  let busy = false;
  b.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    b.classList.remove('done');
    b.classList.add('rec');
    await sleep(1700);
    b.classList.remove('rec');
    b.classList.add('done');
    const line = lines[n++ % lines.length];
    for (let i = 1; i <= line.length; i++) {
      txt.textContent = line.slice(0, i);
      await sleep(28);
    }
    busy = false;
  });
}

// ---------- الصوتيات: مقطع قصير مصنوع بالمتصفح ----------
function sound(card) {
  if (!card) return;
  const box = $('.snd', card);
  const btn = $('.snd-play', card);
  const wave = $('.snd-wave', card);
  for (let i = 0; i < 40; i++) {
    const b = document.createElement('b');
    b.style.height = `${Math.round(20 + Math.abs(Math.sin(i * 0.55) * Math.cos(i * 0.17)) * 80)}%`;
    b.style.animationDelay = `${-(i % 7) * 0.09}s`;
    wave.append(b);
  }
  let ctx = null;
  let stopAt = 0;
  let timer = 0;
  const stop = () => {
    box.classList.remove('playing');
    btn.classList.remove('playing');
    clearTimeout(timer);
  };
  btn.addEventListener('click', () => {
    if (box.classList.contains('playing')) {
      if (ctx) ctx.suspend();
      return stop();
    }
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      ctx.resume();
      const now = ctx.currentTime + 0.05;
      const master = ctx.createGain();
      master.gain.value = 0.11;
      master.connect(ctx.destination);
      // نغمات هادئة متتالية، مصنوعة هنا بدون ملفات صوت
      const notes = [57, 64, 69, 72, 69, 64, 60, 67];
      notes.forEach((m, i) => {
        const f = 440 * Math.pow(2, (m - 69) / 12);
        const t = now + i * 0.42;
        for (const [type, mul, g] of [['sine', 1, 0.7], ['triangle', 2, 0.12]]) {
          const o = ctx.createOscillator();
          const e = ctx.createGain();
          o.type = type;
          o.frequency.value = f * mul;
          e.gain.setValueAtTime(0, t);
          e.gain.linearRampToValueAtTime(g, t + 0.04);
          e.gain.exponentialRampToValueAtTime(0.0008, t + 1.5);
          o.connect(e).connect(master);
          o.start(t);
          o.stop(t + 1.6);
        }
      });
      stopAt = notes.length * 0.42 + 1.4;
    } catch {
      stopAt = 3.5;
    }
    box.classList.add('playing');
    btn.classList.add('playing');
    timer = setTimeout(stop, stopAt * 1000);
  });
}

// ---------- هوية القناة ----------
function brand(card) {
  if (!card) return;
  const mock = $('.brand-mock', card);
  const sw = $$('.swatches button', card);
  sw.forEach((b) =>
    b.addEventListener('click', () => {
      sw.forEach((x) => x.classList.toggle('on', x === b));
      mock.style.setProperty('--accent', b.style.getPropertyValue('--s'));
    }),
  );
}

// ---------- اسألني قبل ----------
function ask(card) {
  if (!card) return;
  const r = $('.perm-r', card);
  let timer = 0;
  $$('.perm-a button', card).forEach((b) =>
    b.addEventListener('click', () => {
      const ok = b.dataset.a === 'ok';
      r.className = `perm-r ${ok ? 'ok' : 'no'}`;
      r.textContent = ok ? '✓ سمحت مرة وحدة. Claude يكمل الحذف.' : '✕ رفضت. Claude يترك الملف ويكمل بطريقة ثانية.';
      clearTimeout(timer);
      timer = setTimeout(() => ((r.textContent = ''), (r.className = 'perm-r')), 4200);
    }),
  );
}

// ---------- مليون توكن: العدّاد ----------
function context(card) {
  if (!card) return;
  const n = $('[data-count]', card);
  const to = Number(n.dataset.count);
  onView(card, () => {
    if (reduced) return void (n.textContent = to.toLocaleString('en-US'));
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 2200);
      const e = 1 - Math.pow(1 - k, 4);
      n.textContent = Math.round(to * e).toLocaleString('en-US');
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

// ---------- طريقة العمل: الصورة المثبّتة تتبدّل ويا الخطوات ----------
export function initHow() {
  const steps = $$('.how-steps li');
  const imgs = $$('.how-visual img');
  const bar = $('.how-bar i');
  if (!steps.length) return;
  const io = new IntersectionObserver(
    (es) => {
      for (const e of es) {
        if (!e.isIntersecting) continue;
        const i = steps.indexOf(e.target);
        steps.forEach((s, j) => s.classList.toggle('on', j === i));
        imgs.forEach((s, j) => s.classList.toggle('on', j === i));
        if (bar) bar.style.transform = `scaleX(${(i + 1) / steps.length})`;
      }
    },
    { rootMargin: '-45% 0px -45% 0px' },
  );
  steps.forEach((s) => io.observe(s));
}
