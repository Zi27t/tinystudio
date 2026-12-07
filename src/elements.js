// TinyStudio 0.5: تعديل العناصر داخل اللقطات (شخصيات، وسوم، موشن، وعناصر مضافة) + الانتقالات بين اللقطات

// ================= العناصر =================
// E.elSel = {ref, key, chain, tag, props, orig, hidden, dupes, rect, space, enums, svg, locked, from, to, kf, add, parent}
E.elSel = null;
E.elMulti = [];
E.trSel = null;
E.elMode = false;
let pickId = 0;
const pickOpts = new Map();

function setElMode(on) {
  E.elMode = on;
  $('#elpick').classList.toggle('on', on);
}
$('#btn-elmode').onclick = () => toggleAdvanced();

// كلك على الشاشة بوضع التعديل المتقدم، أو Alt+كلك بأي وقت (يختار أعمق عنصر)
function pickAtClient(clientX, clientY, mode = 'click') {
  const r = $('#player').getBoundingClientRect();
  const x = clientX - r.left;
  const y = clientY - r.top;
  afterSync(() => {
    const id = ++pickId;
    pickOpts.set(id, { mode, clientX, clientY });
    cmd('pick', { x, y, id });
  });
}
$('#elpick').addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  pickAtClient(e.clientX, e.clientY, e.shiftKey ? 'add' : e.ctrlKey ? 'deep' : e.detail >= 2 ? 'drill' : 'click');
});
$('#viewport').addEventListener(
  'pointerdown',
  (e) => {
    if (!e.altKey || e.target.closest('.elbox') || e.target.closest('.xform') || ADV.on) return;
    e.preventDefault();
    e.stopPropagation();
    pickAtClient(e.clientX, e.clientY, 'deep');
  },
  true,
);

// ---------- التخزين ----------
function elOverrides(ref) {
  return (E.edl && E.edl.elements && E.edl.elements[ref]) || {};
}
function elEntry(ref, key, create) {
  const base = key.split('+')[0];
  if (create) {
    E.edl.elements = E.edl.elements || {};
    E.edl.elements[ref] = E.edl.elements[ref] || {};
    E.edl.elements[ref][base] = E.edl.elements[ref][base] || {};
  }
  return E.edl.elements && E.edl.elements[ref] ? E.edl.elements[ref][base] : null;
}
const dupeIndex = (key) => (key.includes('+') ? +key.split('+')[1] - 1 : -1);
// الكائن الي ينحفظ بيه تعديل العنصر المحدد (الأصل أو نسخة منه)
function entryFor(sel, create) {
  const o = elEntry(sel.ref, sel.key, create);
  const di = dupeIndex(sel.key);
  if (di < 0 || !o) return o;
  if (create) {
    o.dupes = o.dupes || [];
    o.dupes[di] = o.dupes[di] || { props: {} };
  }
  return o.dupes ? o.dupes[di] : null;
}
const globalEntry = (key) => (E.edl && E.edl.elements && E.edl.elements['*'] ? E.edl.elements['*'][key.split('+')[0]] : null);
function cleanEntry(o) {
  for (const k of ['props', 'tf', 'kf', 'fx']) if (o[k] && !Object.keys(o[k]).length) delete o[k];
  if (o.kf) for (const n of Object.keys(o.kf)) if (!o.kf[n] || !o.kf[n].length) delete o.kf[n];
  if (o.kf && !Object.keys(o.kf).length) delete o.kf;
  if (o.dupes && !o.dupes.length) delete o.dupes;
  for (const k of ['hidden', 'locked']) if (!o[k]) delete o[k];
  for (const k of ['from', 'to', 'anIn', 'anOut']) if (o[k] == null || (o[k] && o[k].type === 'none')) delete o[k];
}
function cleanElements() {
  const all = E.edl.elements || {};
  for (const ref of Object.keys(all)) {
    for (const k of Object.keys(all[ref])) {
      if (k === '__adds') {
        if (!all[ref][k].length) delete all[ref][k];
        continue;
      }
      const o = all[ref][k];
      cleanEntry(o);
      if (o.dupes) o.dupes.forEach((d) => d && cleanEntry(d));
      if (!Object.keys(o).length) delete all[ref][k];
    }
    if (!Object.keys(all[ref]).length) delete all[ref];
  }
  if (!Object.keys(all).length) delete E.edl.elements;
}

// ---------- وقت اللقطة ----------
function shotClipAt(ref, frame = P.frame) {
  if (!E.edl) return null;
  return E.edl.clips.find((c) => c.type === 'shot' && c.ref === ref && frame >= c.start && frame < c.start + c.dur) || null;
}
// الفريم داخل اللقطة (نفس الي يشوفه كود القناة)
function shotFrame(ref, frame = P.frame) {
  const c = shotClipAt(ref, frame) || (ADV.clipId && clipById(ADV.clipId));
  if (!c) return 0;
  const local = clamp(frame - c.start, 0, c.dur - 1);
  return Math.round((c.in || 0) + (c.reverse ? c.dur - 1 - local : local) * (c.speed || 1));
}
// من فريم اللقطة لفريم الحلقة (للقفز للكيفريم)
function timelineFrameOf(ref, f) {
  const c = shotClipAt(ref) || (ADV.clipId && clipById(ADV.clipId)) || (E.edl && E.edl.clips.find((k) => k.type === 'shot' && k.ref === ref));
  if (!c) return P.frame;
  const local = (f - (c.in || 0)) / (c.speed || 1);
  return Math.round(c.start + (c.reverse ? c.dur - 1 - local : local));
}
const shotDur = (ref) => {
  const s = E.edl && E.edl.base && E.edl.base.shots && E.edl.base.shots.find((x) => x.id === ref);
  return s ? s.dur : 0;
};

// ---------- القيم والكيفريمات ----------
const TF = { $x: ['x', 0], $y: ['y', 0], $s: ['s', 1], $r: ['r', 0], $o: ['o', 1] };
const EL_EASE = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const EASES = {
  linear: (t) => t,
  ease: EL_EASE,
  in: (t) => t * t * t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  back: (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2),
  hold: () => 0,
};
function kfAt(keys, f, base) {
  if (!keys || !keys.length) return base;
  if (f <= keys[0].f) return keys[0].v;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1];
    const b = keys[i];
    if (f <= b.f) {
      const t = (f - a.f) / Math.max(1, b.f - a.f);
      if (typeof a.v !== 'number' || typeof b.v !== 'number') return t < 1 ? a.v : b.v;
      return a.v + (b.v - a.v) * (EASES[b.e] || EL_EASE)(t);
    }
  }
  return keys[keys.length - 1].v;
}
// القيمة الحالية لقناة تحويل ($x...) أو خاصية
function elVal(sel, name) {
  const o = entryFor(sel) || {};
  const f = shotFrame(sel.ref);
  if (TF[name]) {
    const [k, def] = TF[name];
    const base = o.tf && o.tf[k] != null ? o.tf[k] : def;
    return o.kf && o.kf[name] ? kfAt(o.kf[name], f, base) : base;
  }
  if (o.kf && o.kf[name]) return kfAt(o.kf[name], f, sel.orig ? sel.orig[name] : 0);
  return sel.props ? sel.props[name] : undefined;
}
function setElVal(sel, name, v) {
  const o = entryFor(sel, true);
  const f = shotFrame(sel.ref);
  if (o.kf && o.kf[name] && o.kf[name].length) {
    const arr = o.kf[name];
    const ex = arr.find((x) => Math.abs(x.f - f) < 0.5);
    if (ex) ex.v = v;
    else arr.push({ f, v, e: 'ease' }), arr.sort((a, b) => a.f - b.f);
  } else if (TF[name]) {
    o.tf = o.tf || {};
    o.tf[TF[name][0]] = v;
    ensurePivot(sel, o);
  } else {
    o.props = o.props || {};
    o.props[name] = v;
  }
  if (!TF[name] && sel.props) sel.props[name] = v;
}
// محور الدوران والتكبير لعناصر SVG: مركز العنصر بإحداثيات أبوه
function ensurePivot(sel, o) {
  if (!sel.svg || !o.tf || o.tf.px != null || !sel.rect || !sel.space) return;
  const u = sel.space.u || 1;
  o.tf.px = Math.round((sel.rect.x + sel.rect.w / 2 - sel.space.ox) / u - (o.tf.x || 0));
  o.tf.py = Math.round((sel.rect.y + sel.rect.h / 2 - sel.space.oy) / u - (o.tf.y || 0));
}
function toggleElKey(sel, name) {
  if (!needPro('keyframes')) return;
  T('keyframes');
  const f = shotFrame(sel.ref);
  if (!shotClipAt(sel.ref)) return toast('حرّك المؤشر داخل اللقطة أول', true);
  edit(() => {
    const o = entryFor(sel, true);
    o.kf = o.kf || {};
    const arr = (o.kf[name] = o.kf[name] || []);
    const i = arr.findIndex((x) => Math.abs(x.f - f) < 0.5);
    if (i >= 0) arr.splice(i, 1);
    else {
      const v = elVal(sel, name);
      if (typeof v !== 'number') return toast('الكيفريمات للأرقام بس', true);
      arr.push({ f, v, e: 'ease' });
      arr.sort((a, b) => a.f - b.f);
      if (TF[name]) (o.tf = o.tf || {}), ensurePivot(sel, o);
    }
    if (!arr.length) delete o.kf[name];
    cleanElements();
  }, 'كيفريم عنصر');
  requestElRectSoon();
}
function jumpElKey(sel, name, dir) {
  const o = entryFor(sel) || {};
  const keys = (o.kf && o.kf[name]) || [];
  const f = shotFrame(sel.ref);
  const next = dir > 0 ? keys.find((x) => x.f > f + 0.5) : [...keys].reverse().find((x) => x.f < f - 0.5);
  if (next) seek(timelineFrameOf(sel.ref, next.f));
}
const hasElKey = (sel, name) => {
  const o = entryFor(sel) || {};
  return !!(o.kf && o.kf[name] && o.kf[name].length);
};
const elKeyOn = (sel, name) => {
  const o = entryFor(sel) || {};
  const f = shotFrame(sel.ref);
  return !!(o.kf && o.kf[name] && o.kf[name].some((x) => Math.abs(x.f - f) < 0.5));
};
// تحريك: خصائص x/y إذا العنصر عنده (مثل الدوائر)، وإلا التحويل العام
const movesByProps = (sel) => typeof (sel.props || {}).x === 'number' && typeof (sel.props || {}).y === 'number';
const unitOf = (sel) => (sel.space && sel.space.u) || compRect().s || 1;
function moveSel(sel, dxScreen, dyScreen, base) {
  const u = unitOf(sel);
  if (movesByProps(sel)) {
    setElVal(sel, 'x', Math.round(base.x + dxScreen / u));
    setElVal(sel, 'y', Math.round(base.y + dyScreen / u));
  } else {
    setElVal(sel, '$x', Math.round((base.x + dxScreen / u) * 10) / 10);
    setElVal(sel, '$y', Math.round((base.y + dyScreen / u) * 10) / 10);
  }
}
const moveBase = (sel) => (movesByProps(sel) ? { x: elVal(sel, 'x'), y: elVal(sel, 'y') } : { x: elVal(sel, '$x'), y: elVal(sel, '$y') });

// القديم: setElProp/resetElProp/isOverridden
function setElProp(sel, prop, value) {
  setElVal(sel, prop, value);
}
function resetElProp(sel, prop) {
  const o = entryFor(sel);
  if (!o) return;
  if (TF[prop]) {
    if (o.tf) delete o.tf[TF[prop][0]];
  } else if (o.props) delete o.props[prop];
  if (o.kf) delete o.kf[prop];
  if (!TF[prop] && sel.orig && prop in sel.orig && sel.props) sel.props[prop] = sel.orig[prop];
  cleanElements();
}
function isOverridden(sel, prop) {
  const o = entryFor(sel);
  const g = dupeIndex(sel.key) < 0 ? globalEntry(sel.key) : null;
  const inO = (x) => !!(x && ((TF[prop] && x.tf && x.tf[TF[prop][0]] != null) || (x.props && prop in x.props) || (x.kf && x.kf[prop])));
  return inO(o) || inO(g);
}

// ---------- التحديد ----------
function selectElement(hit, keepMulti) {
  if (!keepMulti) E.elMulti = [];
  if (!hit) {
    E.elSel = null;
    show($('#elbox'), false);
    drawElBox();
    renderInspector();
    if (typeof renderLayers === 'function') renderLayers();
    return;
  }
  E.elSel = { ...hit };
  E.trSel = null;
  E.sel = new Set();
  tracksEl.querySelectorAll('.clip.sel').forEach((el) => el.classList.remove('sel'));
  show($('#xform'), false);
  if (S.sideTab !== 'layers') selectSideTab('inspector');
  if (ADV.on) ADV.ctx = hit.parent || null;
  drawElBox();
  renderInspector();
  if (typeof renderLayers === 'function') renderLayers();
  if (!hit.space) requestElRect();
}
let lastRectId = 0;
const rectIds = new Map();
function requestElRect() {
  if (!E.elSel) return;
  afterSync(() => {
    if (!E.elSel) return;
    lastRectId = ++pickId;
    cmd('elrect', { ref: E.elSel.ref, key: E.elSel.key, id: lastRectId });
    for (const m of E.elMulti) {
      const id = ++pickId;
      rectIds.set(m.key, id);
      cmd('elrect', { ref: m.ref, key: m.key, id });
    }
  });
}
let elRectTimer = null;
function requestElRectSoon() {
  clearTimeout(elRectTimer);
  elRectTimer = setTimeout(requestElRect, 60);
}
function boxCss(r) {
  const ir = $('#player').getBoundingClientRect();
  const vr = stageRect();
  return { left: `${ir.left - vr.left + r.x}px`, top: `${ir.top - vr.top + r.y}px`, width: `${Math.max(8, r.w)}px`, height: `${Math.max(8, r.h)}px` };
}
function drawElBox() {
  const box = $('#elbox');
  const sel = E.elSel;
  $('#elmulti').innerHTML = E.elMulti
    .filter((m) => m.rect)
    .map((m) => {
      const c = boxCss(m.rect);
      return `<div class="elbox2" style="left:${c.left};top:${c.top};width:${c.width};height:${c.height}"></div>`;
    })
    .join('');
  if (!sel || !sel.rect) return show(box, false);
  Object.assign(box.style, boxCss(sel.rect));
  $('#el-tag').textContent = sel.key + (E.elMulti.length ? `  +${E.elMulti.length}` : '');
  box.classList.toggle('ghost', !!sel.hidden);
  box.classList.toggle('locked', !!sel.locked);
  show(box, true);
}

// اختيار المستوى من سلسلة العناصر تحت الماوس
function choosePick(d, opts) {
  const cands = (d.hit.cands || [{ ...d.hit }]).filter((c) => c.rect);
  if (!cands.length) return null;
  const free = cands.filter((c) => !c.locked);
  const list = free.length ? free : cands;
  if (opts.mode === 'deep' || !ADV.on) return list[0];
  if (opts.mode === 'drill') {
    const i = E.elSel ? list.findIndex((c) => c.key === E.elSel.key) : -1;
    return i > 0 ? list[i - 1] : list[0];
  }
  // كلك عادي: نفس المستوى الي دخلنا له، أو أبعد عنصر مو حاوية كاملة
  if (ADV.ctx) {
    const j = list.findIndex((c) => c.key === ADV.ctx);
    if (j > 0) return list[j - 1];
  }
  for (let i = list.length - 1; i >= 0; i--) if (!list[i].full) return list[i];
  return list[0];
}
window.addEventListener('message', (e) => {
  const d = e.data;
  if (!d || d.src !== 'ts-preview' || !S.ep) return;
  if (d.type === 'picked') {
    const opts = pickOpts.get(d.id) || { mode: 'click' };
    pickOpts.delete(d.id);
    if (!d.hit) {
      if (opts.mode !== 'add') selectElement(null);
      return ADV.on ? null : toast('ما لگيت عنصر قابل للتعديل هنا', true);
    }
    const c = choosePick(d, opts);
    if (!c) return;
    const hit = { ...c, ref: d.hit.ref, chain: (d.hit.cands || []).map((x) => x.key).slice((d.hit.cands || []).findIndex((x) => x.key === c.key)) };
    if (opts.mode === 'add' && E.elSel && E.elSel.ref === hit.ref) {
      if (hit.key === E.elSel.key) return;
      const i = E.elMulti.findIndex((m) => m.key === hit.key);
      if (i >= 0) E.elMulti.splice(i, 1);
      else E.elMulti.push(hit);
      drawElBox();
      renderInspector();
      return requestElRect();
    }
    if (opts.mode === 'drill' && E.elSel && hit.key === E.elSel.key && textPropOf(E.elSel)) return startInlineEdit();
    selectElement(hit);
  } else if (d.type === 'elrect') {
    const upd = (sel) => {
      sel.rect = d.rect;
      const keysBefore = Object.keys(sel.props || {}).sort().join();
      if (d.props && Object.keys(d.props).length) {
        sel.props = { ...d.props, ...(dupeIndex(d.key) >= 0 ? dupeProps(sel) : {}) };
        sel.orig = d.orig || sel.orig;
      }
      for (const k of ['tag', 'space', 'enums', 'svg', 'locked', 'from', 'to', 'add', 'parent', 'hidden']) if (d[k] !== undefined) sel[k] = d[k];
      return Object.keys(sel.props || {}).sort().join() !== keysBefore;
    };
    if (E.elSel && d.key === E.elSel.key && d.ref === E.elSel.ref) {
      // رد قديم أو أثناء السحب: نتجاهله حتى ما يرجع الصندوق لمكان قديم
      if (E.drag || (d.id && d.id < lastRectId)) return;
      const changed = upd(E.elSel);
      drawElBox();
      if (changed && document.activeElement?.closest?.('#inspector') == null) renderInspector();
      else refreshElementValues();
      return;
    }
    const m = E.elMulti.find((x) => x.key === d.key && x.ref === d.ref);
    if (m && !E.drag && (!d.id || d.id >= (rectIds.get(m.key) || 0))) upd(m), drawElBox();
  } else if (d.type === 'elements') {
    renderElementList(d.ref, d.list);
    if (typeof onElementsList === 'function') onElementsList(d.ref, d.list);
  } else if (d.type === 'rects' && typeof onRects === 'function') onRects(d);
});
function dupeProps(sel) {
  const o = elEntry(sel.ref, sel.key);
  const di = dupeIndex(sel.key);
  return (o && o.dupes && o.dupes[di] && o.dupes[di].props) || {};
}

// ---------- السحب بالشاشة: تحريك، تكبير، دوران ----------
$('#elbox').addEventListener('pointerdown', (e) => {
  const sel = E.elSel;
  if (!sel || e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.detail >= 2) return pickAtClient(e.clientX, e.clientY, 'drill');
  if (e.shiftKey && ADV.on) return pickAtClient(e.clientX, e.clientY, 'add');
  if (sel.locked) return toast('العنصر مقفول. افتحه من لوحة الطبقات', true);
  const handle = e.target.classList.contains('xh');
  const rot = e.target.classList.contains('xrot');
  const before = JSON.stringify(E.edl);
  const sx = e.clientX;
  const sy = e.clientY;
  const all = [sel, ...E.elMulti.filter((m) => m.rect)];
  const bases = all.map((m) => ({ m, b: moveBase(m), rect: { ...m.rect } }));
  const s0 = elVal(sel, '$s');
  const r0 = elVal(sel, '$r');
  const ir = $('#player').getBoundingClientRect();
  const cx = ir.left + sel.rect.x + sel.rect.w / 2;
  const cy = ir.top + sel.rect.y + sel.rect.h / 2;
  const d0 = Math.hypot(sx - cx, sy - cy) || 1;
  const a0 = Math.atan2(sy - cy, sx - cx);
  const dupAlt = e.altKey && !handle && !rot;
  if (!handle && !rot) startSnap(all);
  E.drag = true;
  let moved = false;
  const move = (ev) => {
    moved = true;
    if (rot) {
      let r = r0 + ((Math.atan2(ev.clientY - cy, ev.clientX - cx) - a0) * 180) / Math.PI;
      if (ev.shiftKey) r = Math.round(r / 15) * 15;
      setElVal(sel, '$r', Math.round(r * 10) / 10);
      tip(`الدوران ${Math.round(r)}°`, ev.clientX, ev.clientY);
    } else if (handle) {
      const sc = Math.max(0.02, s0 * (Math.hypot(ev.clientX - cx, ev.clientY - cy) / d0));
      setElVal(sel, '$s', Math.round(sc * 1000) / 1000);
      tip(`الحجم ${Math.round(sc * 100)}%`, ev.clientX, ev.clientY);
    } else {
      let dx = ev.clientX - sx;
      let dy = ev.clientY - sy;
      if (ev.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
      const sn = ev.ctrlKey ? { dx, dy } : snapMove(bases[0].rect, dx, dy);
      dx = sn.dx;
      dy = sn.dy;
      for (const { m, b, rect } of bases) {
        moveSel(m, dx, dy, b);
        m.rect = { ...rect, x: rect.x + dx, y: rect.y + dy };
      }
      tip(`${movesByProps(sel) ? 'x' : 'X'} ${Math.round(movesByProps(sel) ? elVal(sel, 'x') : elVal(sel, '$x'))} · ${movesByProps(sel) ? 'y' : 'Y'} ${Math.round(movesByProps(sel) ? elVal(sel, 'y') : elVal(sel, '$y'))}`, ev.clientX, ev.clientY);
    }
    drawElBox();
    syncPlayer();
    refreshElementValues();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    E.drag = false;
    tip(null);
    endSnap();
    if (!moved) return;
    if (dupAlt) {
      // Alt+سحب: الأصل يرجع مكانه وتنضاف نسخة بالمكان الجديد (مثل أدوبي)
      const after = clone(entryFor(sel, true));
      E.edl = JSON.parse(before);
      const o = elEntry(sel.ref, sel.key, true);
      o.dupes = o.dupes || [];
      o.dupes.push({ props: (after && after.props) || {}, tf: after && after.tf, kf: after && after.kf });
      pushUndo(before, 'تكرار عنصر بالسحب');
      E.elSel = { ...sel, key: `${sel.key.split('+')[0]}+${o.dupes.length}`, rect: null };
      commit();
      setTimeout(requestElRect, 120);
      return;
    }
    pushUndo(before, rot ? 'دوران عنصر' : handle ? 'حجم عنصر' : 'تحريك عنصر');
    commit();
    requestElRectSoon();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
});
$('#elbox').addEventListener('dblclick', (e) => e.preventDefault());

// ---------- خطوط المحاذاة الذكية ----------
const SNAP = { rects: [], on: false, id: 0 };
function startSnap(moving) {
  SNAP.on = true;
  SNAP.rects = [];
  const keys = (ADV.list || []).map((x) => x.key).filter((k) => !moving.some((m) => m.key === k));
  if (keys.length && E.elSel) {
    SNAP.id = ++pickId;
    cmd('rects', { ref: E.elSel.ref, keys: keys.slice(0, 80), id: SNAP.id });
  }
}
function onRects(d) {
  if (d.id === SNAP.id) SNAP.rects = Object.values(d.rects || {}).filter((r) => r.w * r.h < compRect().w * compRect().h * 0.8);
}
function endSnap() {
  SNAP.on = false;
  show($('#sg-v'), false);
  show($('#sg-h'), false);
}
// يلصق حواف ومركز العنصر على مركز وحواف الصورة والأثلاث والعناصر الثانية
function snapMove(rect, dx, dy) {
  const cr = compRect();
  const ir = $('#player').getBoundingClientRect();
  const st = stageRect();
  const off = { x: ir.left - st.left, y: ir.top - st.top };
  // كل شي بإحداثيات المشغّل (iframe)
  const fx = [cr.x - off.x, cr.x - off.x + cr.w / 2, cr.x - off.x + cr.w, cr.x - off.x + cr.w / 3, cr.x - off.x + (cr.w * 2) / 3];
  const fy = [cr.y - off.y, cr.y - off.y + cr.h / 2, cr.y - off.y + cr.h, cr.y - off.y + cr.h / 3, cr.y - off.y + (cr.h * 2) / 3];
  for (const r of SNAP.rects) fx.push(r.x, r.x + r.w / 2, r.x + r.w), fy.push(r.y, r.y + r.h / 2, r.y + r.h);
  const xs = [rect.x + dx, rect.x + dx + rect.w / 2, rect.x + dx + rect.w];
  const ys = [rect.y + dy, rect.y + dy + rect.h / 2, rect.y + dy + rect.h];
  const th = 6;
  let bx = null;
  let by = null;
  for (const a of xs) for (const t of fx) if (Math.abs(a - t) < th && (!bx || Math.abs(a - t) < Math.abs(bx.d))) bx = { d: t - a, t };
  for (const a of ys) for (const t of fy) if (Math.abs(a - t) < th && (!by || Math.abs(a - t) < Math.abs(by.d))) by = { d: t - a, t };
  const gv = $('#sg-v');
  const gh = $('#sg-h');
  if (bx) Object.assign(gv.style, { left: `${bx.t + off.x}px`, top: `${cr.y}px`, height: `${cr.h}px` });
  if (by) Object.assign(gh.style, { top: `${by.t + off.y}px`, left: `${cr.x}px`, width: `${cr.w}px` });
  show(gv, !!bx);
  show(gh, !!by);
  return { dx: dx + (bx ? bx.d : 0), dy: dy + (by ? by.d : 0) };
}

// ---------- مفتّش العنصر ----------
const TEXT_PROPS = ['text', 'label', 'title', 'name', 'caption'];
const textPropOf = (sel) => TEXT_PROPS.find((n) => typeof (sel.props || {})[n] === 'string');
function laneFor(sel, name) {
  const o = entryFor(sel) || {};
  const keys = (o.kf && o.kf[name]) || [];
  if (!keys.length) return '';
  const dur = shotDur(sel.ref) || Math.max(...keys.map((k) => k.f)) + 1;
  return laneHtml(keys, dur, shotFrame(sel.ref), `data-el-lane="${esc(name)}"`);
}
function elKfBox(sel, name) {
  const has = hasElKey(sel, name);
  return `<span class="kfbox ${has ? 'has' : ''}"><button class="kfn" data-ekn="-1" data-k="${esc(name)}" title="الكيفريم السابق">‹</button><button class="kf ${elKeyOn(sel, name) ? 'on' : ''}" data-ekf="${esc(name)}" title="كيفريم عند المؤشر">◆</button><button class="kfn" data-ekn="1" data-k="${esc(name)}" title="الكيفريم التالي">›</button></span>`;
}
function elPropRow(sel, k, v) {
  const mod = isOverridden(sel, k);
  const reset = mod ? `<button class="el-reset" data-reset="${esc(k)}" title="رجّع القيمة الأصلية${sel.orig && k in sel.orig ? ': ' + esc(String(sel.orig[k])) : ''}">↺</button>` : '<span class="el-reset-sp"></span>';
  const en = sel.enums && sel.enums[k];
  let input;
  if (en && typeof v === 'string') input = `<select data-ep="${esc(k)}">${en.map((x) => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('')}${en.includes(v) ? '' : `<option selected>${esc(v)}</option>`}</select>`;
  else if (typeof v === 'number') input = `<input type="number" data-ep="${esc(k)}" value="${Math.round(v * 1000) / 1000}" step="${Math.abs(v) >= 20 ? 1 : 0.05}" />`;
  else if (typeof v === 'boolean') input = `<input type="checkbox" data-ep="${esc(k)}" ${v ? 'checked' : ''} />`;
  else if (Array.isArray(v)) input = `<input type="text" data-ep="${esc(k)}" data-arr="1" value="${esc(v.join(', '))}" dir="ltr" />`;
  else if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) input = `<input type="color" data-ep="${esc(k)}" value="${esc(v)}" />`;
  else if (typeof v === 'string' && (v.length > 24 || /[؀-ۿ]/.test(v))) input = `<textarea data-ep="${esc(k)}" rows="2" dir="auto">${esc(v)}</textarea>`;
  else input = `<input type="text" data-ep="${esc(k)}" value="${esc(v == null ? '' : v)}" dir="auto" />`;
  const kfb = typeof v === 'number' ? elKfBox(sel, k) : '';
  return `<div class="erow ${mod ? 'mod' : ''}" data-row="${esc(k)}"><label class="${typeof v === 'number' ? 'scrub' : ''}">${esc(k)}</label>${input}${reset}${kfb ? `<span></span>${kfb}` : ''}</div>${typeof v === 'number' ? laneFor(sel, k) : ''}`;
}
const TF_ROWS = [
  ['$x', 'X', 1, ''], ['$y', 'Y', 1, ''], ['$s', 'الحجم', 0.01, ''], ['$r', 'الدوران', 0.5, '°'], ['$o', 'الشفافية', 0.01, ''],
];
function tfRow(sel, name, label, step, unit) {
  const v = elVal(sel, name);
  const mod = isOverridden(sel, name);
  const shown = name === '$s' || name === '$o' ? Math.round(v * 100) : Math.round(v * 10) / 10;
  return `<div class="irow" data-tf="${name}"><label class="scrub">${label}</label><input type="number" data-etf="${name}" value="${shown}" step="${name === '$s' || name === '$o' ? 1 : step}" />
    <span class="unit">${name === '$s' || name === '$o' ? '%' : unit}${mod ? `<button class="el-reset" data-reset="${name}" title="رجّع">↺</button>` : ''}</span>${elKfBox(sel, name)}</div>${laneFor(sel, name)}`;
}
const ANIMS = [['none', 'بدون'], ['fade', 'تلاشي'], ['pop', 'نطّة'], ['zoom', 'تكبير'], ['up', 'من تحت'], ['down', 'من فوق'], ['left', 'من اليمين'], ['right', 'من اليسار'], ['spin', 'دوران'], ['type', 'كتابة حرف حرف'], ['draw', 'رسم (للأسهم)']];
const ELFX = [
  ['blur', 'ضبابية', 0.5, 0, 60], ['glow', 'توهج', 1, 0, 80], ['shadow', 'ظل', 1, 0, 80], ['bright', 'الإضاءة', 0.05, 0, 4, 1], ['contrast', 'التباين', 0.05, 0, 4, 1], ['sat', 'التشبع', 0.05, 0, 4, 1], ['hue', 'تدوير اللون', 1, -180, 180], ['gray', 'أبيض وأسود', 0.05, 0, 1], ['sepia', 'بني قديم', 0.05, 0, 1],
];
function renderElementInspector(box) {
  const sel = E.elSel;
  const o = entryFor(sel) || {};
  const main = elEntry(sel.ref, sel.key) || {};
  const di = dupeIndex(sel.key);
  const hidden = !!o.hidden;
  const g = di < 0 ? globalEntry(sel.key) : null;
  const props = sel.props || {};
  const order = ['text', 'label', 'x', 'y'];
  const keys = Object.keys(props)
    .filter((k) => !(sel.add && (k === 'uid' || k === 'kind')))
    .sort((a, b) => (order.includes(b) ? 1 : 0) - (order.includes(a) ? 1 : 0));
  const parents = (sel.chain || []).slice(1, 6);
  const fps = P.fps;
  const toSec = (f) => (f == null ? '' : Math.round((f / fps) * 100) / 100);
  const multi = E.elMulti.length;
  let html = `<div class="ins-head el"><span class="ins-icon">${icon(sel.add ? 'plusbox' : 'target')}</span>
      <div class="ins-title"><b>${esc(sel.tag === 'Add' ? 'عنصر مضاف · ' + (props.kind || '') : sel.tag)}</b><span class="mono">${esc(sel.key)} · ${esc(sel.ref)}${multi ? ` · +${multi} عنصر` : ''}</span></div>
      <button class="icon-btn sm" data-eact="close" title="إلغاء التحديد (Esc)">×</button></div>
    <div class="el-actions">
      <button data-eact="hide">${icon(hidden ? 'eye' : 'eye-off')}${sel.add ? 'حذف' : hidden ? 'إظهار' : 'حذف (إخفاء)'}</button>
      <button data-eact="dup" ${di >= 0 ? 'disabled' : ''}>${icon('copy')}تكرار</button>
      <button data-eact="resetall">${icon('reset')}إعادة تعيين</button>
      <button data-eact="lock" class="${main.locked ? 'on' : ''}">${icon(main.locked ? 'lock' : 'unlock')}${main.locked ? 'مقفول' : 'قفل'}</button>
      <button data-eact="solo" class="${ADV.solo === sel.key ? 'on' : ''}">${icon('solo')}عزل</button>
      ${di < 0 && !sel.add ? `<button data-eact="global" class="${g ? 'on' : ''}" title="نفس التعديل (الخصائص والمؤثرات والإخفاء) على هذا العنصر بكل لقطات الحلقة">${icon('layers')}${g ? 'كل اللقطات ✓' : 'كل اللقطات'}</button>` : ''}
    </div>
    ${parents.length ? `<div class="el-chain"><span>داخل:</span>${parents.map((k) => `<button data-parent="${esc(k)}">${esc(k)}</button>`).join('')}</div>` : ''}`;
  html += section(
    multi ? `محاذاة (${multi + 1} عناصر)` : 'محاذاة مع الصورة',
    `<div class="align-bar">${[['l', '⇤'], ['ch', '↔'], ['r', '⇥'], ['t', '⤒'], ['cv', '↕'], ['b', '⤓'], ['dh', '⇹'], ['dv', '⇳']].map(([k, t]) => `<button data-align="${k}" title="${{ l: 'يسار', ch: 'الوسط الأفقي', r: 'يمين', t: 'فوق', cv: 'الوسط العمودي', b: 'تحت', dh: 'توزيع أفقي', dv: 'توزيع عمودي' }[k]}" ${(k === 'dh' || k === 'dv') && multi < 2 ? 'disabled' : ''}>${t}</button>`).join('')}</div>`,
    !!multi,
  );
  html += section(
    'التحويل',
    TF_ROWS.map(([n, l, st, u]) => tfRow(sel, n, l, st, u)).join('') +
      `<div class="irow"><label>قلب</label><div class="ins-actions"><button class="small-btn ${o.tf && o.tf.fx ? 'on' : ''}" data-flip="fx">أفقي ⇋</button><button class="small-btn ${o.tf && o.tf.fy ? 'on' : ''}" data-flip="fy">عمودي ⇵</button></div></div>
      <div class="muted small">X وY والحجم والدوران تشتغل على أي عنصر. ${movesByProps(sel) ? 'السحب بالشاشة يغيّر x وy حق العنصر نفسه.' : ''}</div>`,
  );
  html += section(
    'التوقيت والحركة',
    `<div class="el-time"><label class="field"><span>يظهر من (ث)</span><input type="number" data-etime="from" value="${toSec(o.from)}" step="0.05" min="0" placeholder="بداية اللقطة" /></label>
      <label class="field"><span>يختفي عند (ث)</span><input type="number" data-etime="to" value="${toSec(o.to)}" step="0.05" min="0" placeholder="نهاية اللقطة" /></label></div>
      <div class="el-anim"><label>دخول</label>${selectHtml('anIn.type', (o.anIn && o.anIn.type) || 'none', ANIMS).replace('data-f=', 'data-ean=')}<input type="number" data-eandur="anIn" value="${toSec((o.anIn && o.anIn.dur) || 15)}" step="0.05" min="0.05" /></div>
      <div class="el-anim"><label>خروج</label>${selectHtml('anOut.type', (o.anOut && o.anOut.type) || 'none', ANIMS).replace('data-f=', 'data-ean=')}<input type="number" data-eandur="anOut" value="${toSec((o.anOut && o.anOut.dur) || 15)}" step="0.05" min="0.05" /></div>
      <button class="small-btn wide" data-eact="time-here">${icon('mark-in')}يظهر من المؤشر · ${icon('mark-out')}بالـ Shift يختفي عند المؤشر</button>`,
    !!(o.from != null || o.to != null || o.anIn || o.anOut),
  );
  const fx = o.fx || {};
  html += section(
    'المؤثرات',
    ELFX.map(([k, label, step, min, max, def = 0]) => `<div class="fx-row"><label>${label}</label><input type="range" data-efx="${k}" min="${min}" max="${max}" step="${step}" value="${fx[k] != null ? fx[k] : def}" /><input type="number" data-efxn="${k}" min="${min}" max="${max}" step="${step}" value="${fx[k] != null ? fx[k] : def}" />${fx[k] != null ? `<button class="fx-del" data-efxdel="${k}" title="شيل">×</button>` : '<span></span>'}</div>`).join('') +
      `<div class="fx-row"><label>لون التوهج</label><input type="color" data-efxc="glowColor" value="${fx.glowColor || '#ffe9a0'}" /><span></span><span></span></div>`,
    !!Object.keys(fx).length,
  );
  html += section(sel.add ? 'خصائص العنصر المضاف' : 'خصائص العنصر', keys.length ? keys.map((k) => elPropRow(sel, k, props[k])).join('') : '<div class="muted small">هذا العنصر ما عنده خصائص بسيطة. استخدم التحويل فوق، أو جرّب العنصر الأب، أو اطلب من Claude.</div>');
  if (di < 0 && main.dupes && main.dupes.length)
    html += section('النسخ المضافة', main.dupes.map((d, i) => `<div class="dupe-row"><button data-pickdupe="${i + 1}">نسخة ${i + 1}${d && d.hidden ? ' (مخفية)' : ''}</button><button class="icon-btn sm" data-deldupe="${i}" title="حذف النسخة">${icon('trash')}</button></div>`).join(''));
  html += `<div class="el-note muted small">التعديل يبين بالمعاينة فوراً وبالتصدير. Shift+كلك يحدد أكثر من عنصر، Ctrl+كلك يختار أعمق عنصر، دبل كلك يدخل للي داخله، والأسهم تحرّكه (Shift: ×10).</div>
    <button class="small-btn wide" data-eact="ask">${icon('note')}اطلب من Claude تعديل هذا العنصر</button>`;
  box.innerHTML = html;
  paintIcons(box);
}
function refreshElementValues() {
  const sel = E.elSel;
  if (!sel) return;
  for (const el of $$('#inspector [data-ep]')) {
    const k = el.dataset.ep;
    const v = sel.props ? sel.props[k] : undefined;
    if (document.activeElement === el || v === undefined) continue;
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = Array.isArray(v) ? v.join(', ') : typeof v === 'number' ? Math.round(v * 1000) / 1000 : v;
  }
  for (const el of $$('#inspector [data-etf]')) {
    if (document.activeElement === el) continue;
    const n = el.dataset.etf;
    const v = elVal(sel, n);
    el.value = n === '$s' || n === '$o' ? Math.round(v * 100) : Math.round(v * 10) / 10;
  }
  for (const b of $$('#inspector [data-ekf]')) b.classList.toggle('on', elKeyOn(sel, b.dataset.ekf));
  for (const ph of $$('#inspector [data-el-lane] .kph')) {
    const dur = shotDur(sel.ref) || 1;
    ph.style.left = `${(shotFrame(sel.ref) / dur) * 100}%`;
  }
}
let elBefore = null;
function applyElInput(el, final) {
  const sel = E.elSel;
  if (!sel) return;
  if (!elBefore) elBefore = JSON.stringify(E.edl);
  if (el.dataset.etf) {
    const n = el.dataset.etf;
    let v = parseFloat(el.value);
    if (isNaN(v)) return;
    if (n === '$s' || n === '$o') v /= 100;
    setElVal(sel, n, v);
  } else if (el.dataset.ep) {
    const k = el.dataset.ep;
    const old = sel.props ? sel.props[k] : undefined;
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.dataset.arr) v = el.value.split(/[,\s]+/).filter(Boolean).map(Number);
    else if (typeof old === 'number') v = parseFloat(el.value);
    else v = el.value;
    if (typeof v === 'number' && isNaN(v)) return;
    setElVal(sel, k, v);
  } else if (el.dataset.efx || el.dataset.efxn || el.dataset.efxc) {
    const k = el.dataset.efx || el.dataset.efxn || el.dataset.efxc;
    const o = entryFor(sel, true);
    o.fx = o.fx || {};
    o.fx[k] = el.dataset.efxc ? el.value : parseFloat(el.value) || 0;
    const twin = $(`#inspector [data-efx${el.dataset.efx ? 'n' : ''}="${k}"]`);
    if (twin && twin !== el && !el.dataset.efxc) twin.value = el.value;
  } else if (el.dataset.etime) {
    const o = entryFor(sel, true);
    const v = el.value === '' ? null : Math.round(parseFloat(el.value) * P.fps);
    o[el.dataset.etime] = v != null && !isNaN(v) ? Math.max(0, v) : null;
  } else if (el.dataset.ean) {
    const o = entryFor(sel, true);
    const key = el.dataset.ean.split('.')[0];
    o[key] = el.value === 'none' ? null : { type: el.value, dur: (o[key] && o[key].dur) || 15 };
  } else if (el.dataset.eandur) {
    const o = entryFor(sel, true);
    const key = el.dataset.eandur;
    if (o[key]) o[key].dur = Math.max(1, Math.round(parseFloat(el.value) * P.fps) || 15);
  }
  syncPlayer();
  requestElRectSoon();
  if (final) {
    cleanElements();
    pushUndo(elBefore, 'تعديل عنصر');
    elBefore = null;
    commit();
  }
}
$('#inspector').addEventListener('input', (e) => {
  const el = e.target.closest('[data-ep],[data-etf],[data-efx],[data-efxn],[data-efxc]');
  if (el && E.elSel) applyElInput(el, false);
});
$('#inspector').addEventListener('change', (e) => {
  const el = e.target.closest('[data-ep],[data-etf],[data-efx],[data-efxn],[data-efxc],[data-etime],[data-ean],[data-eandur]');
  if (el && E.elSel) applyElInput(el, true);
});
$('#inspector').addEventListener('click', (e) => {
  if (!E.elSel) return;
  const sel = E.elSel;
  const reset = e.target.closest('[data-reset]');
  if (reset) return edit(() => resetElProp(sel, reset.dataset.reset), 'رجوع قيمة'), requestElRectSoon();
  const ekf = e.target.closest('[data-ekf]');
  if (ekf) return toggleElKey(sel, ekf.dataset.ekf);
  const ekn = e.target.closest('[data-ekn]');
  if (ekn) return jumpElKey(sel, ekn.dataset.k, +ekn.dataset.ekn);
  const flip = e.target.closest('[data-flip]');
  if (flip)
    return edit(() => {
      const o = entryFor(sel, true);
      o.tf = o.tf || {};
      o.tf[flip.dataset.flip] = !o.tf[flip.dataset.flip];
      ensurePivot(sel, o);
      cleanElements();
    }, 'قلب عنصر');
  const al = e.target.closest('[data-align]');
  if (al) return alignElements(al.dataset.align);
  const fd = e.target.closest('[data-efxdel]');
  if (fd)
    return edit(() => {
      const o = entryFor(sel, true);
      if (o.fx) delete o.fx[fd.dataset.efxdel];
      cleanElements();
    }, 'شيل مؤثر');
  const par = e.target.closest('[data-parent]');
  if (par) {
    const chain = sel.chain || [];
    const i = chain.indexOf(par.dataset.parent);
    E.elSel = { ref: sel.ref, key: par.dataset.parent, chain: chain.slice(i), tag: par.dataset.parent.split(/[:#+]/)[0], props: {}, rect: null };
    if (ADV.on) ADV.ctx = chain[i + 1] || null;
    requestElRect();
    renderInspector();
    return;
  }
  const pd = e.target.closest('[data-pickdupe]');
  if (pd) {
    E.elSel = { ...sel, key: `${sel.key.split('+')[0]}+${pd.dataset.pickdupe}`, rect: null };
    requestElRect();
    renderInspector();
    return;
  }
  const dd = e.target.closest('[data-deldupe]');
  if (dd)
    return edit(() => {
      const o = elEntry(sel.ref, sel.key);
      if (o && o.dupes) o.dupes.splice(+dd.dataset.deldupe, 1);
      cleanElements();
    }, 'حذف نسخة');
  const a = e.target.closest('[data-eact]');
  if (!a) return;
  const act = a.dataset.eact;
  if (act === 'close') return selectElement(null);
  if (act === 'hide') return toggleElementHidden();
  if (act === 'dup') return duplicateElement();
  if (act === 'lock') return toggleElementLock(sel.key);
  if (act === 'solo') return toggleSolo(sel.key);
  if (act === 'global') return toggleGlobal(sel);
  if (act === 'time-here')
    return edit(() => {
      const o = entryFor(sel, true);
      o[e.shiftKey ? 'to' : 'from'] = shotFrame(sel.ref);
    }, 'توقيت عنصر');
  if (act === 'resetall')
    return edit(() => {
      const base = sel.key.split('+')[0];
      if (sel.add) {
        const o = E.edl.elements[sel.ref][base];
        if (o) delete E.edl.elements[sel.ref][base];
      } else if (E.edl.elements && E.edl.elements[sel.ref]) delete E.edl.elements[sel.ref][base];
      cleanElements();
      E.elSel = { ...sel, key: base, rect: null };
      setTimeout(requestElRect, 120);
    }, 'إعادة تعيين عنصر');
  if (act === 'ask') {
    setTarget(null);
    $('#note').value = `بلقطة ${sel.ref}، العنصر «${sel.key}» (${sel.tag}): `;
    selectSideTab('claude');
    $('#note').focus();
  }
});
function toggleElementHidden() {
  const sel = E.elSel;
  if (!sel) return;
  if (sel.add) return deleteAdd(sel);
  edit(() => {
    const o = entryFor(sel, true);
    o.hidden = !o.hidden;
    sel.hidden = o.hidden;
    cleanElements();
  }, sel.hidden ? 'إظهار عنصر' : 'إخفاء عنصر');
  toast(sel.hidden ? 'انخفى العنصر. يبين بلوحة الطبقات وتگدر ترجعه' : 'رجع العنصر');
  drawElBox();
}
function toggleElementLock(key) {
  const ref = (E.elSel && E.elSel.ref) || ADV.ref;
  edit(() => {
    const o = elEntry(ref, key, true);
    o.locked = !o.locked;
    cleanElements();
  }, 'قفل عنصر');
  if (E.elSel && E.elSel.key === key) E.elSel.locked = !E.elSel.locked;
  drawElBox();
}
// كل اللقطات: الخصائص (بدون المكان) والمؤثرات والإخفاء تنتقل لـ '*'
function toggleGlobal(sel) {
  const base = sel.key.split('+')[0];
  edit((edl) => {
    edl.elements = edl.elements || {};
    const g = edl.elements['*'] && edl.elements['*'][base];
    if (g) {
      delete edl.elements['*'][base];
      if (!Object.keys(edl.elements['*']).length) delete edl.elements['*'];
      toast('انشال التطبيق على كل اللقطات (التعديل باقي بهاي اللقطة بس إذا موجود)');
    } else {
      const o = elEntry(sel.ref, sel.key, true);
      const n = {};
      if (o.props) {
        const p = { ...o.props };
        delete p.x;
        delete p.y;
        if (Object.keys(p).length) n.props = p;
        for (const k of Object.keys(p)) delete o.props[k];
      }
      if (o.fx) (n.fx = o.fx), delete o.fx;
      if (o.hidden) (n.hidden = true), delete o.hidden;
      if (o.tf && (o.tf.s != null || o.tf.o != null || o.tf.fx || o.tf.fy)) n.tf = { s: o.tf.s, o: o.tf.o, fx: o.tf.fx, fy: o.tf.fy, px: o.tf.px, py: o.tf.py };
      edl.elements['*'] = edl.elements['*'] || {};
      edl.elements['*'][base] = n;
      toast(Object.keys(n).length ? `«${base}» صار بنفس التعديل بكل لقطات الحلقة` : 'غيّر خاصية أو لون أول، وبعدها طبّقه على كل اللقطات');
    }
    cleanElements();
  }, 'تعديل بكل اللقطات');
  requestElRectSoon();
}
// السحب على اسم الخاصية يغيّر الرقم
$('#inspector').addEventListener('pointerdown', (e) => {
  const lab = e.target.closest('.erow label.scrub, .irow[data-tf] label.scrub');
  if (!lab || !E.elSel) return;
  const input = lab.parentElement.querySelector('input[type="number"]');
  if (!input) return;
  e.preventDefault();
  e.stopPropagation();
  const sx = e.clientX;
  const v0 = parseFloat(input.value) || 0;
  const step = parseFloat(input.step) || 1;
  const move = (ev) => {
    input.value = Math.round((v0 + Math.round((ev.clientX - sx) / 2) * step * (ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1)) * 1000) / 1000;
    applyElInput(input, false);
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    applyElInput(input, true);
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
});

// ---------- محاذاة وتوزيع ----------
function alignElements(how) {
  const sel = E.elSel;
  const all = [sel, ...E.elMulti].filter((m) => m && m.rect);
  if (!all.length) return;
  const cr = compRect();
  const ir = $('#player').getBoundingClientRect();
  const st = stageRect();
  const off = { x: ir.left - st.left, y: ir.top - st.top };
  const frame = { x: cr.x - off.x, y: cr.y - off.y, w: cr.w, h: cr.h };
  const B = all.length > 1 ? { x: Math.min(...all.map((m) => m.rect.x)), y: Math.min(...all.map((m) => m.rect.y)) } : frame;
  if (all.length > 1) {
    B.w = Math.max(...all.map((m) => m.rect.x + m.rect.w)) - B.x;
    B.h = Math.max(...all.map((m) => m.rect.y + m.rect.h)) - B.y;
  }
  const deltas = new Map();
  if (how === 'dh' || how === 'dv') {
    const hor = how === 'dh';
    const sorted = [...all].sort((a, b) => (hor ? a.rect.x + a.rect.w / 2 - (b.rect.x + b.rect.w / 2) : a.rect.y + a.rect.h / 2 - (b.rect.y + b.rect.h / 2)));
    const c0 = hor ? sorted[0].rect.x + sorted[0].rect.w / 2 : sorted[0].rect.y + sorted[0].rect.h / 2;
    const last = sorted[sorted.length - 1];
    const c1 = hor ? last.rect.x + last.rect.w / 2 : last.rect.y + last.rect.h / 2;
    sorted.forEach((m, i) => {
      const target = c0 + ((c1 - c0) * i) / (sorted.length - 1);
      const cur = hor ? m.rect.x + m.rect.w / 2 : m.rect.y + m.rect.h / 2;
      deltas.set(m, hor ? [target - cur, 0] : [0, target - cur]);
    });
  } else {
    for (const m of all) {
      const r = m.rect;
      const d = {
        l: [B.x - r.x, 0], r: [B.x + B.w - (r.x + r.w), 0], ch: [B.x + B.w / 2 - (r.x + r.w / 2), 0],
        t: [0, B.y - r.y], b: [0, B.y + B.h - (r.y + r.h)], cv: [0, B.y + B.h / 2 - (r.y + r.h / 2)],
      }[how];
      deltas.set(m, d);
    }
  }
  edit(() => {
    for (const [m, [dx, dy]] of deltas) {
      if (!dx && !dy) continue;
      moveSel(m, dx, dy, moveBase(m));
      m.rect = { ...m.rect, x: m.rect.x + dx, y: m.rect.y + dy };
    }
  }, 'محاذاة عناصر');
  drawElBox();
  requestElRectSoon();
}

// ---------- قائمة عناصر اللقطة (بمفتّش اللقطة) ----------
function requestElementList(ref) {
  afterSync(() => cmd('elements', { ref }));
}
function renderElementList(ref, list) {
  const box = $('#el-list');
  if (!box) return;
  const ov = elOverrides(ref);
  const hiddenKeys = Object.keys(ov).filter((k) => ov[k].hidden);
  const rows = list.map((it) => `<div class="el-item ${ov[it.key] ? 'mod' : ''} ${it.hidden ? 'off' : ''}" data-key="${esc(it.key)}"><span class="mono">${esc(it.key)}</span>${it.props && it.props.text ? `<span class="el-txt">${esc(String(it.props.text).slice(0, 30))}</span>` : ''}</div>`);
  for (const k of hiddenKeys) if (!list.some((x) => x.key === k)) rows.push(`<div class="el-item off mod" data-key="${esc(k)}"><span class="mono">${esc(k)}</span><span class="el-txt">مخفي</span></div>`);
  box.innerHTML = rows.length ? rows.join('') : '<div class="muted small">ما في عناصر معلّمة بهذا الفريم. حرّك المؤشر داخل اللقطة.</div>';
  box.querySelectorAll('.el-item').forEach((el) =>
    el.addEventListener('click', () => {
      const it = list.find((x) => x.key === el.dataset.key) || { key: el.dataset.key, tag: el.dataset.key.split(/[:#]/)[0], props: {}, hidden: true };
      selectElement({ ...it, ref, chain: [it.key], rect: null });
      requestElRect();
    }),
  );
}

// ================= الانتقالات =================
const TRANSITIONS = [
  ['dissolve', 'ذوبان'], ['dip', 'عبر الأسود'], ['wipe', 'مسح'], ['slide', 'دفع لليسار'], ['slide-right', 'دفع لليمين'], ['zoom', 'تكبير'], ['blur', 'ضبابية'],
];
const trName = (t) => (TRANSITIONS.find((x) => x[0] === t) || [t, t])[1];
function adjacentPairs(trackId) {
  const list = clipsOn(trackId).filter((c) => c.type !== 'audio').sort((a, b) => a.start - b.start);
  const pairs = [];
  for (let i = 0; i < list.length - 1; i++) if (Math.abs(list[i + 1].start - (list[i].start + list[i].dur)) <= 1) pairs.push([list[i], list[i + 1]]);
  return pairs;
}
function pruneTransitions() {
  if (!E.edl || !E.edl.transitions) return;
  E.edl.transitions = E.edl.transitions.filter((t) => {
    const a = clipById(t.a);
    const b = clipById(t.b);
    return a && b && a.track === b.track && Math.abs(b.start - (a.start + a.dur)) <= 1;
  });
  if (E.trSel && !E.edl.transitions.some((t) => t.id === E.trSel)) E.trSel = null;
}
function addTransition(a, b, type, dur) {
  E.edl.transitions = (E.edl.transitions || []).filter((t) => !(t.a === a.id && t.b === b.id));
  const d = dur || Math.round(P.fps * 0.6);
  const tr = { id: uid(), a: a.id, b: b.id, type, dur: Math.min(d, Math.floor(Math.min(a.dur, b.dur) * 0.9)) };
  E.edl.transitions.push(tr);
  return tr;
}
function nearestCut(trackId, frame, maxFrames) {
  let best = null;
  for (const [a, b] of adjacentPairs(trackId)) {
    const d = Math.abs(b.start - frame);
    if ((maxFrames == null || d <= maxFrames) && (!best || d < best.d)) best = { a, b, d };
  }
  return best;
}
function transitionAtPlayhead(type) {
  const m = mainTrack();
  const cut = m && nearestCut(m.id, P.frame, P.fps * 3);
  if (!cut) return toast('ما في قطع قريب من المؤشر بالمسار الرئيسي', true);
  let tr;
  edit(() => (tr = addTransition(cut.a, cut.b, type || 'dissolve')));
  selectTransition(tr.id);
}
function renderTransitions() {
  if (!E.edl) return;
  for (const tr of E.edl.transitions || []) {
    const a = clipById(tr.a);
    const b = clipById(tr.b);
    if (!a || !b) continue;
    const row = tracksEl.querySelector(`.trk[data-track="${a.track}"]`);
    if (!row) continue;
    const w = Math.max(16, tr.dur * E.ppf);
    const el = document.createElement('div');
    el.className = `trn ${E.trSel === tr.id ? 'sel' : ''}`;
    el.dataset.tr = tr.id;
    el.title = `${trName(tr.type)} · ${secs(tr.dur, P.fps)}ث`;
    el.style.left = `${b.start * E.ppf - w / 2}px`;
    el.style.width = `${w}px`;
    el.innerHTML = `<span class="bow"></span>${w > 70 ? `<span class="trl">${esc(trName(tr.type))}</span>` : ''}`;
    row.appendChild(el);
  }
}
function selectTransition(id) {
  E.trSel = id;
  E.elSel = null;
  show($('#elbox'), false);
  E.sel = new Set();
  renderTimeline();
  selectSideTab('inspector');
  renderInspector();
}
function renderTransitionInspector(box) {
  const tr = (E.edl.transitions || []).find((t) => t.id === E.trSel);
  if (!tr) return (E.trSel = null), renderInspector();
  const a = clipById(tr.a);
  const b = clipById(tr.b);
  box.innerHTML = `<div class="ins-head" style="--cc:#b07a2a"><span class="ins-icon">${icon('transition')}</span><div class="ins-title"><b>انتقال: ${esc(trName(tr.type))}</b><span>${esc(clipLabel(a))} ← ${esc(clipLabel(b))}</span></div><button class="icon-btn sm" data-tact="delete" title="حذف">${icon('trash')}</button></div>
    ${section('الانتقال', `<div class="tr-grid">${TRANSITIONS.map(([k, l]) => `<button class="${tr.type === k ? 'on' : ''}" data-ttype="${k}">${esc(l)}</button>`).join('')}</div>
      <div class="irow"><label class="scrub">المدة</label><input type="number" id="tr-dur" value="${secs(tr.dur, P.fps)}" step="0.05" min="0.05" /><span class="unit">ث</span><span></span></div>
      <button class="small-btn wide" data-tact="all">طبّق على كل القطعات بهذا المسار</button>`)}`;
  paintIcons(box);
}
$('#inspector').addEventListener('click', (e) => {
  if (!E.trSel) return;
  const tr = (E.edl.transitions || []).find((t) => t.id === E.trSel);
  if (!tr) return;
  const tt = e.target.closest('[data-ttype]');
  if (tt) return edit(() => (tr.type = tt.dataset.ttype));
  const ta = e.target.closest('[data-tact]');
  if (!ta) return;
  if (ta.dataset.tact === 'delete') {
    edit(() => (E.edl.transitions = E.edl.transitions.filter((t) => t.id !== tr.id)));
    E.trSel = null;
    renderInspector();
  } else if (ta.dataset.tact === 'all') {
    const track = clipById(tr.a).track;
    edit(() => adjacentPairs(track).forEach(([a, b]) => addTransition(a, b, tr.type, tr.dur)));
    toast('انطبق الانتقال على كل القطعات');
  }
});
$('#inspector').addEventListener('change', (e) => {
  if (!E.trSel || e.target.id !== 'tr-dur') return;
  const tr = (E.edl.transitions || []).find((t) => t.id === E.trSel);
  const v = Math.max(2, Math.round((parseFloat(e.target.value) || 0.5) * P.fps));
  if (tr) edit(() => (tr.dur = v));
});
function renderTransitionLibrary() {
  const box = $('#transitions-lib');
  box.innerHTML = TRANSITIONS.map(([k, l]) => `<div class="eitem tr-tile" data-t="${k}"><span class="tr-prev tp-${k}"><i></i><b></b></span><span>${esc(l)}</span></div>`).join('');
  box.querySelectorAll('.eitem').forEach((el) => {
    el.draggable = true;
    el.addEventListener('dragstart', (e) => e.dataTransfer.setData('application/x-tinystudio', JSON.stringify({ kind: 'transition', type: el.dataset.t })));
    el.addEventListener('dblclick', () => transitionAtPlayhead(el.dataset.t));
  });
}
function dropTransition(item, e) {
  const { track: t, frame } = dropInfo(e);
  const tid = t && t.kind === 'video' ? t.id : mainTrack().id;
  const cut = nearestCut(tid, frame, Math.max(24 / E.ppf, P.fps));
  if (!cut) return toast('اسحب الانتقال على القطع بين لقطتين متلاصقتين', true);
  let tr;
  edit(() => (tr = addTransition(cut.a, cut.b, item.type)));
  selectTransition(tr.id);
}
