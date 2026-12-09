// TinyStudio 0.5: تايملاين متعدد المسارات (مثل برامج المونتاج)
// كل تعديل يغيّر edit.json، يوصل للمشغّل فوراً، وينحفظ تلقائياً
const E = {
  edl: null, file: null, base: null, baseChanged: false,
  sel: new Set(), undo: [], redo: [],
  ppf: 1, fitted: false, tool: 'select', ripple: true, snap: true,
  clipboard: null, peaks: new Map(), drag: false,
};
const tlScroll = $('#tl-scroll');
const tlContent = $('#tl-content');
const tracksEl = $('#tracks');
const headsEl = $('#tl-heads');
const RULER_H = 28;

// ---------- قراءة ----------
const tracks = () => (E.edl ? E.edl.tracks : []);
const trackById = (id) => tracks().find((t) => t.id === id);
const clipById = (id) => (E.edl ? E.edl.clips.find((c) => c.id === id) : null);
const clipsOn = (id) => E.edl.clips.filter((c) => c.track === id);
const trackH = (t) => t.h || (t.kind === 'audio' ? 52 : 58);
const kindOf = (c) => (c.type === 'audio' ? 'audio' : 'video');
const mainTrack = () => tracks().find((t) => t.main) || tracks().find((t) => t.kind === 'video');
function edlEnd() {
  let end = 0;
  if (E.edl) for (const c of E.edl.clips) end = Math.max(end, c.start + c.dur);
  return end;
}
const hasKf = (c) => c.kf && Object.values(c.kf).some((k) => k && k.length);
const hasFx = (c) => {
  const p = c.props || {};
  return Object.entries(p).some(([k, v]) => v !== ({ x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, brightness: 1, contrast: 1, saturate: 1, blur: 0 })[k]);
};
function clipLabel(c) {
  if (c.type === 'shot') return c.ref;
  if (c.type === 'text') return c.text || 'نص';
  if (c.type === 'solid') return 'لون';
  return c.label || (c.src ? c.src.split(/[\\/]/).pop() : c.type);
}
const SHOT_BLUES = ['#3a6aa8', '#34609b', '#4174b5', '#2f5a91', '#3d6fae', '#365f96'];
function clipColor(c) {
  if (c.lc) return `--cc:${c.lc}`;
  if (c.type === 'shot') {
    // 1.3: لون اللقطات من الثيم المخصص
    const custom = cssVar('--shot-clip', '');
    if (custom) return `--cc:${custom}`;
    const m = String(c.ref).match(/^([A-Za-z]*\d+)[-_.]/);
    let h = 0;
    for (const ch of m ? m[1] : 'x') h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return `--cc:${SHOT_BLUES[h % SHOT_BLUES.length]}`;
  }
  if (c.type === 'audio') {
    const customA = cssVar('--audio-clip', '');
    if (customA) return `--cc:${customA}`;
    const i = tracks().filter((t) => t.kind === 'audio').findIndex((t) => t.id === c.track);
    return `--cc:${['#2c8457', '#3a7a3c', '#5f8a34', '#2f7a6a'][Math.max(0, i) % 4]}`;
  }
  return `--cc:${{ text: '#8257c4', image: '#2b847d', video: '#2f6f9a', solid: '#5a5a64' }[c.type] || '#555'}`;
}

// ---------- تعديل وتراجع وحفظ ----------
// سجل التراجع يحفظ الفرق بين كل خطوة والخطوة الي بعدها بس (مو نسخة كاملة من الحلقة ويه كل تعديل).
// آخر خطوة بالسجل تبقى نسخة كاملة؛ الي قبلها كل وحدة {d: {p, x, m}}: تنبني من الخطوة الي فوكها
// (أول p حرف + m + آخر x حرف)
function histDiff(from, to) {
  const n = Math.min(from.length, to.length);
  let p = 0;
  while (p < n && from.charCodeAt(p) === to.charCodeAt(p)) p++;
  let x = 0;
  while (x < n - p && from.charCodeAt(from.length - 1 - x) === to.charCodeAt(to.length - 1 - x)) x++;
  return { p, x, m: to.slice(p, to.length - x) };
}
const histApply = (from, d) => from.slice(0, d.p) + d.m + from.slice(from.length - d.x);
function histPush(stack, it) {
  const top = stack[stack.length - 1];
  if (top && top.s != null) {
    top.d = histDiff(it.s, top.s);
    delete top.s;
  }
  stack.push(it);
}
function histPop(stack) {
  const it = stack.pop();
  const top = stack[stack.length - 1];
  if (top && top.s == null && top.d) {
    top.s = histApply(it.s, top.d);
    delete top.d;
  }
  return it;
}
function pushUndo(before, label) {
  histPush(E.undo, { s: before || JSON.stringify(E.edl), label: label || E.nextLabel || 'تعديل', t: Date.now() });
  E.nextLabel = null;
  if (E.undo.length > 300) E.undo.shift();
  E.redo = [];
  if (typeof renderHistory === 'function') renderHistory();
}
let saveTimer = null;
function setSaveState(t) {
  $('#save-state').textContent = t;
}
function scheduleSave() {
  setSaveState('غير محفوظ');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    if (!E.edl) return;
    await ts.saveEdl(E.edl);
    setSaveState('محفوظ');
  }, 350);
}
let syncQueued = false;
function syncPlayer() {
  if (syncQueued) return;
  syncQueued = true;
  requestAnimationFrame(() => {
    syncQueued = false;
    if (E.edl) cmd('edl', { edl: typeof previewEdl === 'function' ? previewEdl() : E.edl });
    const w = syncWaiters;
    syncWaiters = [];
    w.forEach((f) => f());
  });
}
// أوامر تحتاج آخر نسخة من المونتاج بالمشغّل (مثل مكان العنصر) تنرسل بعد التعديلات المعلّقة
let syncWaiters = [];
function afterSync(fn) {
  if (syncQueued) syncWaiters.push(fn);
  else fn();
}
function commit() {
  if (!E.edl) return;
  E.edl.edited = true;
  pruneTransitions();
  E.sel = new Set([...E.sel].filter((id) => clipById(id)));
  renderTimeline();
  syncPlayer();
  scheduleSave();
  onSelectionChanged();
  if (E.elSel) requestElRectSoon();
  if (typeof ADV !== 'undefined' && (ADV.on || S.sideTab === 'layers')) refreshLayersSoon();
}
function edit(fn, label) {
  if (!E.edl) return;
  pushUndo(undefined, label);
  fn(E.edl);
  commit();
}
const undoState = (it) => (typeof it === 'string' ? { s: it, label: 'تعديل', t: 0 } : it);
function undo() {
  if (!E.undo.length) return;
  const it = undoState(histPop(E.undo));
  histPush(E.redo, { s: JSON.stringify(E.edl), label: it.label, t: it.t });
  E.edl = JSON.parse(it.s);
  commit();
  if (typeof renderHistory === 'function') renderHistory();
}
function redo() {
  if (!E.redo.length) return;
  const it = undoState(histPop(E.redo));
  histPush(E.undo, { s: JSON.stringify(E.edl), label: it.label, t: it.t });
  E.edl = JSON.parse(it.s);
  commit();
  if (typeof renderHistory === 'function') renderHistory();
}

// ---------- التحديد ----------
function clearSubSelection() {
  if (E.elSel || E.trSel) {
    E.elSel = null;
    E.trSel = null;
    show($('#elbox'), false);
    tracksEl.querySelectorAll('.trn.sel').forEach((el) => el.classList.remove('sel'));
  }
}
function selectOnly(id) {
  clearSubSelection();
  E.sel = new Set(id ? [id] : []);
  renderSelection();
}
function toggleSel(id) {
  clearSubSelection();
  E.sel.has(id) ? E.sel.delete(id) : E.sel.add(id);
  renderSelection();
}
function renderSelection() {
  tracksEl.querySelectorAll('.clip').forEach((el) => el.classList.toggle('sel', E.sel.has(el.dataset.id)));
  onSelectionChanged();
}
const selected = () => [...E.sel].map(clipById).filter(Boolean);

// ---------- الرسم ----------
function headHtml(t) {
  const off = t.kind === 'audio' ? t.muted : t.hidden;
  const tg = typeof isTarget === 'function' && isTarget(t);
  return `<div class="head ${t.kind} ${tg ? 'targeted' : ''}" data-track="${t.id}" style="height:${trackH(t)}px">
    <button class="tid ${t.main ? 'main' : ''} ${tg ? 'on' : ''}" data-act="target" title="استهداف المسار: القص (Ctrl+K) وQ وW وLift وExtract تشتغل على المسارات المستهدفة">${esc(t.id)}</button>
    <span class="tname" title="دبل كلك لتغيير الاسم">${esc(t.name || '')}</span>
    <button class="hb ${off ? 'on' : ''}" data-act="vis" title="${t.kind === 'audio' ? 'كتم المسار' : 'إخفاء المسار'}">${t.kind === 'audio' ? '<b>M</b>' : icon(off ? 'eye-off' : 'eye')}</button>
    ${t.kind === 'audio' ? `<button class="hb solo ${t.solo ? 'on' : ''}" data-act="solo" title="عزل: تسمع هذا المسار بس"><b>S</b></button>` : ''}
    <button class="hb ${t.locked ? 'on' : ''}" data-act="lock" title="قفل المسار">${icon(t.locked ? 'lock' : 'unlock')}</button>
    <div class="hresize" title="اسحب لتغيير ارتفاع المسار"></div>
  </div>`;
}
function clipHtml(c) {
  const x = c.start * E.ppf;
  const w = Math.max(3, c.dur * E.ppf);
  const badges = [c.reverse ? '⟲' : '', c.speed && c.speed !== 1 ? `${Math.round(c.speed * 100)}%` : '', hasKf(c) ? '◆' : '', hasFx(c) || (c.fx && Object.keys(c.fx).length) ? 'fx' : '', c.type === 'shot' && Object.keys(elOverrides(c.ref)).length ? '✎' : '', c.group ? '🔗' : ''].filter(Boolean).join(' ');
  const h = trackH(trackById(c.track) || {}) - 6;
  const audio = c.type === 'audio';
  const fl = (audio ? c.fadeIn : c.tin && c.tin.type && c.tin.type !== 'none' ? c.tin.dur : 0) || 0;
  const fr = (audio ? c.fadeOut : c.tout && c.tout.type && c.tout.type !== 'none' ? c.tout.dur : 0) || 0;
  // 1.3: صورة اللقطة وحالتها (shots13.js)
  const shot13 = c.type === 'shot' && typeof shotDecor === 'function';
  return `<div class="clip ${c.type} ${E.sel.has(c.id) ? 'sel' : ''} ${w < 46 ? 'narrow' : ''} ${c.disabled ? 'disabled' : ''} ${shot13 ? shotClass(c) : ''}" data-id="${c.id}" style="left:${x}px;width:${w}px;${clipColor(c)}">${shot13 ? shotDecor(c) : ''}
    <div class="cl-label"><span class="cl-name">${esc(clipLabel(c))}</span>${badges ? `<span class="cl-badge">${esc(badges)}</span>` : ''}</div>
    ${fl ? `<div class="fade l" style="width:${Math.min(w, fl * E.ppf)}px"></div>` : ''}${fr ? `<div class="fade r" style="width:${Math.min(w, fr * E.ppf)}px"></div>` : ''}
    <div class="fh l" title="سحب: تلاشي البداية"></div><div class="fh r" title="سحب: تلاشي النهاية"></div>
    ${typeof rubberHtml === 'function' && c.type !== 'shot' ? rubberHtml(c, w, h) : ''}
    <div class="edge l"></div><div class="edge r"></div></div>`;
}
function renderTimeline() {
  if (!E.edl) {
    tracksEl.innerHTML = '';
    headsEl.innerHTML = '';
    return;
  }
  const width = Math.max(tlScroll.clientWidth, (edlEnd() + P.fps * 12) * E.ppf);
  tlContent.style.width = `${width}px`;
  headsEl.innerHTML =
    `<div class="head ruler-head"><span>${E.edl.clips.length} مقطع</span></div>` +
    tracks().map(headHtml).join('') +
    `<div class="head add-row"><button data-add="video">+ فيديو</button><button data-add="audio">+ صوت</button></div>`;
  tracksEl.innerHTML = tracks()
    .map((t) => `<div class="trk ${t.kind} ${t.locked ? 'locked' : ''} ${(t.kind === 'audio' ? t.muted : t.hidden) ? 'off' : ''}" data-track="${t.id}" style="height:${trackH(t)}px">${t.kind === 'audio' ? '<canvas class="wave"></canvas>' : ''}${clipsOn(t.id).map(clipHtml).join('')}</div>`)
    .join('');
  renderTransitions();
  if (typeof drawIO === 'function') drawIO();
  drawRuler();
  drawWaves();
  updatePlayhead(false);
  markCurrent(true);
  $('#tl-undo').disabled = !E.undo.length;
  $('#tl-redo').disabled = !E.redo.length;
  $('#tl-info').textContent = `${fmtTC(edlEnd(), P.fps)}`;
  syncZoomSlider();
  if (typeof requestThumbs === 'function') requestThumbs();
}
// تحديث خفيف أثناء السحب (مكان وحجم المقاطع بس)
function renderLight() {
  for (const el of tracksEl.querySelectorAll('.clip')) {
    const c = clipById(el.dataset.id);
    if (!c) continue;
    if (el.parentElement.dataset.track !== c.track) return renderTimeline();
    el.style.left = `${c.start * E.ppf}px`;
    el.style.width = `${Math.max(3, c.dur * E.ppf)}px`;
  }
  drawWaves();
}

// نغيّر حجم اللوحة بس إذا تغيّر فعلاً (تغيير width يمسح ذاكرتها ويحجز وحدة جديدة، وهذا كان يصير ويه كل سكرول)
function canvasFit(cv, h) {
  const dpr = window.devicePixelRatio || 1;
  const w = tlScroll.clientWidth;
  const pw = Math.max(1, Math.round(w * dpr));
  const ph = Math.round(h * dpr);
  if (cv.width !== pw || cv.height !== ph) {
    cv.width = pw;
    cv.height = ph;
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
  }
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w };
}
function niceStep(pxPerSec) {
  return [1 / 30, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => s * pxPerSec >= 90) || 900;
}
function drawRuler() {
  const { ctx, w } = canvasFit($('#ruler-canvas'), RULER_H);
  const pxSec = E.ppf * P.fps;
  const left = tlScroll.scrollLeft;
  const step = niceStep(pxSec);
  const minor = step / 5;
  ctx.clearRect(0, 0, w, RULER_H);
  ctx.font = '10px "Cascadia Mono", Consolas, monospace';
  ctx.textBaseline = 'top';
  for (let t = Math.floor(left / pxSec / minor) * minor; t * pxSec - left < w + 60; t += minor) {
    const x = Math.round(t * pxSec - left) + 0.5;
    const major = Math.abs(t / step - Math.round(t / step)) < 1e-6;
    ctx.strokeStyle = major ? cssVar('--ruler-major', '#55555e') : cssVar('--ruler-minor', '#36363d');
    ctx.beginPath();
    ctx.moveTo(x, major ? 15 : 21);
    ctx.lineTo(x, RULER_H);
    ctx.stroke();
    if (major) {
      ctx.fillStyle = cssVar('--ruler-text', '#8b8b95');
      ctx.fillText(fmtTC(Math.round(t * P.fps), P.fps), x + 4, 4);
    }
  }
  const iorng = typeof ioRange === 'function' ? ioRange() : null;
  if (iorng) {
    const x0 = iorng[0] * E.ppf - left;
    const x1 = iorng[1] * E.ppf - left;
    ctx.fillStyle = 'rgba(64, 160, 255, 0.28)';
    ctx.fillRect(x0, 0, x1 - x0, RULER_H);
    ctx.fillStyle = '#4aa3ff';
    if (io().i != null) ctx.fillRect(x0, 0, 2, RULER_H);
    if (io().o != null) ctx.fillRect(x1 - 2, 0, 2, RULER_H);
  }
  for (const m of (E.edl && E.edl.markers) || []) {
    const x = m.f * E.ppf - left;
    if (x < -10 || x > w + 10) continue;
    ctx.fillStyle = m.color || '#ffb340';
    ctx.beginPath();
    ctx.moveTo(x - 5, 16);
    ctx.lineTo(x + 5, 16);
    ctx.lineTo(x + 5, 23);
    ctx.lineTo(x, 27);
    ctx.lineTo(x - 5, 23);
    ctx.closePath();
    ctx.fill();
  }
}
async function needPeaks(src) {
  if (E.peaks.has(src)) return E.peaks.get(src);
  E.peaks.set(src, 'loading');
  const b64 = await ts.peaks(src);
  if (!b64) return E.peaks.set(src, null), null;
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  E.peaks.set(src, arr);
  drawWaves();
  return arr;
}
function drawWaves() {
  if (!E.edl) return;
  const left = tlScroll.scrollLeft;
  for (const trk of tracksEl.querySelectorAll('.trk.audio')) {
    const t = trackById(trk.dataset.track);
    const cv = trk.querySelector('canvas.wave');
    if (!cv || !t) continue;
    const h = trackH(t);
    const { ctx, w } = canvasFit(cv, h);
    ctx.clearRect(0, 0, w, h);
    for (const c of clipsOn(t.id)) {
      if (!c.src) continue;
      const x0 = c.start * E.ppf - left;
      const x1 = x0 + c.dur * E.ppf;
      if (x1 < 0 || x0 > w) continue;
      const pk = E.peaks.get(c.src);
      if (pk === undefined) needPeaks(c.src);
      if (!pk || pk === 'loading') continue;
      const mid = h / 2 + 6;
      const amp = (h - 22) / 2;
      ctx.fillStyle = c.disabled ? 'rgba(210, 255, 225, 0.2)' : 'rgba(210, 255, 225, 0.55)';
      const g = Math.pow(10, (c.volume || 0) / 20);
      // كل أعمدة الموجة بمسار واحد ورسمة وحدة (بدل رسمة لكل بكسل)
      ctx.beginPath();
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(w, x1); x++) {
        const f0 = (x + left) / E.ppf - c.start;
        const f1 = (x + 1 + left) / E.ppf - c.start;
        const i0 = Math.floor((((c.in || 0) + f0 * (c.speed || 1)) / P.fps) * 50);
        const i1 = Math.max(i0 + 1, Math.floor((((c.in || 0) + f1 * (c.speed || 1)) / P.fps) * 50));
        let m = 0;
        for (let i = i0; i < i1 && i < pk.length; i++) if (pk[i] > m) m = pk[i];
        const a = Math.min(amp, (m / 255) * amp * g);
        ctx.rect(x, mid - a, 1, Math.max(1, a * 2));
      }
      ctx.fill();
    }
  }
}
tlScroll.addEventListener('scroll', () => {
  drawRuler();
  drawWaves();
  headsEl.scrollTop = tlScroll.scrollTop;
});

// ---------- المؤشر ----------
function updatePlayhead(follow) {
  const x = P.frame * E.ppf;
  $('#playhead').style.left = `${x}px`;
  const tc = fmtTC(P.frame, P.fps);
  $('#tc-tl').textContent = tc;
  if (follow && P.playing && !E.drag) {
    const l = tlScroll.scrollLeft;
    const w = tlScroll.clientWidth;
    if (x > l + w - 60 || x < l) tlScroll.scrollLeft = Math.max(0, x - 100);
  }
}
let lastCur = null;
function markCurrent(force) {
  if (!E.edl) return;
  const m = mainTrack();
  const c = m && E.edl.clips.find((k) => k.track === m.id && P.frame >= k.start && P.frame < k.start + k.dur);
  const id = c ? c.id : null;
  if (id === lastCur && !force) return;
  tracksEl.querySelectorAll('.clip.cur').forEach((el) => el.classList.remove('cur'));
  if (id) {
    const el = tracksEl.querySelector(`.clip[data-id="${id}"]`);
    if (el) el.classList.add('cur');
  }
  lastCur = id;
  $('#viewer-title').textContent = c ? `${clipLabel(c)} · ${fmtTC(P.frame - c.start, P.fps)}` : 'البرنامج';
  if (typeof advFollow === 'function') advFollow();
  if (typeof markShotList === 'function') markShotList(c ? c.ref : null);
}

// ---------- الزوم ----------
const frameAt = (clientX) => Math.max(0, (clientX - tlContent.getBoundingClientRect().left) / E.ppf);
function zoomBounds() {
  const total = Math.max(edlEnd(), P.fps * 5);
  const fit = (tlScroll.clientWidth - 30) / total;
  return { min: Math.min(fit, 0.01), max: 14, fit };
}
function setZoom(ppf, anchorX) {
  const { min, max } = zoomBounds();
  const old = E.ppf;
  E.ppf = clamp(ppf, min, max);
  const ax = anchorX == null ? P.frame * old - tlScroll.scrollLeft : anchorX;
  const f = (tlScroll.scrollLeft + ax) / old;
  renderTimeline();
  tlScroll.scrollLeft = Math.max(0, f * E.ppf - ax);
  drawRuler();
  drawWaves();
}
function fitTimeline() {
  if (!tlScroll.clientWidth || !E.edl) return;
  E.ppf = zoomBounds().fit;
  E.fitted = true;
  renderTimeline();
  tlScroll.scrollLeft = 0;
}
function syncZoomSlider() {
  const { min, max } = zoomBounds();
  $('#tl-zoom').value = String(Math.round(clamp((Math.log(E.ppf) - Math.log(min)) / (Math.log(max) - Math.log(min)), 0, 1) * 100));
}
$('#tl-zoom').oninput = () => {
  const { min, max } = zoomBounds();
  setZoom(Math.exp(Math.log(min) + (+$('#tl-zoom').value / 100) * (Math.log(max) - Math.log(min))));
};
$('#tl-zoom-in').onclick = () => setZoom(E.ppf * 1.6);
$('#tl-zoom-out').onclick = () => setZoom(E.ppf / 1.6);
$('#tl-fit').onclick = fitTimeline;
tlScroll.addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey || e.altKey) {
      e.preventDefault();
      setZoom(E.ppf * (e.deltaY < 0 ? 1.25 : 0.8), e.clientX - tlScroll.getBoundingClientRect().left);
    } else if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      tlScroll.scrollLeft += e.deltaY;
    }
  },
  { passive: false },
);

// ---------- الالتقاط ----------
function snapPoints(exclude) {
  const pts = [0, P.frame];
  for (const c of E.edl.clips) if (!exclude.has(c.id)) pts.push(c.start, c.start + c.dur);
  for (const m of E.edl.markers || []) pts.push(m.f);
  return pts;
}
function snapTo(f, pts) {
  if (!E.snap) return null;
  const th = 9 / E.ppf;
  let best = null;
  for (const p of pts) {
    const d = Math.abs(p - f);
    if (d < th && (!best || d < best.d)) best = { p, d };
  }
  return best ? best.p : null;
}
function snapLine(f) {
  const el = $('#snapline');
  if (f == null) return show(el, false);
  el.style.left = `${f * E.ppf}px`;
  show(el, true);
}

// ---------- السحب ----------
function track(onMove, onUp) {
  E.drag = true;
  const move = (ev) => onMove(ev);
  const up = (ev) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    E.drag = false;
    tip(null);
    snapLine(null);
    onUp && onUp(ev);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}
function rippleShift(fromFrame, delta, exceptIds) {
  for (const c of E.edl.clips) {
    const t = trackById(c.track);
    if (exceptIds.has(c.id) || !t || t.locked) continue;
    if (c.start >= fromFrame - 0.5) c.start = Math.max(0, c.start + delta);
  }
}
function packMain() {
  const m = mainTrack();
  if (!m) return;
  let a = 0;
  E.edl.clips
    .filter((c) => c.track === m.id)
    .sort((x, y) => x.start - y.start)
    .forEach((c) => ((c.start = a), (a += c.dur)));
}
function startTrim(c, side, e, forceRipple) {
  const before = JSON.stringify(E.edl);
  const o = { start: c.start, dur: c.dur, in: c.in || 0 };
  const sp = c.speed || 1;
  const t = trackById(c.track);
  const ripple = (E.ripple && t.main) || !!forceRipple;
  const maxSrc = (c.type === 'audio' || c.type === 'video') && c.srcDur ? c.srcDur : Infinity;
  const pts = snapPoints(new Set([c.id]));
  const followers = ripple ? E.edl.clips.filter((k) => k.id !== c.id && k.start >= o.start + o.dur - 0.5 && !trackById(k.track).locked && (t.main || k.track === c.track)).map((k) => [k, k.start]) : [];
  const sx = e.clientX;
  let changed = false;
  track(
    (ev) => {
      let d = Math.round((ev.clientX - sx) / E.ppf);
      let sl = null;
      if (side === 'r') {
        let end = o.start + o.dur + d;
        const s = snapTo(end, pts);
        if (s != null) (end = s), (sl = s);
        let dur = Math.max(2, end - o.start);
        if (maxSrc !== Infinity) dur = Math.min(dur, Math.floor((maxSrc - o.in) / sp));
        c.dur = dur;
        followers.forEach(([k, s0]) => (k.start = s0 + (dur - o.dur)));
      } else if (ripple) {
        d = clamp(d, -Math.floor(o.in / sp), o.dur - 2);
        c.in = o.in + d * sp;
        c.dur = o.dur - d;
        followers.forEach(([k, s0]) => (k.start = s0 - d));
      } else {
        let st = o.start + d;
        const s = snapTo(st, pts);
        if (s != null) (st = s), (sl = s);
        st = clamp(st, Math.max(0, o.start - Math.floor(o.in / sp)), o.start + o.dur - 2);
        c.start = st;
        c.in = o.in + (st - o.start) * sp;
        c.dur = o.dur - (st - o.start);
      }
      changed = c.dur !== o.dur || c.start !== o.start || (c.in || 0) !== o.in;
      snapLine(sl);
      tip(`المدة ${secs(c.dur, P.fps)}ث · ${fmtTC(c.start, P.fps)} → ${fmtTC(c.start + c.dur, P.fps)}`, ev.clientX, ev.clientY);
      renderLight();
      syncPlayer();
    },
    () => {
      if (!changed) return;
      pushUndo(before);
      commit();
    },
  );
}
function startSlip(c, e) {
  const before = JSON.stringify(E.edl);
  const o = c.in || 0;
  const sp = c.speed || 1;
  const maxSrc = (c.type === 'audio' || c.type === 'video') && c.srcDur ? c.srcDur : Infinity;
  const sx = e.clientX;
  track(
    (ev) => {
      const d = Math.round((ev.clientX - sx) / E.ppf);
      c.in = clamp(o - d * sp, 0, maxSrc === Infinity ? 1e9 : Math.max(0, maxSrc - c.dur * sp));
      tip(`زحلقة: بداية المصدر ${secs(c.in, P.fps)}ث`, ev.clientX, ev.clientY);
      drawWaves();
      syncPlayer();
    },
    () => {
      if ((c.in || 0) === o) return;
      pushUndo(before);
      commit();
    },
  );
}
function startFade(c, side, e) {
  const before = JSON.stringify(E.edl);
  const el = tracksEl.querySelector(`.clip[data-id="${c.id}"]`);
  const r = el.getBoundingClientRect();
  const audio = c.type === 'audio';
  track(
    (ev) => {
      const px = side === 'l' ? ev.clientX - r.left : r.right - ev.clientX;
      const f = clamp(Math.round(px / E.ppf), 0, Math.floor(c.dur / 2));
      if (audio) c[side === 'l' ? 'fadeIn' : 'fadeOut'] = f;
      else {
        const key = side === 'l' ? 'tin' : 'tout';
        const cur = c[key] && c[key].type && c[key].type !== 'none' ? c[key].type : 'fade';
        c[key] = { type: f ? cur : 'none', dur: f };
      }
      tip(`${side === 'l' ? 'دخول' : 'خروج'} ${secs(f, P.fps)}ث`, ev.clientX, ev.clientY);
      renderTimeline();
      syncPlayer();
    },
    () => {
      pushUndo(before);
      commit();
    },
  );
}
function startMove(c, e) {
  const before = JSON.stringify(E.edl);
  const moving = selected();
  const dupAlt = e.altKey;
  let duped = false;
  const orig = new Map(moving.map((m) => [m.id, { start: m.start, track: m.track }]));
  const t0 = trackById(c.track);
  const reorder = E.ripple && t0.main && moving.length === 1;
  const pts = snapPoints(new Set(moving.map((m) => m.id)));
  const sx = e.clientX;
  const sy = e.clientY;
  let moved = false;
  let insertAt = null;
  const minStart = Math.min(...moving.map((m) => m.start));
  track(
    (ev) => {
      if (!moved && Math.abs(ev.clientX - sx) < 4 && Math.abs(ev.clientY - sy) < 6) return;
      moved = true;
      if (dupAlt && !duped) {
        duped = true;
        for (const m of moving) E.edl.clips.push({ ...clone(m), id: uid(), start: orig.get(m.id).start, track: orig.get(m.id).track });
        renderTimeline();
      }
      const d0 = Math.round((ev.clientX - sx) / E.ppf);
      if (reorder) {
        const f = frameAt(ev.clientX);
        const seq = clipsOn(t0.id).filter((k) => k.id !== c.id).sort((a, b) => a.start - b.start);
        let idx = seq.length;
        for (let i = 0; i < seq.length; i++) if (f < seq[i].start + seq[i].dur / 2) { idx = i; break; }
        insertAt = idx;
        const x = idx < seq.length ? seq[idx].start : seq.length ? seq[seq.length - 1].start + seq[seq.length - 1].dur : 0;
        snapLine(x);
        c.start = orig.get(c.id).start + d0;
        renderLight();
        tip(`نقل ${clipLabel(c)} ${idx < seq.length ? 'قبل ' + clipLabel(seq[idx]) : 'للآخر'}`, ev.clientX, ev.clientY);
        return;
      }
      let d = d0;
      const o = orig.get(c.id);
      const sA = snapTo(o.start + d, pts);
      const sB = snapTo(o.start + c.dur + d, pts);
      let sl = null;
      if (sA != null) (d = sA - o.start), (sl = sA);
      else if (sB != null) (d = sB - c.dur - o.start), (sl = sB);
      d = Math.max(d, -minStart);
      // تغيير المسار: نفس النوع
      const rowY = ev.clientY - tracksEl.getBoundingClientRect().top;
      let acc = 0;
      let overTrack = null;
      for (const t of tracks()) {
        if (rowY >= acc && rowY < acc + trackH(t)) overTrack = t;
        acc += trackH(t);
      }
      const sameKind = tracks().filter((t) => t.kind === t0.kind);
      const shift = overTrack && overTrack.kind === t0.kind && !overTrack.locked ? sameKind.indexOf(overTrack) - sameKind.indexOf(t0) : 0;
      for (const m of moving) {
        const om = orig.get(m.id);
        m.start = om.start + d;
        const list = tracks().filter((t) => t.kind === trackById(om.track).kind);
        const ni = clamp(list.findIndex((t) => t.id === om.track) + shift, 0, list.length - 1);
        if (!list[ni].locked) m.track = list[ni].id;
      }
      snapLine(sl);
      tip(`${fmtTC(c.start, P.fps)}${shift ? ' · ' + c.track : ''}`, ev.clientX, ev.clientY);
      renderLight();
      syncPlayer();
    },
    (ev) => {
      if (!moved) {
        if (!ev.shiftKey && !ev.ctrlKey) selectOnly(c.id);
        return;
      }
      if (reorder && insertAt != null) {
        const seq = clipsOn(t0.id).filter((k) => k.id !== c.id).sort((a, b) => a.start - b.start);
        seq.splice(insertAt, 0, c);
        if (dupAlt) E.nextLabel = 'تكرار بالسحب';
        let a = 0;
        seq.forEach((k) => ((k.start = a), (a += k.dur)));
      }
      pushUndo(before);
      commit();
    },
  );
}
function startMarquee(e) {
  const box = $('#marquee');
  const r0 = tlContent.getBoundingClientRect();
  const x0 = e.clientX - r0.left;
  const y0 = e.clientY - r0.top;
  let moved = false;
  const base = e.shiftKey || e.ctrlKey ? new Set(E.sel) : new Set();
  track(
    (ev) => {
      const x1 = ev.clientX - r0.left;
      const y1 = ev.clientY - r0.top;
      if (!moved && Math.abs(x1 - x0) < 4 && Math.abs(y1 - y0) < 4) return;
      moved = true;
      const L = Math.min(x0, x1);
      const T = Math.min(y0, y1);
      const W = Math.abs(x1 - x0);
      const H = Math.abs(y1 - y0);
      Object.assign(box.style, { left: `${L}px`, top: `${T}px`, width: `${W}px`, height: `${H}px` });
      show(box, true);
      const sel = new Set(base);
      for (const el of tracksEl.querySelectorAll('.clip')) {
        const r = el.getBoundingClientRect();
        const cx = r.left - r0.left;
        const cy = r.top - r0.top;
        if (cx < L + W && cx + r.width > L && cy < T + H && cy + r.height > T) sel.add(el.dataset.id);
      }
      E.sel = sel;
      tracksEl.querySelectorAll('.clip').forEach((el) => el.classList.toggle('sel', E.sel.has(el.dataset.id)));
    },
    (ev) => {
      show(box, false);
      if (!moved) {
        E.sel = base;
        renderSelection();
        seek(frameAt(ev.clientX));
      } else onSelectionChanged();
    },
  );
}
function startScrub(e) {
  seek(frameAt(e.clientX));
  track((ev) => seek(frameAt(ev.clientX)));
}
function startRange(e) {
  const a = frameAt(e.clientX);
  const r = $('#range');
  const paint = (b) => {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    r.style.left = `${lo * E.ppf}px`;
    r.style.width = `${(hi - lo) * E.ppf}px`;
    show(r, true);
    return [Math.round(lo), Math.round(hi)];
  };
  paint(a);
  track(
    (ev) => {
      const [lo, hi] = paint(frameAt(ev.clientX));
      tip(`${fmtTC(lo, P.fps)} – ${fmtTC(hi, P.fps)}`, ev.clientX, ev.clientY);
    },
    (ev) => {
      const [lo, hi] = paint(frameAt(ev.clientX));
      if (hi - lo < 2) return show(r, false);
      setTarget({ kind: 'range', from: lo, to: hi });
      selectSideTab('claude');
      $('#note').focus();
    },
  );
}

tracksEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !E.edl) return;
  const trnEl = e.target.closest('.trn');
  if (trnEl) return selectTransition(trnEl.dataset.tr);
  const clipEl = e.target.closest('.clip');
  const trkEl = e.target.closest('.trk');
  if (!trkEl) return;
  const t = trackById(trkEl.dataset.track);
  if (E.tool === 'hand') return startHand(e);
  if (E.tool === 'zoom') return setZoom(E.ppf * (e.altKey ? 1 / 1.6 : 1.6), e.clientX - tlScroll.getBoundingClientRect().left);
  if (E.tool === 'track') {
    const f = frameAt(e.clientX);
    clearSubSelection();
    const back = e.altKey;
    E.sel = new Set(E.edl.clips.filter((k) => (e.shiftKey ? k.track === t.id : true) && (back ? k.start < f : k.start + k.dur > f) && !trackById(k.track).locked).map((k) => k.id));
    renderSelection();
    const first = selected().sort((a, b) => a.start - b.start)[0];
    if (first) return startMove(first, { clientX: e.clientX, clientY: e.clientY, altKey: false });
    return;
  }
  if (clipEl) {
    const c = clipById(clipEl.dataset.id);
    if (E.tool === 'razor') {
      if (e.shiftKey) {
        const f = Math.round(frameAt(e.clientX));
        const list = E.edl.clips.filter((k) => !trackById(k.track).locked && f > k.start + 1 && f < k.start + k.dur - 1);
        return list.length && edit(() => list.forEach((k) => splitClip(k, f)), 'قص بكل المسارات');
      }
      return razor(c, frameAt(e.clientX));
    }
    if (t.locked) return selectOnly(c.id);
    if (E.tool === 'pen' && !e.target.classList.contains('edge')) {
      if (!E.sel.has(c.id)) selectOnly(c.id);
      return startPen(c, clipEl, e);
    }
    if (e.target.classList.contains('edge')) {
      if (!E.sel.has(c.id)) selectOnly(c.id);
      const side = e.target.classList.contains('l') ? 'l' : 'r';
      if (E.tool === 'roll') return startRoll(c, side, e);
      if (E.tool === 'rate') return startRateStretch(c, side, e);
      return startTrim(c, side, e, E.tool === 'ripple');
    }
    if (e.target.classList.contains('fh')) return startFade(c, e.target.classList.contains('l') ? 'l' : 'r', e);
    if (e.shiftKey || e.ctrlKey) toggleSel(c.id);
    else if (!E.sel.has(c.id)) selectOnly(c.id);
    if (!e.altKey) expandGroups(), renderSelection();
    if (E.tool === 'slip') return startSlip(c, e);
    if (E.tool === 'slide') return startSlide(c, e);
    return startMove(c, e);
  }
  startMarquee(e);
});
tracksEl.addEventListener('dblclick', (e) => {
  const el = e.target.closest('.clip');
  if (!el) return;
  const c = clipById(el.dataset.id);
  if (c.type === 'shot' && typeof enterAdvanced === 'function') return enterAdvanced(c);
  if (P.frame < c.start || P.frame >= c.start + c.dur) seek(c.start);
  selectSideTab('inspector');
});
tracksEl.addEventListener('pointermove', (e) => {
  const rl = $('#razorline');
  if (E.tool !== 'razor' || E.drag) return show(rl, false);
  rl.style.left = `${frameAt(e.clientX) * E.ppf}px`;
  show(rl, true);
});
tracksEl.addEventListener('pointerleave', () => show($('#razorline'), false));
$('#ruler').addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  e.shiftKey ? startRange(e) : startScrub(e);
});
$('#ruler').addEventListener('dblclick', (e) => {
  const m = markerAt(frameAt(e.clientX));
  if (m) editMarker(m);
});
$('#ruler').addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const f = Math.round(frameAt(e.clientX));
  const m = markerAt(f);
  openMenu(e.clientX, e.clientY, [
    ...(m
      ? [
          { label: 'تسمية العلامة…', icon: 'marker', fn: () => editMarker(m) },
          ...['#ffb340', '#ff5c5c', '#4aa3ff', '#4cd964', '#b47cff'].map((col, i) => ({ label: ['برتقالي', 'أحمر', 'أزرق', 'أخضر', 'بنفسجي'][i], fn: () => edit(() => (m.color = col), 'لون العلامة') })),
          { label: 'حذف العلامة', icon: 'trash', fn: () => edit((edl) => (edl.markers = edl.markers.filter((x) => x !== m)), 'حذف علامة') },
          '-',
        ]
      : []),
    { label: 'نقطة بداية هنا', key: keyOf('markIn'), fn: () => setIn(f) },
    { label: 'نقطة نهاية هنا', key: keyOf('markOut'), fn: () => setOut(f) },
    { label: 'مسح In/Out', key: keyOf('clearIO'), fn: () => clearIO() },
    { label: 'علامة هنا', icon: 'marker', key: keyOf('addMarker'), fn: () => (seek(f), addMarker()) },
  ]);
});

// ---------- العمليات ----------
function razor(c, frame) {
  frame = Math.round(frame);
  if (frame <= c.start + 1 || frame >= c.start + c.dur - 1) return;
  edit(() => splitClip(c, frame));
}
function splitClip(c, frame) {
  const left = c.dur > 0 ? frame - c.start : 0;
  const right = clone(c);
  right.id = uid();
  right.start = frame;
  right.dur = c.dur - left;
  right.in = (c.in || 0) + left * (c.speed || 1);
  if (right.kf) for (const k of Object.keys(right.kf)) right.kf[k] = right.kf[k].map((x) => ({ ...x, f: x.f - left }));
  right.tin = { type: 'none', dur: 0 };
  right.fadeIn = 0;
  c.dur = left;
  c.tout = { type: 'none', dur: 0 };
  c.fadeOut = 0;
  E.edl.clips.push(right);
  return right;
}
function splitAtPlayhead() {
  if (!E.edl) return;
  const f = Math.round(P.frame);
  let targets = selected().filter((c) => f > c.start && f < c.start + c.dur);
  // بدون تحديد: نقسم لقطة المسار الرئيسي بس (مثل الشفرة بـ Final Cut)، حتى ما ينقسم الفويس
  if (!targets.length) targets = E.edl.clips.filter((c) => f > c.start && f < c.start + c.dur && trackById(c.track).main && !trackById(c.track).locked);
  if (!targets.length) return toast('المؤشر مو فوق أي مقطع', true);
  edit(() => targets.forEach((c) => splitClip(c, f)));
}
function deleteSelected(forceRipple) {
  const list = selected().filter((c) => !trackById(c.track).locked);
  if (!list.length) return;
  edit((edl) => {
    for (const c of list.sort((a, b) => b.start - a.start)) {
      edl.clips = edl.clips.filter((k) => k.id !== c.id);
      const main = trackById(c.track).main;
      if (forceRipple || (E.ripple && main)) {
        if (main) rippleShift(c.start + c.dur, -c.dur, new Set());
        else for (const k of edl.clips) if (k.track === c.track && k.start >= c.start + c.dur) k.start -= c.dur;
      }
    }
    E.sel = new Set();
  });
}
function copySelected() {
  const list = selected();
  if (!list.length) return;
  const min = Math.min(...list.map((c) => c.start));
  E.clipboard = list.map((c) => ({ ...clone(c), _off: c.start - min }));
  toast(`انتسخ ${list.length} مقطع`);
}
function paste(at) {
  if (!E.clipboard || !E.edl) return;
  const f = Math.round(at == null ? P.frame : at);
  edit((edl) => {
    const total = Math.max(...E.clipboard.map((c) => c._off + c.dur));
    const main = mainTrack();
    if (E.ripple && E.clipboard.some((c) => c.track === main.id)) {
      // نقسم اللقطة تحت المؤشر وندفع الباقي
      const under = edl.clips.find((c) => c.track === main.id && f > c.start && f < c.start + c.dur);
      if (under) splitClip(under, f);
      rippleShift(f, total, new Set());
    }
    E.sel = new Set();
    for (const c of E.clipboard) {
      const n = clone(c);
      delete n._off;
      n.id = uid();
      n.start = f + c._off;
      if (!trackById(n.track)) n.track = n.type === 'audio' ? tracks().find((t) => t.kind === 'audio').id : main.id;
      edl.clips.push(n);
      E.sel.add(n.id);
    }
  });
}
function duplicateSelected() {
  const list = selected();
  if (!list.length) return;
  copySelected();
  paste(Math.max(...list.map((c) => c.start + c.dur)));
}
function addMarker() {
  edit((edl) => {
    edl.markers = edl.markers || [];
    const f = Math.round(P.frame);
    const i = edl.markers.findIndex((m) => Math.abs(m.f - f) < 2);
    if (i >= 0) edl.markers.splice(i, 1);
    else edl.markers.push({ f, label: '', color: '#ffb340' });
  });
}
function freeTrack(kind, start, dur, prefer) {
  const list = tracks().filter((t) => t.kind === kind && !t.locked && !(kind === 'video' && t.main));
  const order = prefer ? [trackById(prefer), ...list].filter(Boolean) : list;
  for (const t of order) if (!clipsOn(t.id).some((c) => c.start < start + dur && c.start + c.dur > start)) return t.id;
  return addTrack(kind, true);
}
function addTrack(kind, silent) {
  const n = tracks().filter((t) => t.kind === kind).length + 1;
  let id = `${kind === 'audio' ? 'A' : 'V'}${n}`;
  while (trackById(id)) id += "'";
  const t = { id, kind, name: kind === 'audio' ? 'صوت' : 'طبقة' };
  if (kind === 'video') E.edl.tracks.unshift(t);
  else E.edl.tracks.push(t);
  if (!silent) commit();
  return id;
}
function addClip(c, opts = {}) {
  edit((edl) => {
    c.id = uid();
    c.start = Math.round(c.start);
    if (!c.track) c.track = freeTrack(kindOf(c), c.start, c.dur, opts.prefer);
    edl.clips.push(c);
    E.sel = new Set([c.id]);
  });
  if (opts.inspect) selectSideTab('inspector');
}
function addText(at) {
  const f = at == null ? P.frame : at;
  addClip({ type: 'text', text: 'نص جديد', start: f, dur: Math.round(P.fps * 3), style: { size: 84, weight: 700, color: '#ffffff', shadow: true }, props: {}, tin: { type: 'fade', dur: Math.round(P.fps * 0.3) }, tout: { type: 'fade', dur: Math.round(P.fps * 0.3) } }, { prefer: 'V3', inspect: true });
}

// ---------- رؤوس المسارات ----------
headsEl.addEventListener('click', (e) => {
  const add = e.target.closest('[data-add]');
  if (add) return edit(() => addTrack(add.dataset.add, true));
  const b = e.target.closest('.hb');
  if (!b) return;
  const t = trackById(b.closest('.head').dataset.track);
  edit(() => {
    if (b.dataset.act === 'lock') t.locked = !t.locked;
    else if (b.dataset.act === 'target') t.target = !isTarget(t);
    else if (b.dataset.act === 'solo') t.solo = !t.solo;
    else if (t.kind === 'audio') t.muted = !t.muted;
    else t.hidden = !t.hidden;
  }, 'رأس المسار');
});
headsEl.addEventListener('click', (e) => {
  const b = e.target.closest('.tid[data-act="target"]');
  if (!b) return;
  const t = trackById(b.closest('.head').dataset.track);
  edit(() => (t.target = !isTarget(t)), 'استهداف المسار');
});
headsEl.addEventListener('pointerdown', (e) => {
  const hr = e.target.closest('.hresize');
  if (!hr) return;
  e.preventDefault();
  const t = trackById(hr.closest('.head').dataset.track);
  const before = JSON.stringify(E.edl);
  const h0 = trackH(t);
  const sy = e.clientY;
  track(
    (ev) => {
      t.h = clamp(Math.round(h0 + ev.clientY - sy), 30, 220);
      renderTimeline();
    },
    () => (pushUndo(before, 'ارتفاع المسار'), commit()),
  );
});
headsEl.addEventListener('dblclick', (e) => {
  const n = e.target.closest('.tname');
  if (!n) return;
  const t = trackById(n.closest('.head').dataset.track);
  const input = document.createElement('input');
  input.className = 'tname-edit';
  input.value = t.name || '';
  n.replaceWith(input);
  input.focus();
  input.select();
  const done = () => edit(() => (t.name = input.value.trim()));
  input.addEventListener('blur', done, { once: true });
  input.addEventListener('keydown', (ev) => ev.key === 'Enter' && input.blur());
});
headsEl.addEventListener('contextmenu', (e) => {
  const h = e.target.closest('.head[data-track]');
  if (!h) return;
  e.preventDefault();
  const t = trackById(h.dataset.track);
  const empty = !clipsOn(t.id).length;
  openMenu(e.clientX, e.clientY, [
    { label: 'مسار أطول', icon: 'plus', fn: () => edit(() => (t.h = trackH(t) + 16)) },
    { label: 'مسار أقصر', fn: () => edit(() => (t.h = Math.max(34, trackH(t) - 16))) },
    '-',
    { label: empty ? 'حذف المسار' : 'حذف المسار (فرّغه أول)', icon: 'trash', disabled: !empty || t.main, fn: () => edit((edl) => (edl.tracks = edl.tracks.filter((k) => k.id !== t.id))) },
  ]);
});

// ---------- قائمة المقطع ----------
tracksEl.addEventListener('contextmenu', (e) => {
  const el = e.target.closest('.clip');
  if (!el) return;
  e.preventDefault();
  const c = clipById(el.dataset.id);
  if (!E.sel.has(c.id)) selectOnly(c.id);
  const speed = (v) => () =>
    edit(() => {
      const end = (c.in || 0) + c.dur * (c.speed || 1);
      c.speed = v;
      c.dur = Math.max(2, Math.round((end - (c.in || 0)) / v));
    });
  openMenu(e.clientX, e.clientY, [
    ...(c.type === 'shot' ? [{ label: 'تعديل متقدم للعناصر', icon: 'target', key: 'Tab', fn: () => enterAdvanced(c) }] : []),
    { label: 'الخصائص', icon: 'settings', fn: () => selectSideTab('inspector') },
    { label: 'ملاحظة لـ Claude على هذا المقطع', icon: 'note', fn: () => (setTarget({ kind: 'clip', id: c.id }), selectSideTab('claude'), $('#note').focus()) },
    '-',
    { label: 'قص عند المؤشر', icon: 'scissors', key: keyOf('addEdit'), fn: () => addEdit(false) },
    { label: c.disabled ? 'تفعيل المقطع' : 'تعطيل المقطع', key: keyOf('enable'), fn: toggleEnable },
    { label: 'السرعة والمدة…', key: keyOf('speed'), fn: openSpeedDialog },
    {
      label: 'انتقال مع اللقطة التالية',
      icon: 'transition',
      fn: () => {
        const next = adjacentPairs(c.track).find(([a]) => a.id === c.id);
        if (!next) return toast('ما في لقطة ملاصقة بعدها', true);
        let tr;
        edit(() => (tr = addTransition(next[0], next[1], 'dissolve')));
        selectTransition(tr.id);
      },
    },
    ...(c.type === 'shot' ? [{ label: 'عناصر هاي اللقطة', icon: 'target', fn: () => (seek(c.start + Math.floor(c.dur / 2)), selectSideTab('inspector'), setTimeout(() => requestElementList(c.ref), 250)) }] : []),
    { label: 'قص', key: keyOf('cut'), fn: cutSelected },
    { label: 'نسخ', icon: 'copy', key: keyOf('copy'), fn: copySelected },
    { label: 'لصق الخصائص', key: keyOf('pasteAttrs'), fn: pasteAttributes, disabled: !E.clipboard },
    { label: 'تكرار', key: keyOf('duplicate'), fn: duplicateSelected },
    { label: 'حذف', icon: 'trash', key: keyOf('delete'), fn: () => deleteSelected(false) },
    { label: 'حذف وسد الفراغ', key: keyOf('rippleDelete'), fn: () => deleteSelected(true) },
    '-',
    { label: c.group ? 'فك التجميع / الربط' : 'تجميع المحدد', key: keyOf(c.group ? 'ungroup' : 'group'), fn: c.group ? ungroupSelected : groupSelected },
    ...(c.type === 'video' && !c.mute && !c.group ? [{ label: 'فصل الصوت (Unlink)', key: keyOf('link'), fn: toggleLink }] : []),
    { label: 'لون التسمية…', fn: () => setTimeout(() => openMenu(e.clientX, e.clientY, LABEL_COLORS.map(([col, name]) => ({ label: name, fn: () => setLabelColor(col) }))), 0) },
    '-',
    { label: 'سرعة 50%', fn: speed(0.5) },
    { label: 'سرعة 100%', fn: speed(1) },
    { label: 'سرعة 150%', fn: speed(1.5) },
    { label: 'سرعة 200%', fn: speed(2) },
    '-',
    { label: 'إعادة تعيين الخصائص', icon: 'reset', fn: () => edit(() => (delete c.props, delete c.kf, (c.tin = { type: 'none', dur: 0 }), (c.tout = { type: 'none', dur: 0 }))) },
  ]);
});

// ---------- السحب من المكتبة ----------
function dropInfo(e) {
  const rowY = e.clientY - tracksEl.getBoundingClientRect().top;
  let acc = 0;
  for (const t of tracks()) {
    if (rowY >= acc && rowY < acc + trackH(t)) return { track: t, frame: frameAt(e.clientX) };
    acc += trackH(t);
  }
  return { track: null, frame: frameAt(e.clientX) };
}
tracksEl.addEventListener('dragover', (e) => {
  if (!e.dataTransfer.types.includes('application/x-tinystudio')) return;
  e.preventDefault();
  const { frame } = dropInfo(e);
  snapLine(frame);
});
tracksEl.addEventListener('dragleave', () => snapLine(null));
tracksEl.addEventListener('drop', (e) => {
  const raw = e.dataTransfer.getData('application/x-tinystudio');
  snapLine(null);
  if (!raw) return;
  e.preventDefault();
  const { track: t, frame } = dropInfo(e);
  const item = JSON.parse(raw);
  if (item.kind === 'transition') return dropTransition(item, e);
  if (item.kind === 'effect') return dropEffect(item, e);
  if (item.kind === 'sound') return typeof dropSound === 'function' && dropSound(item, t, Math.round(frame));
  const clip = clipFromItem(item, Math.round(frame));
  if (!clip) return;
  const okTrack = t && t.kind === kindOf(clip) && !t.locked && !t.main;
  addClip(clip, { prefer: okTrack ? t.id : null });
});
