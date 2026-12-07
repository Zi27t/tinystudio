// TinyStudio 0.5: وضع التعديل المتقدم للعناصر (مثل الدخول لكومبوزيشن بأفتر إفكتس)
// لوحة الطبقات، إضافة عناصر داخل اللقطة، العزل، تعديل النص على الشاشة، نسخ ولصق العناصر، وخطوط الكيفريمات

const ADV = { on: false, ref: null, clipId: null, ctx: null, list: [], solo: null, clip: null, attr: null, collapsed: new Set() };

function curShotClip() {
  const m = mainTrack();
  const f = P.frame;
  const sel = selected().find((c) => c.type === 'shot' && f >= c.start && f < c.start + c.dur);
  return sel || (m && E.edl && E.edl.clips.find((k) => k.track === m.id && k.type === 'shot' && f >= k.start && f < k.start + k.dur)) || null;
}
function enterAdvanced(c) {
  if (!needPro('advanced')) return;
  if (c && c.type === 'shot') T('advanced');
  if (!c || c.type !== 'shot') return toast('حط المؤشر على لقطة من الكود أول', true);
  ADV.on = true;
  ADV.ref = c.ref;
  ADV.clipId = c.id;
  ADV.ctx = null;
  if (P.frame < c.start || P.frame >= c.start + c.dur) seek(c.start + Math.min(c.dur - 1, Math.round(P.fps * 0.5)));
  setElMode(true);
  $('.viewer').classList.add('adv');
  $('#btn-elmode').classList.add('on');
  $('#adv-ref').textContent = c.ref;
  show($('#adv-badge'), true);
  selectOnly(null);
  show($('#xform'), false);
  selectSideTab('layers');
  requestElementList(c.ref);
  toast('تعديل متقدم: اضغط على أي عنصر بالشاشة. دبل كلك يدخل للي داخله، وEsc يطلع');
}
function exitAdvanced() {
  ADV.on = false;
  ADV.ctx = null;
  if (ADV.solo) (ADV.solo = null), syncPlayer();
  setElMode(false);
  $('.viewer').classList.remove('adv');
  $('#btn-elmode').classList.remove('on');
  show($('#adv-badge'), false);
  selectElement(null);
  if (S.sideTab === 'layers') selectSideTab('inspector');
}
function toggleAdvanced() {
  if (ADV.on) return exitAdvanced();
  enterAdvanced(curShotClip());
}
$('#adv-exit').onclick = exitAdvanced;
// المؤشر ينتقل للقطة ثانية: الوضع المتقدم يمشي وياه
function advFollow() {
  if (!ADV.on || !E.edl) return;
  const c = curShotClip();
  if (!c || c.ref === ADV.ref) return;
  ADV.ref = c.ref;
  ADV.clipId = c.id;
  ADV.ctx = null;
  ADV.list = [];
  $('#adv-ref').textContent = c.ref;
  if (E.elSel && E.elSel.ref !== c.ref) selectElement(null);
  requestElementList(c.ref);
}

// العزل: يبين العنصر وآباءه بس (بالمعاينة فقط، ما ينحفظ)
function previewEdl() {
  if (!ADV.solo || !E.edl) return E.edl;
  const e = { ...E.edl, elements: { ...(E.edl.elements || {}) } };
  const it = ADV.list.find((x) => x.key === ADV.solo);
  const chain = [];
  let p = it && it.parent;
  while (p) {
    chain.push(p);
    const pp = ADV.list.find((x) => x.key === p);
    p = pp && pp.parent;
  }
  e.elements[ADV.ref] = { ...(e.elements[ADV.ref] || {}), __solo: { key: ADV.solo, chain } };
  return e;
}
function toggleSolo(key) {
  ADV.solo = ADV.solo === key ? null : key;
  syncPlayer();
  renderLayers();
  if (E.elSel) renderInspector();
  toast(ADV.solo ? `عزل «${key}»: باقي العناصر مخفية بالمعاينة بس` : 'انشال العزل');
}

// ---------- قائمة العناصر من المعاينة ----------
let layersWanted = false;
function onElementsList(ref, list) {
  if (ref !== ADV.ref && !(E.elSel && E.elSel.ref === ref)) return;
  ADV.list = list;
  if (S.sideTab === 'layers') renderLayers();
}
function refreshLayersSoon() {
  if (layersWanted) return;
  layersWanted = true;
  setTimeout(() => {
    layersWanted = false;
    const ref = ADV.ref || (E.elSel && E.elSel.ref);
    if (ref) requestElementList(ref);
  }, 250);
}

// ---------- لوحة الطبقات ----------
const ADD_KINDS = [
  ['text', 'نص', 'text'], ['tag', 'وسم اسم', 'tag'], ['shape', 'مستطيل', 'shape'], ['ellipse', 'دائرة', 'shape'], ['arrow', 'سهم', 'arrow'], ['image', 'صورة', 'image'],
];
function renderLayers() {
  const box = $('#layers');
  if (!box) return;
  const ref = ADV.ref || (E.elSel && E.elSel.ref);
  if (!ref || !E.edl) {
    box.innerHTML = `<div class="ly-empty"><b>الطبقات</b>شغّل وضع التعديل المتقدم (<kbd>${keyOf('advanced') || 'Tab'}</kbd>، أو دبل كلك على لقطة بالتايملاين) حتى تشوف كل عناصر اللقطة: الشخصيات والوسوم والخرائط والنصوص، وتخفيها وتقفلها وتعزلها وتحدد وقت ظهورها وتضيف عناصر جديدة.</div>`;
    return;
  }
  const ov = elOverrides(ref);
  const dur = shotDur(ref) || 1;
  const fNow = shotFrame(ref);
  const list = ADV.list.filter((x) => x.key);
  // الشجرة حسب الأب
  const kids = new Map();
  for (const it of list) {
    const p = it.parent && list.some((x) => x.key === it.parent) ? it.parent : '';
    if (!kids.has(p)) kids.set(p, []);
    kids.get(p).push(it);
  }
  const rows = [];
  const walk = (p, depth) => {
    for (const it of kids.get(p) || []) {
      const o = ov[it.key] || {};
      const has = kids.has(it.key);
      const from = o.from != null ? o.from : 0;
      const to = o.to != null ? o.to : dur;
      const kfs = new Set();
      for (const arr of Object.values(o.kf || {})) for (const k of arr) kfs.add(k.f);
      const name = it.add ? `${({ text: 'نص', tag: 'وسم', shape: 'شكل', arrow: 'سهم', image: 'صورة' })[it.props && it.props.kind] || 'عنصر'}: ${String((it.props && (it.props.text || it.props.kind)) || '').slice(0, 18)}` : it.key;
      rows.push(`<div class="ly-row ${E.elSel && E.elSel.key === it.key ? 'sel' : ''} ${Object.keys(o).length ? 'mod' : ''} ${it.hidden ? 'off' : ''} ${it.add ? 'add' : ''}" data-key="${esc(it.key)}">
        <div class="ly-name" style="padding-left:${4 + depth * 12}px">
          <span class="tw" data-tw="${esc(it.key)}">${has ? (ADV.collapsed.has(it.key) ? '▸' : '▾') : ''}</span>
          <button class="lb ${it.hidden ? 'on' : ''}" data-lact="hide" title="${it.add ? 'حذف' : 'إخفاء'}">${icon(it.add ? 'trash' : it.hidden ? 'eye-off' : 'eye')}</button>
          <button class="lb ${o.locked ? 'on' : ''}" data-lact="lock" title="قفل">${icon(o.locked ? 'lock' : 'unlock')}</button>
          <button class="lb ${ADV.solo === it.key ? 'on' : ''}" data-lact="solo" title="عزل">${icon('solo')}</button>
          <span class="nm" title="${esc(it.key)}">${esc(name)}</span>
        </div>
        <div class="ly-time"><div class="ly-bar" data-bar="${esc(it.key)}" style="left:${(from / dur) * 100}%;width:${Math.max(1, ((to - from) / dur) * 100)}%"><i class="lh l"></i><i class="lh r"></i></div>${[...kfs].map((f) => `<i class="ly-kf" style="left:${(f / dur) * 100}%"></i>`).join('')}<span class="ly-ph" style="left:${(fNow / dur) * 100}%"></span></div>
      </div>`);
      if (has && !ADV.collapsed.has(it.key)) walk(it.key, depth + 1);
    }
  };
  walk('', 0);
  box.innerHTML = `<div class="ly-head">
      <div class="row"><b>${esc(ref)}</b><span class="muted small">${fmtTC(dur, P.fps)} · ${list.length} عنصر</span><div class="spacer"></div>
        ${ADV.on ? `<button class="small-btn" data-lact="exit">خروج (Esc)</button>` : `<button class="small-btn primary" data-lact="enter">تعديل متقدم</button>`}
        <button class="icon-btn sm" data-lact="refresh" title="تحديث القائمة عند المؤشر">${icon('refresh')}</button></div>
      <div class="ly-add">${ADD_KINDS.map(([k, label, ic]) => `<button data-add="${k}">${icon(ic)}${label}</button>`).join('')}</div>
    </div>
    <div class="ly-list">${rows.join('') || '<div class="ly-empty">ما في عناصر معلّمة بهذا الفريم. حرّك المؤشر داخل اللقطة أو اضغط تحديث.</div>'}</div>`;
}
$('#layers').addEventListener('click', (e) => {
  const add = e.target.closest('[data-add]');
  if (add) return addElement(add.dataset.add, e);
  const tw = e.target.closest('[data-tw]');
  if (tw && tw.textContent) {
    const k = tw.dataset.tw;
    ADV.collapsed.has(k) ? ADV.collapsed.delete(k) : ADV.collapsed.add(k);
    return renderLayers();
  }
  const la = e.target.closest('[data-lact]');
  const row = e.target.closest('.ly-row');
  const ref = ADV.ref || (E.elSel && E.elSel.ref);
  if (la) {
    const act = la.dataset.lact;
    if (act === 'exit') return exitAdvanced();
    if (act === 'enter') return toggleAdvanced();
    if (act === 'refresh') return requestElementList(ref);
    const key = row && row.dataset.key;
    const it = ADV.list.find((x) => x.key === key);
    if (!it) return;
    if (act === 'lock') return toggleElementLock(key), renderLayers();
    if (act === 'solo') return toggleSolo(key);
    if (act === 'hide') {
      if (it.add) return deleteAdd({ ref, key });
      edit(() => {
        const o = elEntry(ref, key, true);
        o.hidden = !o.hidden;
        cleanElements();
      }, 'إخفاء عنصر');
      return refreshLayersSoon();
    }
  }
  if (row && !e.target.closest('.ly-time')) {
    const it = ADV.list.find((x) => x.key === row.dataset.key);
    if (!it) return;
    if (e.shiftKey && E.elSel && E.elSel.ref === ref) {
      if (!E.elMulti.some((m) => m.key === it.key) && it.key !== E.elSel.key) E.elMulti.push({ ...it, ref, rect: null });
      requestElRect();
      return renderLayers();
    }
    selectElement({ ...it, ref, chain: chainOf(it.key), rect: null });
  }
});
function chainOf(key) {
  const out = [key];
  let it = ADV.list.find((x) => x.key === key);
  while (it && it.parent) {
    out.push(it.parent);
    it = ADV.list.find((x) => x.key === it.parent);
  }
  return out;
}
// سحب شريط الوقت: يظهر من / يختفي عند
$('#layers').addEventListener('pointerdown', (e) => {
  const bar = e.target.closest('[data-bar]');
  if (!bar || e.button !== 0) return;
  e.preventDefault();
  const ref = ADV.ref;
  const key = bar.dataset.bar;
  const dur = shotDur(ref) || 1;
  const lane = bar.parentElement.getBoundingClientRect();
  const before = JSON.stringify(E.edl);
  const o = elEntry(ref, key, true);
  const f0 = o.from != null ? o.from : 0;
  const t0 = o.to != null ? o.to : dur;
  const side = e.target.classList.contains('l') ? 'l' : e.target.classList.contains('r') ? 'r' : 'm';
  const sx = e.clientX;
  E.drag = true;
  const move = (ev) => {
    const d = Math.round(((ev.clientX - sx) / lane.width) * dur);
    if (side === 'l') o.from = clamp(f0 + d, 0, t0 - 2);
    else if (side === 'r') o.to = clamp(t0 + d, f0 + 2, dur);
    else {
      const dd = clamp(d, -f0, dur - t0);
      o.from = f0 + dd;
      o.to = t0 + dd;
    }
    if (o.from === 0) o.from = null;
    if (o.to === dur) o.to = null;
    bar.style.left = `${((o.from || 0) / dur) * 100}%`;
    bar.style.width = `${(((o.to == null ? dur : o.to) - (o.from || 0)) / dur) * 100}%`;
    tip(`${secs(o.from || 0, P.fps)}ث → ${secs(o.to == null ? dur : o.to, P.fps)}ث`, ev.clientX, ev.clientY);
    syncPlayer();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    E.drag = false;
    tip(null);
    cleanElements();
    pushUndo(before, 'وقت ظهور عنصر');
    commit();
    refreshLayersSoon();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
});

// ---------- عناصر جديدة داخل اللقطة ----------
const ADD_DEFAULTS = {
  text: () => ({ kind: 'text', text: 'نص جديد', size: 80, color: '#ffffff', weight: 800, stroke: '#000000', strokeW: 4, shadow: true }),
  tag: () => ({ kind: 'tag', text: 'الاسم', size: 46, color: '#2a1a0a', bg: '#fff6e3', border: '#2a1a0a' }),
  shape: () => ({ kind: 'shape', shape: 'rect', w: 360, h: 220, fill: 'rgba(255,214,10,0.18)', stroke: '#ffd60a', strokeW: 6, radius: 18 }),
  ellipse: () => ({ kind: 'shape', shape: 'ellipse', w: 260, h: 260, fill: 'rgba(255,214,10,0.12)', stroke: '#ffd60a', strokeW: 6 }),
  arrow: () => ({ kind: 'arrow', x: 760, y: 540, x2: 1160, y2: 540, color: '#ffd60a', width: 10, curve: 0, progress: 1 }),
  image: (src) => ({ kind: 'image', src, w: 640, h: 360, radius: 16, fit: 'cover' }),
};
function addElement(kind, ev) {
  const ref = ADV.ref || (curShotClip() && curShotClip().ref);
  if (!ref) return toast('حط المؤشر على لقطة أول', true);
  if (kind === 'image') {
    const imgs = ((E.edl && E.edl.media) || []).filter((m) => m.kind === 'image');
    if (!imgs.length) return toast('استورد صورة أول من لوحة الوسائط (Ctrl+I)', true);
    if (imgs.length > 1 && ev) return openMenu(ev.clientX, ev.clientY, imgs.map((m) => ({ label: m.name, icon: 'image', fn: () => createAdd(ref, ADD_DEFAULTS.image(m.path)) })));
    return createAdd(ref, ADD_DEFAULTS.image(imgs[0].path));
  }
  createAdd(ref, ADD_DEFAULTS[kind]());
}
function createAdd(ref, def, extra) {
  const id = 'n' + uid().slice(0, 6);
  edit((edl) => {
    edl.elements = edl.elements || {};
    edl.elements[ref] = edl.elements[ref] || {};
    const adds = (edl.elements[ref].__adds = edl.elements[ref].__adds || []);
    adds.push({ uid: id, x: 960, y: 540, ...def });
    if (extra) edl.elements[ref]['Add:' + id] = clone(extra);
  }, 'إضافة عنصر');
  const key = 'Add:' + id;
  setTimeout(() => {
    selectElement({ ref, key, chain: [key], tag: 'Add', add: true, props: {}, rect: null });
    refreshLayersSoon();
  }, 80);
  toast('انضاف العنصر بنص الصورة. اسحبه لمكانه وعدّل خصائصه');
}
function deleteAdd(sel) {
  const id = sel.key.split('+')[0].replace(/^Add:/, '');
  edit((edl) => {
    const all = edl.elements && edl.elements[sel.ref];
    if (!all) return;
    if (all.__adds) all.__adds = all.__adds.filter((a) => a.uid !== id);
    delete all['Add:' + id];
    cleanElements();
  }, 'حذف عنصر مضاف');
  selectElement(null);
  refreshLayersSoon();
}

// ---------- نسخ ولصق وتكرار العناصر ----------
function copyElement() {
  const sel = E.elSel;
  if (!sel) return;
  const o = clone(entryFor(sel) || {});
  const add = sel.add ? clone(((elOverrides(sel.ref).__adds || []).find((a) => 'Add:' + a.uid === sel.key.split('+')[0])) || null) : null;
  ADV.clip = { ref: sel.ref, key: sel.key, entry: o, add };
  const attr = {};
  if (o.props) {
    const p = { ...o.props };
    for (const k of ['x', 'y', 'uid', 'id', 'kind', 'text', 'x2', 'y2']) delete p[k];
    if (Object.keys(p).length) attr.props = p;
  }
  for (const k of ['fx', 'anIn', 'anOut']) if (o[k]) attr[k] = o[k];
  if (o.tf) attr.tf = { s: o.tf.s, r: o.tf.r, o: o.tf.o, fx: o.tf.fx, fy: o.tf.fy };
  ADV.attr = attr;
  toast('انتسخ العنصر (Ctrl+V يلصق نسخة، Ctrl+Alt+V يلصق خصائصه)');
}
function pasteElement() {
  const c = ADV.clip;
  if (!c) return;
  const ref = ADV.ref || c.ref;
  if (c.add) {
    const def = { ...c.add };
    delete def.uid;
    def.x = (def.x || 960) + 40;
    def.y = (def.y || 540) + 40;
    if (def.x2 != null) (def.x2 += 40), (def.y2 += 40);
    return createAdd(ref, def, c.entry && Object.keys(c.entry).length ? c.entry : null);
  }
  if (ref !== c.ref) return toast('عناصر القناة تنلصق بنفس لقطتها بس. العناصر المضافة تنلصق بأي لقطة', true);
  edit(() => {
    const o = elEntry(ref, c.key, true);
    o.dupes = o.dupes || [];
    const e = c.entry || {};
    const tf = { ...(e.tf || {}) };
    if (typeof (e.props || {}).x !== 'number') tf.x = (tf.x || 0) + 40;
    const props = { ...(e.props || {}) };
    if (typeof props.x === 'number') props.x += 40;
    o.dupes.push({ props, tf, kf: e.kf, fx: e.fx });
    E.elSel = { ...(E.elSel || {}), ref, key: `${c.key.split('+')[0]}+${o.dupes.length}`, rect: null };
  }, 'لصق عنصر');
  setTimeout(requestElRect, 120);
}
function pasteElementAttrs() {
  const a = ADV.attr;
  const all = [E.elSel, ...E.elMulti].filter(Boolean);
  if (!a || !all.length) return toast('انسخ عنصر أول (Ctrl+C)', true);
  edit(() => {
    for (const sel of all) {
      const o = entryFor(sel, true);
      if (a.props) o.props = { ...(o.props || {}), ...clone(a.props) };
      for (const k of ['fx', 'anIn', 'anOut']) if (a[k]) o[k] = clone(a[k]);
      if (a.tf) o.tf = { ...(o.tf || {}), ...Object.fromEntries(Object.entries(a.tf).filter(([, v]) => v != null)) };
      ensurePivot(sel, o);
    }
    cleanElements();
  }, 'لصق خصائص عنصر');
  requestElRectSoon();
}
function duplicateElement() {
  const sel = E.elSel;
  if (!sel) return;
  if (sel.add) {
    copyElement();
    return pasteElement();
  }
  if (dupeIndex(sel.key) >= 0) return toast('اختار العنصر الأصلي حتى تكرره', true);
  edit(() => {
    const o = elEntry(sel.ref, sel.key, true);
    o.dupes = o.dupes || [];
    const p = sel.props || {};
    const np = {};
    const tf = {};
    if (typeof p.x === 'number' && typeof p.y === 'number') (np.x = p.x + 120), (np.y = p.y);
    else tf.x = 120 / (unitOf(sel) / (compRect().s || 1));
    o.dupes.push({ props: np, tf: Object.keys(tf).length ? tf : undefined });
    E.elSel = { ...sel, key: `${sel.key}+${o.dupes.length}`, rect: null };
  }, 'تكرار عنصر');
  setTimeout(requestElRect, 120);
  toast('انضافت نسخة. حرّكها وغيّر خصائصها (مثلاً الشخصية أو النص)');
}
// الأسهم تحرّك العنصر: 1 بكسل من الصورة (Shift: 10)
let nudgeBefore = null;
let nudgeTimer = null;
function nudgeElement(dx, dy) {
  const all = [E.elSel, ...E.elMulti].filter(Boolean);
  if (!all.length) return;
  if (all[0].locked) return toast('العنصر مقفول', true);
  if (!nudgeBefore) nudgeBefore = JSON.stringify(E.edl);
  const s = compRect().s || 1;
  for (const m of all) {
    moveSel(m, dx * s, dy * s, moveBase(m));
    if (m.rect) m.rect = { ...m.rect, x: m.rect.x + dx * s, y: m.rect.y + dy * s };
  }
  drawElBox();
  syncPlayer();
  refreshElementValues();
  clearTimeout(nudgeTimer);
  nudgeTimer = setTimeout(() => {
    pushUndo(nudgeBefore, 'تحريك عنصر بالأسهم');
    nudgeBefore = null;
    commit();
    requestElRectSoon();
  }, 450);
}

// ---------- تعديل النص على الشاشة ----------
function startInlineEdit() {
  const sel = E.elSel;
  const k = sel && textPropOf(sel);
  if (!k || !sel.rect) return;
  const ta = $('#inline-edit');
  const c = boxCss(sel.rect);
  Object.assign(ta.style, { left: c.left, top: c.top, width: `${Math.max(180, parseFloat(c.width) + 20)}px` });
  ta.value = sel.props[k];
  show(ta, true);
  ta.focus();
  ta.select();
  const done = (ok) => {
    ta.onblur = ta.onkeydown = null;
    show(ta, false);
    if (!ok || ta.value === sel.props[k]) return;
    edit(() => setElVal(sel, k, ta.value), 'تعديل نص');
    requestElRectSoon();
  };
  ta.onblur = () => done(true);
  ta.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') e.preventDefault(), done(false);
    if (e.key === 'Enter' && e.ctrlKey) e.preventDefault(), done(true);
  };
}

// ---------- خطوط الكيفريمات (مثل Effect Controls) ----------
const EASE_NAMES = [['ease', 'ناعم (Ease)'], ['linear', 'خطي'], ['in', 'تسارع (Ease In)'], ['out', 'تباطؤ (Ease Out)'], ['back', 'ارتداد'], ['hold', 'ثابت (Hold)']];
function laneHtml(keys, total, cur, attrs) {
  const T = Math.max(1, total);
  return `<div class="kf-lane" ${attrs}>${keys.map((k, i) => `<i class="kd ${k.e || 'ease'}" data-kfi="${i}" style="left:${(k.f / T) * 100}%" title="${secs(k.f, P.fps)}ث · ${typeof k.v === 'number' ? Math.round(k.v * 100) / 100 : k.v}"></i>`).join('')}<span class="kph" style="left:${(cur / T) * 100}%"></span></div>`;
}
// أي خط: للعنصر (data-el-lane) أو للمقطع (data-clip-lane)
function laneTarget(lane) {
  if (lane.dataset.elLane && E.elSel) {
    const name = lane.dataset.elLane;
    const o = entryFor(E.elSel, true);
    return { keys: (o.kf && o.kf[name]) || [], total: shotDur(E.elSel.ref) || 1, toFrame: (f) => timelineFrameOf(E.elSel.ref, f) };
  }
  if (lane.dataset.clipLane) {
    const c = selected()[0];
    if (!c) return null;
    return { keys: (c.kf && c.kf[lane.dataset.clipLane]) || [], total: c.dur, toFrame: (f) => c.start + f };
  }
  return null;
}
$('#inspector').addEventListener('pointerdown', (e) => {
  const lane = e.target.closest('.kf-lane');
  if (!lane || e.button !== 0) return;
  e.preventDefault();
  const T = laneTarget(lane);
  if (!T) return;
  const r = lane.getBoundingClientRect();
  const kd = e.target.closest('.kd');
  if (!kd) return seek(T.toFrame(Math.round(((e.clientX - r.left) / r.width) * T.total)));
  const k = T.keys[+kd.dataset.kfi];
  if (!k) return;
  const before = JSON.stringify(E.edl);
  const f0 = k.f;
  const sx = e.clientX;
  let moved = false;
  E.drag = true;
  const move = (ev) => {
    moved = true;
    k.f = clamp(Math.round(f0 + ((ev.clientX - sx) / r.width) * T.total), 0, T.total);
    kd.style.left = `${(k.f / Math.max(1, T.total)) * 100}%`;
    tip(`${secs(k.f, P.fps)}ث`, ev.clientX, ev.clientY);
    syncPlayer();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    E.drag = false;
    tip(null);
    if (!moved) return seek(T.toFrame(k.f));
    T.keys.sort((a, b) => a.f - b.f);
    pushUndo(before, 'تحريك كيفريم');
    commit();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
});
$('#inspector').addEventListener('contextmenu', (e) => {
  const kd = e.target.closest('.kf-lane .kd');
  if (!kd) return;
  e.preventDefault();
  const T = laneTarget(kd.closest('.kf-lane'));
  if (!T) return;
  const i = +kd.dataset.kfi;
  openMenu(e.clientX, e.clientY, [
    ...EASE_NAMES.map(([v, label]) => ({ label: (T.keys[i].e || 'ease') === v ? `✓ ${label}` : label, fn: () => edit(() => (T.keys[i].e = v), 'منحنى كيفريم') })),
    '-',
    { label: 'روح للكيفريم', fn: () => seek(T.toFrame(T.keys[i].f)) },
    { label: 'حذف الكيفريم', icon: 'trash', fn: () => edit(() => T.keys.splice(i, 1), 'حذف كيفريم') },
  ]);
});
