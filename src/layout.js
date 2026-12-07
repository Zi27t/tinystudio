// TinyStudio 0.5: الثيمات، مساحات العمل، أحجام اللوحات وتكبيرها، زوم الشاشة، وإدخال التايمكود

// ---------- الثيم ----------
const THEMES = { black: 'أسود', gray: 'رصاصي', white: 'أبيض' };
function setTheme(name) {
  if (!THEMES[name]) name = 'gray';
  document.documentElement.dataset.theme = name;
  localStorage.setItem('ts5-theme', name);
  syncChrome();
  cssCache.clear();
  if (S.view === 'studio') renderTimeline(), (MET.dirty = true), drawMeters();
  toast(`الثيم: ${THEMES[name]}`);
}

// ---------- شكل الواجهة: كلاسيكي أو زجاجي ----------
const UI_STYLES = { classic: 'كلاسيكي', mac: 'حديث (مثل ماك)' };
const ACCENTS = { blue: '#0a84ff', purple: '#bf5af2', pink: '#ff375f', orange: '#ff9f0a', green: '#30d158', graphite: '#8e8e93', gold: '#e5a84f' };
function setAccent(name) {
  if (!ACCENTS[name]) name = 'blue';
  document.documentElement.dataset.accent = name;
  localStorage.setItem('ts5-accent', name);
  cssCache.clear();
  if (S.view === 'studio') renderTimeline(), (MET.dirty = true), drawMeters();
}
// يخبر النافذة بالثيم والواجهة (لون أزرار النافذة، والزجاج الحقيقي من ويندوز 11)
async function syncChrome() {
  const r = document.documentElement;
  try {
    const res = await ts.setChrome({ theme: r.dataset.theme, ui: r.dataset.ui });
    const g = res && res.glassNative ? 'native' : 'css';
    r.dataset.glass = g;
    localStorage.setItem('ts5-glass', g);
  } catch {}
}
function setUiStyle(name) {
  if (name === 'glass') name = 'mac';
  if (!UI_STYLES[name]) name = 'classic';
  document.documentElement.dataset.ui = name;
  localStorage.setItem('ts5-ui', name);
  // لون التمييز الافتراضي لكل واجهة (إذا المستخدم ما اختار لون بنفسه)
  if (!localStorage.getItem('ts5-accent')) document.documentElement.dataset.accent = name === 'mac' ? 'blue' : 'gold';
  syncChrome();
  cssCache.clear();
  if (S.view === 'studio') renderTimeline(), (MET.dirty = true), drawMeters();
  toast(`الواجهة: ${UI_STYLES[name]}`);
}

// ---------- وضع توفير الطاقة ----------
// يطفي التضبيب والحركات، وينزّل جودة المعاينة لنص (للابتوبات والأجهزة الضعيفة)
function setEco(on) {
  const r = document.documentElement;
  r.dataset.eco = on ? '1' : '';
  localStorage.setItem('ts5-eco', on ? '1' : '');
  if (typeof applyQuality === 'function') applyQuality();
  toast(on ? 'وضع توفير الطاقة: شغّال' : 'وضع توفير الطاقة: طافي');
}
syncChrome();

// ---------- مساحات العمل ----------
const root = document.documentElement;
const WS = {
  edit: { side: 400, tl: 330, tab: 'inspector' },
  elements: { side: 470, tl: 250, tab: 'layers', adv: true },
  color: { side: 440, tl: 290, tab: 'inspector', lib: 'effects', open: 'الألوان' },
  audio: { side: 400, tl: 430, tab: 'mixer', lib: 'media' },
  claude: { side: 560, tl: 280, tab: 'claude' },
};
let curWS = localStorage.getItem('ts5-ws') || 'edit';
function wsSizes(name) {
  try {
    return { ...WS[name], ...JSON.parse(localStorage.getItem('ts5-ws-' + name) || '{}') };
  } catch {
    return { ...WS[name] };
  }
}
function applySizes(z) {
  root.style.setProperty('--side-w', `${z.side}px`);
  root.style.setProperty('--tl-h', `${z.tl}px`);
}
function setWorkspace(name, quiet) {
  if (!WS[name]) name = 'edit';
  curWS = name;
  localStorage.setItem('ts5-ws', name);
  const z = wsSizes(name);
  applySizes(z);
  $$('#wspaces [data-ws]').forEach((b) => b.classList.toggle('on', b.dataset.ws === name));
  unmaximize();
  if (S.view === 'studio') {
    selectSideTab(z.tab);
    if (z.lib) selectLibTab(z.lib);
    if (z.open)
      setTimeout(() => {
        const sec = $$('#inspector details.isec').find((d) => d.querySelector('summary').textContent.includes(z.open));
        if (sec) (sec.open = true), sec.scrollIntoView({ block: 'nearest' });
      }, 30);
    if (z.adv && !ADV.on) {
      const m = mainTrack();
      const c = m && E.edl && E.edl.clips.find((k) => k.track === m.id && P.frame >= k.start && P.frame < k.start + k.dur);
      if (c && c.type === 'shot') enterAdvanced(c);
    }
    if (!quiet) setTimeout(() => (renderTimeline(), updateXform(), updateSafe(), drawElBox()), 30);
  }
}
$('#wspaces').onclick = (e) => {
  const b = e.target.closest('[data-ws]');
  if (b) setWorkspace(b.dataset.ws);
};
setWorkspace(curWS, true);

// ---------- الفواصل ----------
$$('.splitter').forEach((sp) => {
  sp.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const side = sp.dataset.split === 'side';
    const v = side ? 'side-w' : 'tl-h';
    const start = parseFloat(getComputedStyle(root).getPropertyValue('--' + v));
    const sx = e.clientX;
    const sy = e.clientY;
    const lim = side ? [260, Math.max(300, window.innerWidth - 480)] : [150, Math.max(200, window.innerHeight - 300)];
    sp.classList.add('drag');
    const move = (ev) => {
      // اللوحة الجانبية يمين (RTL): السحب لليسار يكبّرها
      const val = clamp(side ? start + (sx - ev.clientX) : start + (sy - ev.clientY), ...lim);
      root.style.setProperty('--' + v, val + 'px');
      updateXform();
      drawElBox();
    };
    const up = () => {
      sp.classList.remove('drag');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const z = wsSizes(curWS);
      z[side ? 'side' : 'tl'] = Math.round(parseFloat(getComputedStyle(root).getPropertyValue('--' + v)));
      localStorage.setItem('ts5-ws-' + curWS, JSON.stringify({ side: z.side, tl: z.tl }));
      renderTimeline();
      updateXform();
      updateSafe();
      drawElBox();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
});
window.addEventListener('resize', () => S.view === 'studio' && (renderTimeline(), drawElBox()));

// ---------- تكبير اللوحة الي تحت الماوس (`) ----------
let lastPointer = { x: 0, y: 0 };
window.addEventListener('pointermove', (e) => (lastPointer = { x: e.clientX, y: e.clientY }), { passive: true });
function unmaximize() {
  const ws = $('#workspace');
  if (!ws.classList.contains('has-max')) return false;
  ws.classList.remove('has-max');
  $$('.panel.maxed').forEach((p) => p.classList.remove('maxed'));
  return true;
}
function toggleMaximize() {
  if (unmaximize()) return setTimeout(relayout, 20);
  const el = document.elementFromPoint(lastPointer.x, lastPointer.y);
  const panel = el && el.closest('#workspace > .panel');
  if (!panel) return toast('حط الماوس فوق لوحة واضغط ` حتى تتكبر', true);
  $('#workspace').classList.add('has-max');
  panel.classList.add('maxed');
  setTimeout(relayout, 20);
}
function relayout() {
  renderTimeline();
  updateXform();
  updateSafe();
  drawElBox();
}

// ---------- زوم الشاشة ----------
let monZoom = 'fit';
function applyMonZoom() {
  const st = $('#vp-stage');
  const vp = $('#viewport');
  if (monZoom === 'fit') {
    st.classList.add('fit');
    st.style.width = st.style.height = '';
    vp.classList.remove('zoomed');
  } else {
    const z = +monZoom;
    st.classList.remove('fit');
    st.style.width = `${Math.round(P.width * z)}px`;
    st.style.height = `${Math.round(P.height * z)}px`;
    vp.classList.add('zoomed');
  }
  setTimeout(relayout, 30);
}
$('#mon-zoom').onchange = () => {
  monZoom = $('#mon-zoom').value;
  applyMonZoom();
};
$('#vp-stage').classList.add('fit');
$('#viewport').addEventListener('scroll', () => drawElBox(), { passive: true });

// ---------- جودة المعاينة ----------
// مثل Playback Resolution ببريمير: نص أو ربع ترسم الصورة بدقة أقل (أخف على كروت الشاشة الضعيفة).
// وضع التوفير ينزلها لنص. التصدير ما يتأثر، دائماً بالجودة الكاملة
const PQ = { base: [1, 0.5, 0.25].includes(+localStorage.getItem('ts5-quality')) ? +localStorage.getItem('ts5-quality') : 1 };
function previewQuality() {
  let q = PQ.base;
  if (document.documentElement.dataset.eco === '1') q = Math.min(q, 0.5);
  return q;
}
function applyQuality() {
  if (P.ready) cmd('quality', { q: previewQuality() });
}
$('#mon-quality').value = String(PQ.base);
$('#mon-quality').onchange = () => {
  PQ.base = +$('#mon-quality').value;
  localStorage.setItem('ts5-quality', String(PQ.base));
  applyQuality();
};

// ---------- خطوط الإرشاد ----------
function setGuides(on) {
  show($('#guides'), on);
  $('#btn-guides').classList.toggle('on', on);
  localStorage.setItem('ts5-guides', on ? '1' : '');
  updateSafe();
}
$('#btn-guides').onclick = () => setGuides($('#guides').classList.contains('hidden'));
$('#guides').innerHTML = '<i class="g3 v1"></i><i class="g3 v2"></i><i class="g3 h1"></i><i class="g3 h2"></i><i class="gc v"></i><i class="gc h"></i>';
if (localStorage.getItem('ts5-guides')) setGuides(true);

// ---------- إدخال التايمكود ----------
function parseTimecode(txt, fps) {
  txt = String(txt || '').trim();
  if (!txt) return null;
  const rel = txt.match(/^([+-])\s*(\d+)$/);
  if (rel) return P.frame + (rel[1] === '+' ? 1 : -1) * +rel[2];
  const parts = txt.split(/[:;.]/).map((x) => +x);
  if (parts.some((x) => isNaN(x))) return null;
  if (parts.length === 1) return parts[0];
  while (parts.length < 4) parts.unshift(0);
  const [h, m, s2, f] = parts.slice(-4);
  return ((h * 60 + m) * 60 + s2) * fps + f;
}
$('#tc-box').onclick = () => {
  const box = $('#tc-box');
  if (box.querySelector('input')) return;
  const input = document.createElement('input');
  input.className = 'tc-input';
  input.value = fmtTC(P.frame, P.fps);
  box.appendChild(input);
  input.focus();
  input.select();
  const done = (ok) => {
    if (ok) {
      const f = parseTimecode(input.value, P.fps);
      if (f != null) seek(f);
    }
    input.remove();
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter') e.preventDefault(), done(true);
    if (e.key === 'Escape') e.preventDefault(), done(false);
    e.stopPropagation();
  };
  input.onblur = () => done(false);
};
