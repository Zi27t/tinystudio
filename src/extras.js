// TinyStudio 0.5: السجل، الصوت (خلاط وعدادات وخفض تلقائي)، مؤثرات المقاطع، قوالب النصوص، النسخ الاحتياطية،
// الترجمة التلقائية، وسياق التحديد لـ Claude

// ================= السجل (History) =================
function renderHistory() {
  const box = $('#history');
  if (!box || S.sideTab !== 'history') return;
  const fmt = (t) => (t ? new Date(t).toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '');
  const past = E.undo.map(undoState);
  const fut = [...E.redo].map(undoState).reverse();
  const rows = [`<div class="hi-row ${past.length ? '' : 'cur'}" data-hi="0"><span class="n">0</span><span>فتح الحلقة</span></div>`];
  past.forEach((it, i) => rows.push(`<div class="hi-row ${i === past.length - 1 ? 'cur' : ''}" data-hi="${i + 1}"><span class="n">${i + 1}</span><span>${esc(it.label)}</span><span class="t">${fmt(it.t)}</span></div>`));
  fut.forEach((it, i) => rows.push(`<div class="hi-row future" data-hi="${past.length + i + 1}"><span class="n">${past.length + i + 1}</span><span>${esc(it.label)}</span><span class="t">${fmt(it.t)}</span></div>`));
  box.innerHTML = rows.join('') + `<div class="muted small" style="padding:10px 12px">اضغط على أي خطوة ترجع لها. الخطوات الرمادية تگدر ترجعها بـ ${keyOf('redo')}.</div>`;
  const cur = box.querySelector('.hi-row.cur');
  if (cur) cur.scrollIntoView({ block: 'nearest' });
}
$('#history').addEventListener('click', (e) => {
  const r = e.target.closest('[data-hi]');
  if (!r) return;
  const target = +r.dataset.hi;
  let guard = 400;
  while (E.undo.length > target && guard--) undo();
  while (E.undo.length < target && E.redo.length && guard--) redo();
  renderHistory();
});

// ================= الصوت =================
const MET = { L: 0, peak: 0, peakT: 0, last: 0 };
// مستوى المقطع عند فريم معيّن من بيانات الموجة (0..1)
function levelAt(c, f) {
  const pk = E.peaks.get(c.src);
  if (!pk || pk === 'loading') {
    if (pk === undefined) needPeaks(c.src);
    return 0;
  }
  const local = f - c.start;
  const i = Math.floor((((c.in || 0) + local * (c.speed || 1)) / P.fps) * 50);
  const v = (pk[i] || 0) / 255;
  const db = c.kf && c.kf.volume && c.kf.volume.length ? kfVal(c.kf.volume, local, c.volume || 0) : c.volume || 0;
  let g = Math.pow(10, db / 20);
  if (c.fadeIn > 0) g *= clamp(local / c.fadeIn, 0, 1);
  if (c.fadeOut > 0) g *= clamp((c.dur - local) / c.fadeOut, 0, 1);
  return v * g;
}
function trackLevel(t, f) {
  const solo = tracks().some((x) => x.kind === 'audio' && x.solo);
  if (t.muted || (solo && !t.solo)) return 0;
  const tg = Math.pow(10, (t.vol || 0) / 20);
  let s = 0;
  for (const c of clipsOn(t.id)) if (c.src && !c.disabled && f >= c.start && f < c.start + c.dur) s += levelAt(c, f);
  return s * tg;
}
const toDb = (v) => (v > 0.0001 ? 20 * Math.log10(v) : -60);
// حجم العداد محفوظ (بدل ما ينقاس ويه كل فريم)، وما نرسم من جديد إذا هو ساكت ومرسوم ساكت
let meterSize = null;
const meterObs = new ResizeObserver((es) => {
  const r = es[0].contentRect;
  meterSize = { w: r.width, h: r.height };
  MET.dirty = true;
});
function drawMeters() {
  const cv = $('#meter-canvas');
  if (!cv || !E.edl || S.view !== 'studio') return;
  if (!cv.__observed) (cv.__observed = true), meterObs.observe(cv);
  const f = Math.round(P.frame);
  let sum = 0;
  for (const t of tracks().filter((x) => x.kind === 'audio')) sum += trackLevel(t, f);
  const now = performance.now();
  const target = P.playing ? sum : 0;
  MET.L = target > MET.L ? target : MET.L * 0.82 + target * 0.18;
  if (MET.L >= MET.peak || now - MET.peakT > 1200) (MET.peak = MET.L), (MET.peakT = now);
  const silent = !P.playing && MET.L < 0.0005 && MET.peak < 0.0005;
  if (silent && MET.drawnSilent && !MET.dirty && S.sideTab !== 'mixer') return;
  const W = meterSize ? meterSize.w : cv.clientWidth;
  const H = meterSize ? meterSize.h : cv.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  const pw = Math.max(1, Math.round(W * dpr));
  const ph = Math.max(1, Math.round(H * dpr));
  if (cv.width !== pw || cv.height !== ph) (cv.width = pw), (cv.height = ph);
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  MET.drawnSilent = silent;
  MET.dirty = false;
  const y = (db) => H * (1 - (clamp(db, -60, 6) + 60) / 66);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = cssVar('--field', '#111');
  ctx.fillRect(0, 0, W, H);
  const lv = y(toDb(MET.L));
  const grad = ctx.createLinearGradient(0, H, 0, 0);
  grad.addColorStop(0, '#2fb84a');
  grad.addColorStop(0.72, '#3ad65a');
  grad.addColorStop(0.86, '#ffd60a');
  grad.addColorStop(1, '#ff453a');
  ctx.fillStyle = grad;
  const bw = (W - 3) / 2;
  ctx.fillRect(1, lv, bw, H - lv);
  ctx.fillRect(2 + bw, lv, bw, H - lv);
  ctx.fillStyle = '#fff';
  ctx.fillRect(1, y(toDb(MET.peak)), W - 2, 1);
  ctx.fillStyle = cssVar('--faint', '#666');
  for (const db of [0, -6, -12, -24, -48]) ctx.fillRect(0, y(db), 3, 1);
  $('#meter-db').textContent = MET.L > 0.001 ? Math.round(toDb(MET.L)) : '-∞';
  if (S.sideTab === 'mixer') for (const el of $$('#mixer .mx-meter i')) el.style.height = `${clamp(((toDb(trackLevel(trackById(el.dataset.t) || {}, f) * (P.playing ? 1 : 0)) + 60) / 66) * 100, 0, 100)}%`;
}
setInterval(() => P.playing && drawMeters(), 80);

function renderMixer() {
  const box = $('#mixer');
  if (!box || !E.edl) return;
  if (!feat('mixer')) return (box.innerHTML = proPanel('mixer'));
  const auds = tracks().filter((t) => t.kind === 'audio');
  box.innerHTML = `<div class="mx-strips">${auds
    .map(
      (t) => `<div class="mx-strip" data-t="${esc(t.id)}"><span class="nm">${esc(t.id)}</span><span class="sub">${esc(t.name || '')}</span>
      <div class="mx-row"><input type="range" class="mx-fader" data-vol="${esc(t.id)}" min="-40" max="12" step="0.5" value="${t.vol || 0}" /><div class="mx-meter"><i data-t="${esc(t.id)}"></i></div></div>
      <span class="mx-val">${(t.vol || 0) > 0 ? '+' : ''}${t.vol || 0} dB</span>
      <div class="mx-btns"><button class="m ${t.muted ? 'on' : ''}" data-mx="mute" title="كتم">M</button><button class="${t.solo ? 'on' : ''}" data-mx="solo" title="عزل">S</button></div></div>`,
    )
    .join('')}</div>
    <div class="mx-card"><h4>خفض الموسيقى تحت الصوت (Ducking)</h4><p>يسمع مسار التعليق، ويخفض مسار الموسيقى بس لما أكو كلام، وبتلاشي ناعم. ينحفظ ككيفريمات صوت تگدر تعدّلها بالقلم (P).</p>
      <div class="grid2"><label class="field"><span>الصوت (الكلام)</span><select id="dk-voice">${auds.map((t) => `<option value="${esc(t.id)}">${esc(t.id)} ${esc(t.name || '')}</option>`).join('')}</select></label>
      <label class="field"><span>الموسيقى</span><select id="dk-music">${auds.map((t, i) => `<option value="${esc(t.id)}" ${i === 1 ? 'selected' : ''}>${esc(t.id)} ${esc(t.name || '')}</option>`).join('')}</select></label></div>
      <div class="grid2"><label class="field"><span>كم ينخفض (dB)</span><input type="number" id="dk-amount" value="-14" step="1" max="0" min="-40" dir="ltr" /></label>
      <label class="field"><span>نعومة الدخول والخروج (ث)</span><input type="number" id="dk-fade" value="0.35" step="0.05" min="0.05" dir="ltr" /></label></div>
      <button class="primary" id="dk-run" data-icon="wand">طبّق الخفض</button></div>`;
  paintIcons(box);
  $('#dk-run').onclick = () => autoDuck($('#dk-voice').value, $('#dk-music').value, +$('#dk-amount').value, +$('#dk-fade').value);
}
$('#mixer').addEventListener('input', (e) => {
  const f = e.target.closest('[data-vol]');
  if (!f) return;
  const t = trackById(f.dataset.vol);
  t.vol = +f.value;
  f.closest('.mx-strip').querySelector('.mx-val').textContent = `${t.vol > 0 ? '+' : ''}${t.vol} dB`;
  syncPlayer();
});
$('#mixer').addEventListener('change', (e) => {
  const f = e.target.closest('[data-vol]');
  if (f) commit();
});
$('#mixer').addEventListener('click', (e) => {
  const b = e.target.closest('[data-mx]');
  if (!b) return;
  const t = trackById(b.closest('.mx-strip').dataset.t);
  edit(() => (b.dataset.mx === 'mute' ? (t.muted = !t.muted) : (t.solo = !t.solo)), 'خلاط الصوت');
  renderMixer();
});
// الخفض التلقائي: فترات الكلام من موجة الصوت، وكيفريمات على مقاطع الموسيقى
async function autoDuck(voiceId, musicId, amount = -14, fade = 0.35) {
  if (!needPro('mixer')) return;
  if (!needEdl()) return;
  voiceId = voiceId || (firstAudio() && firstAudio().id);
  const auds = tracks().filter((t) => t.kind === 'audio');
  musicId = musicId || (auds[1] && auds[1].id);
  if (!voiceId || !musicId || voiceId === musicId) return toast('اختار مسار الكلام ومسار الموسيقى (مختلفين)', true);
  const music = clipsOn(musicId).filter((c) => c.src);
  if (!music.length) return toast('ما في موسيقى على المسار المختار', true);
  const voice = clipsOn(voiceId).filter((c) => c.src && !c.disabled);
  for (const c of voice) await needPeaks(c.src);
  // فترات الكلام بفريمات الحلقة
  const end = edlEnd();
  const fps = P.fps;
  const act = new Uint8Array(end + 1);
  for (const c of voice) {
    const pk = E.peaks.get(c.src);
    if (!pk || pk === 'loading') continue;
    for (let f = c.start; f < c.start + c.dur && f <= end; f++) if (levelAt(c, f) > 0.06) act[f] = 1;
  }
  // سد الفراغات القصيرة بين الكلمات (أقل من 0.6 ث)
  const gap = Math.round(fps * 0.6);
  const runs = [];
  let s = -1;
  for (let f = 0; f <= end; f++) {
    if (act[f] && s < 0) s = f;
    if ((!act[f] || f === end) && s >= 0) {
      const e2 = f;
      if (runs.length && s - runs[runs.length - 1][1] < gap) runs[runs.length - 1][1] = e2;
      else runs.push([s, e2]);
      s = -1;
    }
  }
  if (!runs.length) return toast('ما لگيت كلام على مسار الصوت المختار', true);
  const fd = Math.max(1, Math.round(fade * fps));
  edit(() => {
    for (const c of music) {
      const base = c.volume || 0;
      const keys = [];
      for (const [a, b] of runs) {
        const la = a - c.start;
        const lb = b - c.start;
        if (lb < 0 || la > c.dur) continue;
        keys.push({ f: Math.max(0, la - fd), v: base, e: 'linear' }, { f: Math.max(0, la), v: base + amount, e: 'linear' }, { f: Math.min(c.dur, lb), v: base + amount, e: 'linear' }, { f: Math.min(c.dur, lb + fd), v: base, e: 'linear' });
      }
      keys.sort((x, y) => x.f - y.f);
      // نشيل النقاط المتكررة
      const clean = keys.filter((k, i) => i === 0 || k.f !== keys[i - 1].f || k.v !== keys[i - 1].v);
      c.kf = c.kf || {};
      if (clean.length) c.kf.volume = clean;
      else delete c.kf.volume;
    }
  }, 'خفض الموسيقى تحت الصوت');
  toast(`انخفضت الموسيقى بـ ${runs.length} مكان كلام (${amount} dB)`);
}

// ================= مؤثرات المقاطع =================
const CLIP_FX = {
  glow: { label: 'توهج', icon: 'sparkle', params: [['r', 'القوة', 0, 80, 1, 20], ['color', 'اللون', 'color', '#ffe9a0']] },
  shadow: { label: 'ظل', icon: 'square', params: [['x', 'إزاحة أفقية', -60, 60, 1, 0], ['y', 'إزاحة عمودية', -60, 60, 1, 12], ['blur', 'النعومة', 0, 80, 1, 22], ['a', 'الكثافة', 0, 1, 0.05, 0.5]] },
  crop: { label: 'قص الإطار', icon: 'frame', params: [['t', 'فوق %', 0, 50, 0.5, 0], ['r', 'يمين %', 0, 50, 0.5, 0], ['b', 'تحت %', 0, 50, 0.5, 0], ['l', 'يسار %', 0, 50, 0.5, 0]] },
  tint: { label: 'تلوين', icon: 'image', params: [['color', 'اللون', 'color', '#c98a3a'], ['a', 'الكثافة', 0, 1, 0.05, 0.35]] },
  hue: { label: 'تدوير الألوان', icon: 'refresh', params: [['deg', 'الدرجة', -180, 180, 1, 30]] },
  gray: { label: 'أبيض وأسود', icon: 'square', params: [['a', 'الكثافة', 0, 1, 0.05, 1]] },
  sepia: { label: 'صورة قديمة', icon: 'image', params: [['a', 'الكثافة', 0, 1, 0.05, 0.8]] },
  invert: { label: 'عكس الألوان', icon: 'refresh', params: [['a', 'الكثافة', 0, 1, 0.05, 1]] },
  vignette: { label: 'تعتيم الحواف', icon: 'target', params: [['a', 'الكثافة', 0, 1, 0.05, 0.6], ['size', 'المساحة الصافية', 0.2, 1, 0.05, 0.6]] },
  shake: { label: 'اهتزاز الكاميرا', icon: 'transition', params: [['amp', 'القوة (بكسل)', 0, 60, 1, 8], ['freq', 'السرعة', 0.5, 20, 0.5, 6]] },
  kenburns: { label: 'زوم بطيء (Ken Burns)', icon: 'zoom-in', params: [['from', 'من حجم', 0.5, 2, 0.01, 1], ['to', 'إلى حجم', 0.5, 2, 0.01, 1.15], ['x', 'تحريك أفقي', -400, 400, 1, 0], ['y', 'تحريك عمودي', -400, 400, 1, 0]] },
  flip: { label: 'قلب', icon: 'roll', params: [['h', 'أفقي', 'bool', true], ['v', 'عمودي', 'bool', false]] },
  letterbox: { label: 'أشرطة سينمائية', icon: 'film', params: [['pct', 'الارتفاع %', 2, 30, 0.5, 12]] },
};
const fxDefaults = (id) => Object.fromEntries(CLIP_FX[id].params.map((p) => [p[0], p[2] === 'color' || p[2] === 'bool' ? p[3] : p[5]]));
function applyClipFx(c, id) {
  if (!needPro('effects')) return;
  T('effects');
  if (!c || c.type === 'audio') return toast('المؤثرات للمقاطع المرئية', true);
  edit(() => {
    c.fx = c.fx || {};
    c.fx[id] = c.fx[id] || fxDefaults(id);
  }, `مؤثر: ${CLIP_FX[id].label}`);
  selectOnly(c.id);
  selectSideTab('inspector');
}
function clipFxSection(c) {
  const fx = c.fx || {};
  const ids = Object.keys(fx).filter((k) => CLIP_FX[k]);
  const body =
    ids
      .map((id) => {
        const def = CLIP_FX[id];
        const v = fx[id];
        const rows = def.params
          .map(([k, label, min, max, step, dv]) => {
            const val = v[k] != null ? v[k] : min === 'color' || min === 'bool' ? max : dv;
            if (min === 'color') return `<div class="fx-row"><label>${label}</label><input type="color" data-cfx="${id}.${k}" value="${esc(val)}" /><span></span><span></span></div>`;
            if (min === 'bool') return `<div class="fx-row"><label>${label}</label><input type="checkbox" data-cfx="${id}.${k}" ${val ? 'checked' : ''} /><span></span><span></span></div>`;
            return `<div class="fx-row"><label>${label}</label><input type="range" data-cfx="${id}.${k}" min="${min}" max="${max}" step="${step}" value="${val}" /><input type="number" data-cfxn="${id}.${k}" min="${min}" max="${max}" step="${step}" value="${val}" /><span></span></div>`;
          })
          .join('');
        return `<div class="fx-head row" style="display:flex;align-items:center;gap:6px;margin-top:4px"><b style="font-size:12px">${def.label}</b><div class="spacer"></div><button class="fx-del" data-cfxdel="${id}" title="شيل المؤثر">×</button></div>${rows}`;
      })
      .join('') +
    `<div class="igrid"><label>إضافة مؤثر</label><select data-cfxadd="1"><option value="">اختار…</option>${Object.entries(CLIP_FX).filter(([k]) => !fx[k]).map(([k, d]) => `<option value="${k}">${d.label}</option>`).join('')}</select></div>`;
  return section(`المؤثرات${ids.length ? ` (${ids.length})` : ''}`, body, ids.length > 0);
}
let fxBefore = null;
function applyCfx(el, final) {
  const c = selected()[0];
  if (!c) return;
  if (!fxBefore) fxBefore = JSON.stringify(E.edl);
  const [id, k] = (el.dataset.cfx || el.dataset.cfxn).split('.');
  c.fx = c.fx || {};
  c.fx[id] = c.fx[id] || fxDefaults(id);
  c.fx[id][k] = el.type === 'checkbox' ? el.checked : el.type === 'color' ? el.value : parseFloat(el.value) || 0;
  const twin = $(`#inspector [data-cfx${el.dataset.cfx ? 'n' : ''}="${id}.${k}"]`);
  if (twin && twin !== el && el.type !== 'checkbox' && el.type !== 'color') twin.value = el.value;
  syncPlayer();
  if (final) {
    pushUndo(fxBefore, 'تعديل مؤثر');
    fxBefore = null;
    commit();
  }
}
$('#inspector').addEventListener('input', (e) => {
  const el = e.target.closest('[data-cfx],[data-cfxn]');
  if (el && !E.elSel) applyCfx(el, false);
});
$('#inspector').addEventListener('change', (e) => {
  const el = e.target.closest('[data-cfx],[data-cfxn]');
  if (el && !E.elSel) return applyCfx(el, true);
  const add = e.target.closest('[data-cfxadd]');
  if (add && add.value) applyClipFx(selected()[0], add.value);
});
$('#inspector').addEventListener('click', (e) => {
  const d = e.target.closest('[data-cfxdel]');
  const c = selected()[0];
  if (!d || !c) return;
  edit(() => {
    delete c.fx[d.dataset.cfxdel];
    if (!Object.keys(c.fx).length) delete c.fx;
  }, 'شيل مؤثر');
});
function renderEffectsLibrary() {
  const box = $('#effects-lib');
  if (!box) return;
  if (!feat('effects')) return (box.innerHTML = proPanel('effects'));
  box.innerHTML = Object.entries(CLIP_FX).map(([k, d]) => `<div class="eitem fx" data-fx="${k}">${icon(d.icon)}<span>${esc(d.label)}</span></div>`).join('');
  box.querySelectorAll('.eitem').forEach((el) => {
    el.draggable = true;
    el.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('application/x-tinystudio', JSON.stringify({ kind: 'effect', fx: el.dataset.fx }));
      e.dataTransfer.effectAllowed = 'copy';
    });
    el.addEventListener('dblclick', () => {
      const list = selected().filter((c) => c.type !== 'audio');
      if (!list.length) return toast('حدد مقطع بالتايملاين أول، أو اسحب المؤثر عليه', true);
      list.forEach((c) => applyClipFx(c, el.dataset.fx));
    });
  });
}
function dropEffect(item, e) {
  if (!needPro('effects')) return;
  const el = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.classList && x.classList.contains('clip'));
  const c = el && clipById(el.dataset.id);
  if (!c) return toast('افلت المؤثر فوق مقطع', true);
  applyClipFx(c, item.fx);
}

// ================= قوالب النصوص =================
const TPL_KEY = 'ts5-templates';
const loadTpl = () => {
  try {
    return JSON.parse(localStorage.getItem(TPL_KEY) || '[]');
  } catch {
    return [];
  }
};
async function saveTextTemplate() {
  const c = selected().find((k) => k.type === 'text');
  if (!c) return toast('حدد مقطع نص أول', true);
  const name = await askText('اسم القالب', (c.text || 'قالب').split('\n')[0].slice(0, 24));
  if (!name) return;
  const list = loadTpl().filter((t) => t.name !== name);
  list.push({ name, text: c.text, style: clone(c.style || {}), props: clone(c.props || {}), tin: c.tin, tout: c.tout, fx: c.fx, dur: c.dur });
  localStorage.setItem(TPL_KEY, JSON.stringify(list));
  renderTemplates();
  toast(`انحفظ القالب «${name}». تلگاه بالمكتبة ← عناصر ← قوالبي`);
}
function renderTemplates() {
  const box = $('#templates');
  if (!box) return;
  const list = loadTpl();
  box.innerHTML = list.length
    ? list.map((t, i) => `<div class="eitem tpl" data-tpl="${i}" title="اسحبه للتايملاين. كلك يمين للحذف">${icon('text')}<span>${esc(t.name)}</span></div>`).join('')
    : '<div class="lib-empty">حدد نص بالتايملاين واختار «مقطع ← حفظ النص كقالب» حتى ترجع تستخدمه.</div>';
  box.querySelectorAll('.eitem').forEach((el) => {
    const t = list[+el.dataset.tpl];
    dragItem(el, { kind: 'template', i: +el.dataset.tpl });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      openMenu(e.clientX, e.clientY, [{ label: `حذف القالب «${t.name}»`, icon: 'trash', fn: () => (localStorage.setItem(TPL_KEY, JSON.stringify(loadTpl().filter((x) => x.name !== t.name))), renderTemplates()) }]);
    });
  });
}
function clipFromTemplate(i, frame) {
  const t = loadTpl()[i];
  if (!t) return null;
  return { type: 'text', text: t.text, style: clone(t.style), props: clone(t.props || {}), tin: t.tin, tout: t.tout, fx: t.fx, start: frame, dur: t.dur || Math.round(P.fps * 3) };
}

// ================= النسخ الاحتياطية =================
async function openBackups() {
  if (!needEdl()) return;
  const list = await ts.listBackups();
  const box = $('#bk-list');
  box.innerHTML = list.length
    ? list.map((b) => `<div class="bk-row"><span class="when">${esc(new Date(b.t).toLocaleString('ar-IQ'))}</span><span class="meta">${b.clips} مقطع · ${Math.round(b.size / 1024)}KB</span><button class="small-btn" data-bk="${esc(b.file)}">استرجاع</button></div>`).join('')
    : '<div class="muted small">لسه ما انحفظت نسخ. أول نسخة تنحفظ بعد كم دقيقة شغل.</div>';
  $('#dlg-backups').showModal();
}
$('#bk-list').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-bk]');
  if (!b) return;
  const edl = await ts.readBackup(b.dataset.bk);
  if (!edl) return toast('ما گدرت أقرا النسخة', true);
  pushUndo(undefined, 'استرجاع نسخة احتياطية');
  E.edl = edl;
  commit();
  renderLibrary();
  $('#dlg-backups').close();
  toast('رجعت النسخة. إذا ما عجبتك: Ctrl+Z');
});
$('#bk-close').onclick = () => $('#dlg-backups').close();

// ================= الترجمة التلقائية =================
function openCaptions() {
  if (!E.edl || !needPro('captions')) return;
  T('captions');
  const auds = E.edl.clips.filter((c) => c.type === 'audio' && c.src);
  if (!auds.length) return toast('ما في صوت بالتايملاين', true);
  $('#cap-src').innerHTML = auds.map((c) => `<option value="${esc(c.id)}">${esc(c.track)} · ${esc(clipLabel(c))} (${fmtTC(c.dur, P.fps)})</option>`).join('');
  $('#cap-range').querySelector('option[value="io"]').disabled = !ioRange();
  $('#cap-status').textContent = '';
  $('#cap-start').disabled = false;
  $('#dlg-captions').showModal();
}
$('#cap-close').onclick = () => $('#dlg-captions').close();
ts.on('captions:progress', (p) => {
  const el = $('#cap-status');
  if (el) el.textContent = p.msg || `${Math.round(p.p || 0)}%`;
});
$('#cap-start').onclick = async () => {
  const c = clipById($('#cap-src').value);
  if (!c) return;
  const fps = P.fps;
  let a = c.start;
  let b = c.start + c.dur;
  const r = ioRange();
  if ($('#cap-range').value === 'io' && r) (a = Math.max(a, r[0])), (b = Math.min(b, r[1]));
  const sp = c.speed || 1;
  const from = ((c.in || 0) + (a - c.start) * sp) / fps;
  const to = ((c.in || 0) + (b - c.start) * sp) / fps;
  $('#cap-start').disabled = true;
  $('#cap-status').textContent = 'تجهيز faster-whisper… (أول مرة ينزّل الموديل وياخذ وقت)';
  const res = await ts.captions({ src: c.src, from, to, lang: $('#cap-lang').value, model: $('#cap-model').value, words: +$('#cap-words').value || 7 });
  $('#cap-start').disabled = false;
  if (!res || !res.ok) return ($('#cap-status').textContent = `ما اشتغلت الترجمة: ${(res && res.error) || 'خطأ'}`);
  const segs = res.segments || [];
  if (!segs.length) return ($('#cap-status').textContent = 'ما انسمع كلام');
  edit((edl) => {
    const id = addTrack('video', true);
    const t = trackById(id);
    t.name = 'ترجمة';
    for (const s of segs) {
      const st = Math.round(c.start + (s.start * fps - (c.in || 0)) / sp);
      const en = Math.round(c.start + (s.end * fps - (c.in || 0)) / sp);
      if (en - st < 2) continue;
      edl.clips.push({ id: uid(), track: id, type: 'text', text: s.text, start: st, dur: en - st, style: { size: 54, weight: 600, color: '#ffffff', stroke: '#000000', strokeW: 6, valign: 'bottom', pad: 70 }, props: {}, tin: { type: 'none', dur: 0 }, tout: { type: 'none', dur: 0 } });
    }
  }, 'ترجمة تلقائية');
  $('#cap-status').textContent = `انضافت ${segs.length} جملة على مسار «ترجمة».`;
  toast(`انضافت الترجمة: ${segs.length} جملة`);
};

// ================= سياق التحديد لـ Claude =================
// يرسل ويا الملاحظة شنو محدد (مقاطع، عنصر، In/Out) حتى Claude يعرف بالضبط شنو تقصد
function selectionContext() {
  const out = [];
  if (E.elSel) {
    const s = E.elSel;
    out.push(`العنصر المحدد: «${s.key}» (${s.tag}) بلقطة ${s.ref}، تعديلاته بـ edit.json تحت elements["${s.ref}"]["${s.key.split('+')[0]}"].`);
  } else if (E.sel && E.sel.size) {
    const list = selected().slice(0, 8);
    out.push(`المقاطع المحددة: ${list.map((c) => `${clipLabel(c)} (id=${c.id}، ${c.track}، ${fmtTC(c.start, P.fps)}–${fmtTC(c.start + c.dur, P.fps)})`).join('، ')}.`);
  }
  const r = ioRange();
  if (r) out.push(`منطقة In/Out: ${fmtTC(r[0], P.fps)} – ${fmtTC(r[1], P.fps)}.`);
  out.push(`المؤشر عند ${fmtTC(P.frame, P.fps)}.`);
  return out.join('\n');
}
