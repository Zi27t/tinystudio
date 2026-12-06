// TinyStudio 0.5: أدوات المونتاج الاحترافية (مثل بريمير)
// Ripple وRolling وRate Stretch وSlip وSlide، والقص بالمؤشر، وQ/W/E، وIn/Out وLift/Extract،
// والتحريك بالكيبورد، والتجميع والربط، وتعطيل المقطع، والسرعة والمدة، وJ/K/L

const TOOL_INFO = {
  select: ['أداة التحديد', 'pointer'],
  track: ['تحديد المسار للأمام', 'track-fwd'],
  ripple: ['Ripple: قص وسحب الي بعده', 'ripple'],
  roll: ['Rolling: تحريك نقطة القطع', 'roll'],
  rate: ['Rate Stretch: تغيير السرعة بالسحب', 'rate'],
  slip: ['Slip: تغيير المحتوى بدون تحريك', 'slip'],
  slide: ['Slide: تحريك المقطع بين جيرانه', 'slide'],
  razor: ['الشفرة', 'razor'],
  pen: ['القلم: كيفريمات الشفافية والصوت', 'pen'],
  hand: ['اليد: تحريك التايملاين', 'hand'],
  zoom: ['الزوم (Alt للتصغير)', 'zoom-in'],
};
function setTool(t) {
  if (!TOOL_INFO[t]) t = 'select';
  E.tool = t;
  $$('.tool[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
  tracksEl.className = `tracks tool-${t}`;
  renderTimeline();
}

// ---------- المسارات المستهدفة ----------
const firstAudio = () => tracks().find((t) => t.kind === 'audio');
const isTarget = (t) => (t.target != null ? !!t.target : !!t.main || t === firstAudio());
const targetTracks = () => tracks().filter((t) => isTarget(t) && !t.locked);
const clipAt = (t, f) => clipsOn(t.id).find((c) => f >= c.start && f < c.start + c.dur && !c.disabled) || clipsOn(t.id).find((c) => f >= c.start && f < c.start + c.dur);
const srcLimit = (c) => ((c.type === 'audio' || c.type === 'video') && c.srcDur ? c.srcDur : Infinity);

// ---------- القص عند المؤشر ----------
function addEdit(allTracks) {
  if (!E.edl) return;
  const f = Math.round(P.frame);
  let targets = allTracks ? [] : selected().filter((c) => f > c.start && f < c.start + c.dur);
  if (!targets.length) {
    const list = allTracks ? tracks().filter((t) => !t.locked) : targetTracks();
    targets = E.edl.clips.filter((c) => list.some((t) => t.id === c.track) && f > c.start && f < c.start + c.dur);
  }
  if (!targets.length) return toast('المؤشر مو فوق أي مقطع بالمسارات المستهدفة', true);
  edit(() => targets.forEach((c) => splitClip(c, f)), allTracks ? 'قص بكل المسارات' : 'قص عند المؤشر');
}

// سحب كل الي بعد نقطة معيّنة (المسار الرئيسي يسحب كل المسارات حتى يبقى الصوت متزامن)
function rippleAfter(c, from, delta) {
  const t = trackById(c.track);
  for (const k of E.edl.clips) {
    if (k.id === c.id) continue;
    const kt = trackById(k.track);
    if (!kt || kt.locked) continue;
    if (!t.main && k.track !== c.track) continue;
    if (k.start >= from - 0.5) k.start = Math.max(0, k.start + delta);
  }
}

// Q و W: قص بداية أو نهاية المقطع للمؤشر وسد الفراغ
function rippleTrimToPlayhead(side) {
  if (!E.edl) return;
  const f = Math.round(P.frame);
  let c = selected().find((k) => f > k.start && f < k.start + k.dur);
  if (!c) {
    const m = mainTrack();
    c = m && clipAt(m, f);
  }
  if (!c || f <= c.start || f >= c.start + c.dur) return toast('حط المؤشر داخل مقطع', true);
  // مثل بريمير: نفس المدى ينشال من كل المسارات المستهدفة (الصورة والصوت) والباقي يتسحب، حتى يبقى كلشي متزامن
  const [a, b] = side === 'start' ? [c.start, f] : [f, c.start + c.dur];
  const ids = [...new Set([...targetTracks().map((t) => t.id), c.track])];
  edit((edl) => {
    cutRange(ids, a, b);
    for (const k of edl.clips) {
      const t = trackById(k.track);
      if (t && !t.locked && k.start >= b - 0.5) k.start -= b - a;
    }
    for (const m of edl.markers || []) if (m.f >= b) m.f -= b - a;
  }, side === 'start' ? 'قص البداية للمؤشر' : 'قص النهاية للمؤشر');
  seek(a);
}

// E: مد حافة المقطع المحدد للمؤشر
function extendEdit() {
  const c = selected()[0];
  if (!c) return toast('حدد مقطع أول', true);
  const f = Math.round(P.frame);
  const sp = c.speed || 1;
  edit(() => {
    if (f > c.start + c.dur) c.dur = Math.min(f - c.start, Math.floor((srcLimit(c) - (c.in || 0)) / sp));
    else if (f < c.start) {
      const d = Math.min(c.start - f, Math.floor((c.in || 0) / sp));
      c.start -= d;
      c.in = (c.in || 0) - d * sp;
      c.dur += d;
    }
  }, 'مد الحافة للمؤشر');
}

// ---------- In / Out ----------
const io = () => (E.edl && E.edl.io) || {};
function setIn(f) {
  edit((edl) => {
    edl.io = edl.io || {};
    edl.io.i = Math.round(f == null ? P.frame : f);
    if (edl.io.o != null && edl.io.o <= edl.io.i) delete edl.io.o;
  }, 'نقطة البداية');
}
function setOut(f) {
  edit((edl) => {
    edl.io = edl.io || {};
    edl.io.o = Math.round(f == null ? P.frame : f) + 1;
    if (edl.io.i != null && edl.io.i >= edl.io.o) delete edl.io.i;
  }, 'نقطة النهاية');
}
function clearIO(which) {
  edit((edl) => {
    if (!edl.io) return;
    if (!which || which === 'i') delete edl.io.i;
    if (!which || which === 'o') delete edl.io.o;
    if (edl.io.i == null && edl.io.o == null) delete edl.io;
  }, 'مسح In/Out');
}
// المدى: [بداية، نهاية) بالفريمات، أو null
function ioRange() {
  const r = io();
  if (r.i == null && r.o == null) return null;
  const a = r.i != null ? r.i : 0;
  const b = r.o != null ? r.o : edlEnd();
  return b > a ? [a, b] : null;
}
function drawIO() {
  const el = $('#io-range');
  if (!el) return;
  const r = ioRange();
  if (!r) return show(el, false);
  el.style.left = `${r[0] * E.ppf}px`;
  el.style.width = `${(r[1] - r[0]) * E.ppf}px`;
  show(el, true);
}

// X: In/Out حول المقطع الي تحت المؤشر
function markClip() {
  const f = P.frame;
  const c = selected().find((k) => f >= k.start && f < k.start + k.dur) || targetTracks().map((t) => clipAt(t, f)).find(Boolean);
  if (!c) return toast('ما في مقطع تحت المؤشر', true);
  edit((edl) => (edl.io = { i: c.start, o: c.start + c.dur }), 'In/Out حول المقطع');
}
// انتقال صوت: تلاشي متقاطع عند أقرب قطع بين مقطعين صوت متلاصقين
function audioCrossfade() {
  const f = P.frame;
  const d = Math.round(P.fps * 0.5);
  let best = null;
  for (const t of tracks().filter((x) => x.kind === 'audio' && !x.locked)) {
    const list = clipsOn(t.id).sort((a, b) => a.start - b.start);
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1];
      const b = list[i];
      if (Math.abs(a.start + a.dur - b.start) > 1) continue;
      const dist = Math.abs(b.start - f);
      if (!best || dist < best.dist) best = { a, b, dist };
    }
  }
  const sel = selected().filter((c) => c.type === 'audio');
  if (!best && !sel.length) return toast('ما في قطع صوت قريب', true);
  edit(() => {
    if (best && best.dist < P.fps * 3) {
      best.a.fadeOut = Math.min(d, Math.floor(best.a.dur / 2));
      best.b.fadeIn = Math.min(d, Math.floor(best.b.dur / 2));
    } else sel.forEach((c) => ((c.fadeIn = Math.min(d, c.dur >> 1)), (c.fadeOut = Math.min(d, c.dur >> 1))));
  }, 'انتقال صوت');
}

// قطع مدى من مسار: يقسم عند الحدود ويشيل الي بالنص
function cutRange(trackIds, a, b) {
  for (const c of [...E.edl.clips]) {
    if (!trackIds.includes(c.track)) continue;
    if (c.start < a && c.start + c.dur > a) splitClip(c, a);
  }
  for (const c of [...E.edl.clips]) {
    if (!trackIds.includes(c.track)) continue;
    if (c.start < b && c.start + c.dur > b) splitClip(c, b);
  }
  E.edl.clips = E.edl.clips.filter((c) => !(trackIds.includes(c.track) && c.start >= a && c.start + c.dur <= b));
}
function liftExtract(extract) {
  const r = ioRange();
  if (!r) return toast('حدد نقطة بداية (I) ونهاية (O) أول', true);
  const ids = targetTracks().map((t) => t.id);
  if (!ids.length) return toast('ما في مسارات مستهدفة. فعّل الاستهداف من رأس المسار', true);
  const [a, b] = r;
  edit((edl) => {
    cutRange(ids, a, b);
    if (extract) {
      for (const c of edl.clips) {
        const t = trackById(c.track);
        if (t && !t.locked && c.start >= b - 0.5) c.start -= b - a;
      }
      for (const m of edl.markers || []) if (m.f >= b) m.f -= b - a;
      delete edl.io;
    }
    E.sel = new Set();
  }, extract ? 'Extract' : 'Lift');
  if (extract) seek(a);
}

// ---------- التنقل ----------
function editPoints() {
  const pts = new Set([0, edlEnd()]);
  const list = targetTracks().length ? targetTracks() : tracks();
  for (const c of E.edl.clips) if (list.some((t) => t.id === c.track)) pts.add(c.start), pts.add(c.start + c.dur);
  return [...pts].sort((a, b) => a - b);
}
function gotoEdit(dir) {
  if (!E.edl) return;
  const pts = editPoints();
  const f = P.frame;
  const p = dir > 0 ? pts.find((x) => x > f + 0.5) : [...pts].reverse().find((x) => x < f - 0.5);
  if (p != null) seek(Math.min(p, edlEnd() - 1));
}
function gotoMarker(dir) {
  const ms = ((E.edl && E.edl.markers) || []).map((m) => m.f).sort((a, b) => a - b);
  const f = P.frame;
  const p = dir > 0 ? ms.find((x) => x > f + 0.5) : [...ms].reverse().find((x) => x < f - 0.5);
  if (p != null) seek(p);
  else toast(dir > 0 ? 'ما في علامة بعد المؤشر' : 'ما في علامة قبل المؤشر');
}
function selectAtPlayhead() {
  const f = P.frame;
  const ids = E.edl.clips.filter((c) => targetTracks().some((t) => t.id === c.track) && f >= c.start && f < c.start + c.dur).map((c) => c.id);
  clearSubSelection();
  E.sel = new Set(ids);
  renderSelection();
}

// ---------- التحريك بالكيبورد ----------
function nudge(frames) {
  const list = selected().filter((c) => !trackById(c.track).locked);
  if (!list.length) return false;
  const min = Math.min(...list.map((c) => c.start));
  const d = Math.max(frames, -min);
  if (!d) return true;
  edit(() => list.forEach((c) => (c.start += d)), 'تحريك المقطع');
  return true;
}
function moveTrack(dir) {
  const list = selected().filter((c) => !trackById(c.track).locked);
  if (!list.length) return false;
  edit(() => {
    for (const c of list) {
      const same = tracks().filter((t) => t.kind === trackById(c.track).kind && !t.locked);
      const i = same.findIndex((t) => t.id === c.track);
      // المسارات مرتبة من فوق لتحت: فوق = الفهرس الأصغر
      const ni = clamp(i - dir, 0, same.length - 1);
      c.track = same[ni].id;
    }
  }, 'نقل لمسار ثاني');
  return true;
}

// ---------- القص واللصق بنمط أدوبي ----------
function cutSelected() {
  if (!selected().length) return;
  copySelected();
  deleteSelected(false);
}
function pasteInsert() {
  if (!E.clipboard || !E.edl) return;
  const f = Math.round(P.frame);
  const total = Math.max(...E.clipboard.map((c) => c._off + c.dur));
  edit((edl) => {
    for (const c of [...edl.clips]) {
      const t = trackById(c.track);
      if (!t.locked && f > c.start && f < c.start + c.dur) splitClip(c, f);
    }
    for (const c of edl.clips) if (!trackById(c.track).locked && c.start >= f) c.start += total;
    E.sel = new Set();
    for (const c of E.clipboard) {
      const n = clone(c);
      delete n._off;
      n.id = uid();
      n.start = f + c._off;
      if (!trackById(n.track)) n.track = n.type === 'audio' ? firstAudio().id : mainTrack().id;
      edl.clips.push(n);
      E.sel.add(n.id);
    }
  }, 'لصق مع إزاحة');
}
const ATTR_KEYS = ['props', 'kf', 'tin', 'tout', 'fx', 'style', 'volume', 'fadeIn', 'fadeOut', 'fit'];
function pasteAttributes() {
  const src = E.clipboard && E.clipboard[0];
  const list = selected();
  if (!src) return toast('انسخ مقطع أول (Ctrl+C)', true);
  if (!list.length) return toast('حدد المقاطع الي تريد تلصق عليها الخصائص', true);
  edit(() => {
    for (const c of list) {
      for (const k of ATTR_KEYS) {
        if (src[k] == null) continue;
        if (k === 'style' && c.type !== 'text') continue;
        if ((k === 'volume' || k === 'fadeIn' || k === 'fadeOut') && c.type !== 'audio' && c.type !== 'video') continue;
        c[k] = clone(src[k]);
      }
    }
  }, 'لصق الخصائص');
  toast(`انلصقت الخصائص على ${list.length} مقطع`);
}

// ---------- تعطيل، تجميع، ربط ----------
function toggleEnable() {
  const list = selected();
  if (!list.length) return;
  const on = list.some((c) => c.disabled);
  edit(() => list.forEach((c) => (on ? delete c.disabled : (c.disabled = true))), on ? 'تفعيل المقطع' : 'تعطيل المقطع');
}
function groupSelected() {
  const list = selected();
  if (list.length < 2) return toast('حدد مقطعين أو أكثر', true);
  const g = uid();
  edit(() => list.forEach((c) => (c.group = g)), 'تجميع');
  toast(`انجمعت ${list.length} مقاطع: تتحرك سوا`);
}
function ungroupSelected() {
  const list = selected().filter((c) => c.group);
  if (!list.length) return;
  edit(() => list.forEach((c) => delete c.group), 'فك التجميع');
}
// Ctrl+L: فيديو بيه صوت ← نفصل الصوت لمسار صوت ونربطهم. مربوطين ← نفك الربط
function toggleLink() {
  const list = selected();
  if (!list.length) return;
  if (list.some((c) => c.group)) return ungroupSelected();
  const v = list.find((c) => c.type === 'video' && !c.mute);
  if (v) {
    edit((edl) => {
      const g = uid();
      v.group = g;
      v.mute = true;
      const at = freeTrack('audio', v.start, v.dur);
      edl.clips.push({ id: uid(), track: at, type: 'audio', src: v.src, label: v.label, start: v.start, dur: v.dur, in: v.in || 0, speed: v.speed || 1, srcDur: v.srcDur, volume: v.volume || 0, group: g });
    }, 'فصل الصوت');
    return toast('انفصل صوت الفيديو لمسار صوت، وهم مربوطين');
  }
  if (list.length > 1) return groupSelected();
}
// توسيع التحديد للمقاطع المربوطة (Alt+كلك يختار وحدة بس)
function expandGroups() {
  const groups = new Set(selected().map((c) => c.group).filter(Boolean));
  if (!groups.size) return;
  for (const c of E.edl.clips) if (c.group && groups.has(c.group)) E.sel.add(c.id);
}

// ---------- السرعة والمدة ----------
function openSpeedDialog() {
  const list = selected().filter((c) => c.type !== 'text' && c.type !== 'solid' && c.type !== 'image');
  const c = list[0];
  if (!c) return toast('حدد لقطة أو فيديو أو صوت', true);
  $('#sp-speed').value = Math.round((c.speed || 1) * 100);
  $('#sp-dur').value = secs(c.dur, P.fps);
  $('#sp-reverse').checked = !!c.reverse;
  $('#sp-reverse').disabled = !list.every((k) => k.type === 'shot');
  $('#sp-ripple').checked = true;
  $('#sp-info').textContent = list.length > 1 ? `${list.length} مقاطع` : clipLabel(c);
  $('#dlg-speed').showModal();
  $('#sp-speed').select();
}
function applySpeedDialog() {
  const list = selected().filter((c) => c.type !== 'text' && c.type !== 'solid' && c.type !== 'image');
  const speed = clamp((parseFloat($('#sp-speed').value) || 100) / 100, 0.1, 8);
  const ripple = $('#sp-ripple').checked;
  const durS = parseFloat($('#sp-dur').value);
  edit(() => {
    for (const c of list.sort((a, b) => b.start - a.start)) {
      const srcLen = c.dur * (c.speed || 1);
      const old = c.dur;
      const byDur = list.length === 1 && Math.abs(durS - old / P.fps) > 0.005 && durS > 0;
      if (byDur) {
        c.dur = Math.max(2, Math.round(durS * P.fps));
        c.speed = clamp(srcLen / c.dur, 0.1, 8);
      } else {
        c.speed = speed;
        c.dur = Math.max(2, Math.round(srcLen / speed));
      }
      if (c.type === 'shot') c.reverse = $('#sp-reverse').checked || undefined;
      if (ripple && c.dur !== old) rippleAfter(c, c.start + old, c.dur - old);
    }
  }, 'السرعة والمدة');
  $('#dlg-speed').close();
}

// ---------- J / K / L ----------
const SH = { rate: 0, k: false };
function shuttle(dir) {
  if (SH.k) return seek(P.frame + dir);
  if (dir > 0) SH.rate = SH.rate <= 0 ? 1 : Math.min(4, SH.rate * 2);
  else SH.rate = SH.rate >= 0 ? -1 : Math.max(-4, SH.rate * 2);
  cmd('rate', { rate: SH.rate });
  cmd('play');
  toast(`${SH.rate > 0 ? '▶' : '◀'} ${Math.abs(SH.rate)}×`);
}
function shuttleStop() {
  SH.rate = 0;
  cmd('pause');
  cmd('rate', { rate: +$('#tp-rate').value || 1 });
}
window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyK') SH.k = false;
});

// ---------- الأدوات على التايملاين ----------
function neighbor(c, side) {
  const list = clipsOn(c.track);
  if (side === 'r') return list.find((k) => k.id !== c.id && Math.abs(k.start - (c.start + c.dur)) < 1);
  return list.find((k) => k.id !== c.id && Math.abs(k.start + k.dur - c.start) < 1);
}
// Rolling: تحريك نقطة القطع بين لقطتين بدون تغيير مدة الحلقة
function startRoll(c, side, e) {
  const A = side === 'r' ? c : neighbor(c, 'l');
  const B = side === 'r' ? neighbor(c, 'r') : c;
  if (!A || !B) return startTrim(c, side, e);
  const before = JSON.stringify(E.edl);
  const a0 = A.dur;
  const b0 = { start: B.start, dur: B.dur, in: B.in || 0 };
  const spA = A.speed || 1;
  const spB = B.speed || 1;
  const sx = e.clientX;
  track(
    (ev) => {
      let d = Math.round((ev.clientX - sx) / E.ppf);
      const maxA = Math.floor((srcLimit(A) - (A.in || 0)) / spA) - a0;
      d = clamp(d, Math.max(2 - a0, -Math.floor(b0.in / spB)), Math.min(b0.dur - 2, maxA));
      A.dur = a0 + d;
      B.start = b0.start + d;
      B.in = b0.in + d * spB;
      B.dur = b0.dur - d;
      tip(`نقطة القطع ${fmtTC(B.start, P.fps)} (${d > 0 ? '+' : ''}${d})`, ev.clientX, ev.clientY);
      renderLight();
      syncPlayer();
    },
    () => {
      if (A.dur === a0) return;
      pushUndo(before, 'Rolling');
      commit();
    },
  );
}
// Rate Stretch: سحب الحافة يغيّر السرعة حتى نفس المحتوى يملي المدة الجديدة
function startRateStretch(c, side, e) {
  if (c.type === 'text' || c.type === 'solid' || c.type === 'image') return startTrim(c, side, e);
  const before = JSON.stringify(E.edl);
  const o = { start: c.start, dur: c.dur, speed: c.speed || 1 };
  const srcLen = o.dur * o.speed;
  const sx = e.clientX;
  track(
    (ev) => {
      const d = Math.round((ev.clientX - sx) / E.ppf);
      let dur = side === 'r' ? o.dur + d : o.dur - d;
      dur = clamp(dur, Math.ceil(srcLen / 8), Math.floor(srcLen / 0.1));
      c.dur = Math.max(2, dur);
      if (side === 'l') c.start = o.start + o.dur - c.dur;
      c.speed = Math.round((srcLen / c.dur) * 1000) / 1000;
      tip(`السرعة ${Math.round(c.speed * 100)}% · المدة ${secs(c.dur, P.fps)}ث`, ev.clientX, ev.clientY);
      renderLight();
      syncPlayer();
    },
    () => {
      if (c.dur === o.dur) return;
      pushUndo(before, 'Rate Stretch');
      commit();
    },
  );
}
// Slide: تحريك المقطع بين جيرانه، والجيران ينقصون أو يزيدون
function startSlide(c, e) {
  const P0 = neighbor(c, 'l');
  const N0 = neighbor(c, 'r');
  if (!P0 && !N0) return startMove(c, e);
  const before = JSON.stringify(E.edl);
  const o = c.start;
  const p0 = P0 ? P0.dur : 0;
  const n0 = N0 ? { start: N0.start, dur: N0.dur, in: N0.in || 0 } : null;
  const sx = e.clientX;
  track(
    (ev) => {
      let d = Math.round((ev.clientX - sx) / E.ppf);
      let lo = -o;
      let hi = Infinity;
      if (P0) lo = Math.max(lo, 2 - p0), (hi = Math.min(hi, Math.floor((srcLimit(P0) - (P0.in || 0)) / (P0.speed || 1)) - p0));
      if (n0) hi = Math.min(hi, n0.dur - 2), (lo = Math.max(lo, -Math.floor(n0.in / (N0.speed || 1))));
      d = clamp(d, lo, hi);
      c.start = o + d;
      if (P0) P0.dur = p0 + d;
      if (N0) {
        N0.start = n0.start + d;
        N0.in = n0.in + d * (N0.speed || 1);
        N0.dur = n0.dur - d;
      }
      tip(`Slide ${d > 0 ? '+' : ''}${d} فريم`, ev.clientX, ev.clientY);
      renderLight();
      syncPlayer();
    },
    () => {
      if (c.start === o) return;
      pushUndo(before, 'Slide');
      commit();
    },
  );
}
function startHand(e) {
  const sx = e.clientX;
  const sy = e.clientY;
  const l0 = tlScroll.scrollLeft;
  const t0 = tlScroll.scrollTop;
  document.body.style.cursor = 'grabbing';
  track(
    (ev) => {
      tlScroll.scrollLeft = l0 - (ev.clientX - sx);
      tlScroll.scrollTop = t0 - (ev.clientY - sy);
    },
    () => (document.body.style.cursor = ''),
  );
}
// القلم: نقطة كيفريم على خط الشفافية (فيديو) أو الصوت
const VOL_TOP = 6;
const VOL_BOT = -40;
function rubberValue(c, el, clientY) {
  const r = el.getBoundingClientRect();
  const t = clamp((clientY - r.top - 17) / Math.max(10, r.height - 21), 0, 1);
  if (c.type === 'audio') return Math.round((VOL_TOP + (VOL_BOT - VOL_TOP) * t) * 2) / 2;
  return Math.round((1 - t) * 100) / 100;
}
function startPen(c, el, e) {
  const key = c.type === 'audio' ? 'volume' : 'opacity';
  const before = JSON.stringify(E.edl);
  c.kf = c.kf || {};
  const arr = (c.kf[key] = c.kf[key] || []);
  if (!arr.length && key === 'volume') arr.push({ f: 0, v: c.volume || 0, e: 'linear' });
  let f = Math.round(frameAt(e.clientX) - c.start);
  let k = arr.find((x) => Math.abs(x.f - f) * E.ppf < 6);
  if (!k) {
    k = { f, v: rubberValue(c, el, e.clientY), e: 'linear' };
    arr.push(k);
  }
  arr.sort((a, b) => a.f - b.f);
  renderTimeline();
  syncPlayer();
  track(
    (ev) => {
      k.f = clamp(Math.round(frameAt(ev.clientX) - c.start), 0, c.dur);
      k.v = rubberValue(c, el, ev.clientY);
      arr.sort((a, b) => a.f - b.f);
      tip(key === 'volume' ? `${k.v > 0 ? '+' : ''}${k.v} dB` : `${Math.round(k.v * 100)}%`, ev.clientX, ev.clientY);
      renderTimeline();
      syncPlayer();
    },
    () => {
      pushUndo(before, key === 'volume' ? 'كيفريم الصوت' : 'كيفريم الشفافية');
      commit();
    },
  );
}
// خط الصوت/الشفافية فوق المقطع (يبين لما بيه كيفريمات أو القلم شغال)
function rubberHtml(c, w, h) {
  const key = c.type === 'audio' ? 'volume' : 'opacity';
  const keys = (c.kf && c.kf[key]) || [];
  if (!keys.length && E.tool !== 'pen') return '';
  const H = h - 21;
  const yOf = (v) => 17 + (key === 'volume' ? (VOL_TOP - clamp(v, VOL_BOT, VOL_TOP)) / (VOL_TOP - VOL_BOT) : 1 - clamp(v, 0, 1)) * H;
  const base = key === 'volume' ? c.volume || 0 : (c.props && c.props.opacity) ?? 1;
  const pts = keys.length ? keys.map((k) => [k.f * E.ppf, yOf(k.v)]) : [[0, yOf(base)]];
  if (keys.length) {
    pts.unshift([0, yOf(keys[0].v)]);
    pts.push([w, yOf(keys[keys.length - 1].v)]);
  } else pts.push([w, yOf(base)]);
  const dots = keys.map((k) => `<circle cx="${k.f * E.ppf}" cy="${yOf(k.v)}" r="3.2"/>`).join('');
  return `<svg class="rubber" width="${w}" height="${h}"><polyline points="${pts.map((p) => p.join(',')).join(' ')}"/>${dots}</svg>`;
}

// ---------- لون التسمية ----------
const LABEL_COLORS = [
  ['', 'افتراضي'], ['#7c5cd6', 'بنفسجي'], ['#3a6aa8', 'أزرق'], ['#2b9a8e', 'تركوازي'], ['#3f8f3a', 'أخضر'],
  ['#b8902b', 'ذهبي'], ['#c06a2b', 'برتقالي'], ['#b23c4a', 'أحمر'], ['#b04a8f', 'وردي'], ['#5a5a64', 'رمادي'],
];
function setLabelColor(color) {
  const list = selected();
  edit(() => list.forEach((c) => (color ? (c.lc = color) : delete c.lc)), 'لون التسمية');
}

// ---------- العلامات ----------
function markerAt(f) {
  return ((E.edl && E.edl.markers) || []).find((m) => Math.abs(m.f - f) * E.ppf < 7);
}
async function editMarker(m) {
  const name = await askText('اسم العلامة', m.label || '', 'مثلاً: بداية الفصل الثاني');
  if (name == null) return;
  edit(() => (m.label = name.trim()), 'تسمية علامة');
}
$('#sp-ok').onclick = applySpeedDialog;
$('#sp-cancel').onclick = () => $('#dlg-speed').close();
$('#dlg-speed').addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), applySpeedDialog()));
$('#sp-speed').addEventListener('input', () => {
  const c = selected().find((k) => k.type !== 'text' && k.type !== 'solid' && k.type !== 'image');
  const sp = (parseFloat($('#sp-speed').value) || 100) / 100;
  if (c) $('#sp-dur').value = secs(Math.round((c.dur * (c.speed || 1)) / sp), P.fps);
});
