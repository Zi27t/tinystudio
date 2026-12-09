// TinyStudio 1.3: اللقطات بالتايملاين
// - صورة مصغّرة لكل لقطة (تنرسم بنافذة مخفية، وتتحدث بس للّقطة الي تغيّر كودها أو مونتاجها)
// - حالة كل لقطة: بعدها ما انبنت، Claude يبنيها هسه، خلصت، بيها خطأ
// - بطاقة عند التمرير: صورة أكبر، العنوان، كلام السكربت، المدة والحالة
// - «تغيّر بهذا الدور» بشريط Claude: صور اللقطات الي عدّلها Claude، وكلك يشغّلها
const SV = {
  thumbs: new Map(), // مفتاح ← مسار الصورة
  clipKey: new Map(), // id المقطع ← مفتاحه الحالي
  shotThumb: new Map(), // id اللقطة ← آخر صورة
  sig: new Map(), // id اللقطة ← تاريخ آخر تعديل لملفاتها
  shared: '0', // بصمة الملفات المشتركة
  errShots: new Set(),
  working: new Map(), // id أداة ← اللقطات الي تعدّلها
  turn: null,
  build: 0,
  reqTimer: 0,
  stopAt: -1,
  cardTimer: 0,
};
const SV_SKIP = /^(index|root|episode|registry|films|types|remotion\.config)$/i;
const svNorm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9؀-ۿ]/g, '');

// ---------- ربط الملفات باللقطات ----------
// Shot03.tsx ← 03، s03.tsx ← 03، C03_04.tsx ← C03-04، Shot3.tsx ← 03
function shotIdsNow() {
  return (E.base || []).map((s) => s.id).filter(Boolean);
}
function shotsForFile(name) {
  const base = String(name || '')
    .split(/[\\/]/)
    .pop()
    .replace(/\.v\d+(?=\.(tsx?|jsx?)$)/i, '')
    .replace(/\.(tsx?|jsx?|json)$/i, '');
  const b = svNorm(base);
  if (!b || SV_SKIP.test(base)) return [];
  const out = [];
  for (const id of shotIdsNow()) {
    const n = svNorm(id);
    if (!n) continue;
    if (b === n) out.push(id);
    else if (b.endsWith(n) && /[a-z؀-ۿ]$/.test(b.slice(0, b.length - n.length))) out.push(id);
    else if (/^\d+$/.test(n)) {
      const m = b.match(/^[a-z]+(\d+)$/);
      if (m && +m[1] === +n) out.push(id);
    }
  }
  return out;
}
// بصمة سريعة (FNV-1a)
function svHash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}
function svFiles(files) {
  // الربط يحتاج قائمة اللقطات؛ إذا لسه ما وصلت، نعيد الحساب أول ما توصل (doRequestThumbs)
  SV.filesRaw = files;
  SV.sigBase = shotIdsNow().join('|');
  SV.sig = new Map();
  const shared = [];
  for (const [name, t] of files || []) {
    const ids = shotsForFile(name);
    if (ids.length) for (const id of ids) SV.sig.set(id, Math.max(SV.sig.get(id) || 0, t));
    else if (!SV_SKIP.test(String(name).replace(/\.(tsx?|jsx?)$/i, ''))) shared.push(`${name}:${t}`);
  }
  SV.shared = svHash(shared.sort().join('|'));
}

// ---------- الصور المصغّرة ----------
function svMiniEdl(c) {
  const e = E.edl;
  const tr = e.tracks.find((t) => t.id === c.track) || e.tracks.find((t) => t.kind === 'video');
  const clip = clone(c);
  clip.start = 0;
  delete clip.tin;
  delete clip.tout;
  const el = {};
  if (e.elements) {
    if (e.elements[c.ref]) el[c.ref] = e.elements[c.ref];
    if (e.elements['*']) el['*'] = e.elements['*'];
  }
  return { ...e, tracks: [{ ...tr, hidden: false, solo: false, muted: true }], clips: [clip], transitions: [], markers: [], io: null, elements: el };
}
function svFrameOf(c) {
  return Math.max(0, Math.min(c.dur - 1, Math.floor(c.dur * 0.4)));
}
function svKeyOf(c) {
  const mini = svMiniEdl(c);
  const k = svHash(JSON.stringify([mini.clips[0], mini.elements, mini.tracks[0].id, svFrameOf(c), P.width, P.height, P.fps, SV.sig.get(c.ref) || 0, SV.shared]));
  return `${svNorm(c.ref).slice(0, 24) || 'x'}-${k}`;
}
function svThumbSize() {
  const w = P.width || 1920;
  const h = P.height || 1080;
  return w >= h ? { w: 320, h: Math.round((320 * h) / w) } : { w: Math.round((240 * w) / h), h: 240 };
}
function requestThumbs() {
  clearTimeout(SV.reqTimer);
  SV.reqTimer = setTimeout(doRequestThumbs, 350);
}
function doRequestThumbs() {
  if (!E.edl || !P.url || !P.ready || P.playing || E.drag || S.view !== 'studio') return;
  if (SV.filesRaw && SV.sigBase !== shotIdsNow().join('|')) svFiles(SV.filesRaw);
  const items = [];
  const seen = new Set();
  // الظاهرة بالشاشة أول، وبعدها الباقي
  const left = tlScroll.scrollLeft / E.ppf;
  const right = (tlScroll.scrollLeft + tlScroll.clientWidth) / E.ppf;
  const shots = E.edl.clips.filter((c) => c.type === 'shot' && !c.disabled).sort((a, b) => (b.start + b.dur > left && b.start < right) - (a.start + a.dur > left && a.start < right) || a.start - b.start);
  for (const c of shots) {
    const key = svKeyOf(c);
    SV.clipKey.set(c.id, key);
    if (SV.thumbs.has(key)) {
      svApply(c.id, key);
      continue;
    }
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({ key, edl: svMiniEdl(c), frame: svFrameOf(c) });
  }
  if (!items.length) return;
  const { w, h } = svThumbSize();
  ts.thumbsRequest({ url: P.url.split('?')[0], w, h, ver: SV.build, items }).catch(() => {});
}
ts.on('thumbs:ready', ({ key, path }) => {
  SV.thumbs.set(key, path);
  for (const [id, k] of SV.clipKey) if (k === key) svApply(id, key);
});
// وقت التشغيل نوگّف رسم الصور حتى ما يثقّل على المعاينة
function thumbsPause() {
  clearTimeout(SV.reqTimer);
  ts.thumbsCancel().catch(() => {});
}
function svUrl(p) {
  return fileUrl(p);
}
function svApply(clipId, key) {
  const p = SV.thumbs.get(key);
  if (!p) return;
  const c = clipById(clipId);
  if (c) {
    const first = E.edl.clips.find((x) => x.type === 'shot' && x.ref === c.ref);
    if (first && first.id === c.id) {
      SV.shotThumb.set(c.ref, p);
      $$(`img.cc-ch-img[data-shot="${CSS.escape(c.ref)}"]`).forEach((img) => (img.src = svUrl(p)));
    }
  }
  const el = tracksEl.querySelector(`.clip[data-id="${CSS.escape(clipId)}"]`);
  if (!el) return;
  let img = el.querySelector('img.cl-thumb');
  if (!img) {
    img = document.createElement('img');
    img.className = 'cl-thumb';
    img.alt = '';
    img.draggable = false;
    el.prepend(img);
  }
  const u = svUrl(p);
  if (img.getAttribute('src') !== u) img.src = u;
  el.classList.add('has-thumb');
}

// ---------- حالة اللقطة ----------
function svStatus(ref) {
  for (const ids of SV.working.values()) if (ids.includes(ref)) return 'work';
  if (SV.errShots.has(ref)) return 'err';
  const m = S.ep && S.ep.mode === 'standalone' && S.manifest && Array.isArray(S.manifest.shots) ? S.manifest.shots.find((s) => s.id === ref) : null;
  if (!m) return '';
  if (m.status === 'working') return 'work';
  if (m.status === 'done') return 'done';
  return 'todo';
}
const SV_ST_AR = { work: 'Claude يبنيها هسه', done: 'خلصت', todo: 'بعدها ما انبنت', err: 'بيها خطأ بالكود' };
// تنضاف لكل مقطع لقطة وقت رسم التايملاين (timeline.js)
function shotDecor(c) {
  const key = SV.clipKey.get(c.id);
  const p = key && SV.thumbs.get(key);
  const st = svStatus(c.ref);
  return `${p ? `<img class="cl-thumb" src="${esc(svUrl(p))}" alt="" draggable="false" />` : ''}${st ? `<i class="cl-st ${st}" title="${SV_ST_AR[st]}"></i>` : ''}`;
}
function shotClass(c) {
  const key = SV.clipKey.get(c.id);
  const st = svStatus(c.ref);
  return `${key && SV.thumbs.has(key) ? 'has-thumb' : ''} ${st ? 'st-' + st : ''}`;
}
function svPaintStatus() {
  if (!E.edl) return;
  for (const el of tracksEl.querySelectorAll('.clip.shot')) {
    const c = clipById(el.dataset.id);
    if (!c) continue;
    const st = svStatus(c.ref);
    for (const k of ['work', 'done', 'todo', 'err']) el.classList.toggle('st-' + k, st === k);
    let dot = el.querySelector('.cl-st');
    if (!st) {
      if (dot) dot.remove();
      continue;
    }
    if (!dot) {
      dot = document.createElement('i');
      el.appendChild(dot);
    }
    dot.className = `cl-st ${st}`;
    dot.title = SV_ST_AR[st];
  }
}

// ---------- بطاقة اللقطة عند التمرير ----------
function svCard(clipEl, x, y) {
  const c = clipById(clipEl.dataset.id);
  if (!c || c.type !== 'shot') return;
  const card = $('#shot-card');
  const m = S.manifest && Array.isArray(S.manifest.shots) ? S.manifest.shots.find((s) => s.id === c.ref) : null;
  const b = (E.base || []).find((s) => s.id === c.ref) || {};
  const title = (m && m.title) || b.title || '';
  const excerpt = (m && (m.scriptExcerpt || m.script)) || '';
  const key = SV.clipKey.get(c.id);
  const p = key && SV.thumbs.get(key);
  const st = svStatus(c.ref);
  const notes = typeof pinsFor === 'function' ? pinsFor(c) : [];
  card.innerHTML = `${p ? `<img src="${esc(svUrl(p))}" alt="" />` : `<div class="sc-ph">${icon('film')}<span>الصورة تتجهز…</span></div>`}
    <div class="sc-body"><div class="sc-top"><b class="mono">${esc(c.ref)}</b>${title ? `<span class="sc-title">${esc(title)}</span>` : ''}</div>
    ${excerpt ? `<p class="sc-ex">${esc(String(excerpt).slice(0, 220))}</p>` : ''}
    <div class="sc-meta"><span>${secs(c.dur, P.fps)}ث</span><span class="mono">${fmtTC(c.start, P.fps)}</span>${st ? `<span class="sc-st ${st}"><i></i>${SV_ST_AR[st]}</span>` : ''}${notes.length ? `<span>${notes.length === 1 ? 'ملاحظة وحدة' : `${notes.length} ملاحظات`}</span>` : ''}</div></div>`;
  card.style.visibility = 'hidden';
  show(card, true);
  const r = card.getBoundingClientRect();
  card.style.left = `${clamp(x - r.width / 2, 8, window.innerWidth - r.width - 8)}px`;
  card.style.top = `${clamp(y - r.height - 16, 8, window.innerHeight - r.height - 8)}px`;
  card.style.visibility = '';
}
function svCardHide() {
  clearTimeout(SV.cardTimer);
  show($('#shot-card'), false);
}
tracksEl.addEventListener('pointerover', (e) => {
  const el = e.target.closest('.clip.shot');
  if (!el || E.drag || e.buttons) return;
  clearTimeout(SV.cardTimer);
  const { clientX: x, clientY: y } = e;
  SV.cardTimer = setTimeout(() => !E.drag && svCard(el, x, y), 550);
});
tracksEl.addEventListener('pointerout', (e) => {
  if (e.relatedTarget && e.target.closest('.clip.shot') === e.relatedTarget.closest('.clip.shot')) return;
  svCardHide();
});
tracksEl.addEventListener('pointerdown', svCardHide, true);
tlScroll.addEventListener('scroll', () => (svCardHide(), requestThumbs()), { passive: true });

// ---------- المعاينة تحدّثت: الملفات والأخطاء ----------
ts.on('preview:status', (s) => {
  if (!S.ep) return;
  if (s.files) svFiles(s.files);
  if (s.state === 'error') {
    SV.errShots = new Set((s.errFiles || []).flatMap((f) => shotsForFile(f)));
    svPaintStatus();
  } else if (s.state === 'ok') {
    SV.build++;
    if (SV.errShots.size) (SV.errShots = new Set()), svPaintStatus();
  }
});

// ---------- شغل Claude الحالي على اللقطات، و«تغيّر بهذا الدور» ----------
const SV_EDIT_TOOLS = /^(Write|Edit|MultiEdit|NotebookEdit)$/;
function svTurnStart() {
  if (SV.turn) return;
  SV.turn = { shots: new Set(), edl: E.edl ? JSON.stringify({ c: E.edl.clips, e: E.edl.elements || {} }) : null };
}
function svEdlDiff(before) {
  const out = new Set();
  if (!before || !E.edl) return out;
  let old;
  try {
    old = JSON.parse(before);
  } catch {
    return out;
  }
  const ne = E.edl.elements || {};
  const oe = old.e || {};
  for (const k of new Set([...Object.keys(ne), ...Object.keys(oe)])) if (k !== '*' && JSON.stringify(ne[k]) !== JSON.stringify(oe[k])) out.add(k);
  const byId = new Map((old.c || []).map((c) => [c.id, JSON.stringify(c)]));
  for (const c of E.edl.clips) if (c.type === 'shot' && byId.has(c.id) && byId.get(c.id) !== JSON.stringify(c)) out.add(c.ref);
  return out;
}
function svOnEvent(e) {
  if (!S.ep) return;
  if (e.type === 'user') return svTurnStart();
  if (e.type === 'tool') {
    svTurnStart();
    if (!SV_EDIT_TOOLS.test(e.name || '')) return;
    const ids = shotsForFile(e.detail || '');
    if (!ids.length) return;
    SV.working.set(e.id || String(Math.random()), ids);
    ids.forEach((id) => SV.turn.shots.add(id));
    return svPaintStatus();
  }
  if (e.type === 'toolResult' && SV.working.has(e.id)) {
    const id = e.id;
    setTimeout(() => (SV.working.delete(id), svPaintStatus()), 1200);
    return;
  }
  if (e.type === 'result' || e.type === 'error') {
    SV.working.clear();
    svPaintStatus();
    const t = SV.turn;
    SV.turn = null;
    if (!t || e.type === 'error' || e.isError) return;
    for (const id of svEdlDiff(t.edl)) t.shots.add(id);
    const known = new Set(shotIdsNow());
    const shots = [...t.shots].filter((id) => known.has(id));
    if (!shots.length) return;
    // يترتبن حسب مكانهن بالتايملاين
    const at = (id) => {
      const c = E.edl && E.edl.clips.find((x) => x.type === 'shot' && x.ref === id);
      return c ? c.start : 1e9;
    };
    shots.sort((a, b) => at(a) - at(b));
    const entry = { type: 'changed', shots };
    ts.claudeLog(entry).catch(() => {});
    ccAdd(entry);
    requestThumbs();
  }
}
ts.on('claude:event', svOnEvent);

// سطر «تغيّر بهذا الدور» (chat2.js → ccExtra يستدعيها، حتى بإعادة عرض السجل)
function svChangedHtml(shots) {
  const items = shots
    .slice(0, 24)
    .map((id) => {
      const p = SV.shotThumb.get(id);
      return `<button type="button" class="cc-ch" data-shot="${esc(id)}" title="شغّل اللقطة ${esc(id)}"><span class="cc-ch-pic">${p ? `<img class="cc-ch-img" data-shot="${esc(id)}" src="${esc(svUrl(p))}" alt="" />` : `<img class="cc-ch-img" data-shot="${esc(id)}" alt="" />`}<i class="cc-ch-play">${icon('play')}</i></span><b class="mono">${esc(id)}</b></button>`;
    })
    .join('');
  return `<div class="cc-changed"><div class="cc-ch-h">${icon('sparkle')}<span>${shots.length === 1 ? 'تغيّرت لقطة بهذا الدور' : `تغيّرت ${shots.length} لقطات بهذا الدور`}</span><small>كلك تشغّلها</small></div><div class="cc-ch-row">${items}</div></div>`;
}
function svPlayShot(id) {
  const c = E.edl && E.edl.clips.find((x) => x.type === 'shot' && x.ref === id);
  if (!c) return toast(`اللقطة ${id} مو بالتايملاين`, true);
  if (P.playing) cmd('pause');
  seek(c.start);
  SV.stopAt = c.start + c.dur - 1;
  // نخلي القفز يوصل أول
  setTimeout(() => cmd('play'), 120);
}
$('#feed').addEventListener('click', (e) => {
  const b = e.target.closest('.cc-ch');
  if (b) svPlayShot(b.dataset.shot);
});
// توقف بنهاية اللقطة الي تشغّلت من «تغيّر بهذا الدور»
window.addEventListener('message', (e) => {
  const d = e.data;
  if (!d || d.src !== 'ts-preview') return;
  if (d.type === 'frame' && SV.stopAt >= 0 && P.playing && d.frame >= SV.stopAt) {
    SV.stopAt = -1;
    cmd('pause');
  } else if (d.type === 'pause') {
    SV.stopAt = -1;
    requestThumbs();
  } else if (d.type === 'play') thumbsPause();
  if (d.type === 'ready') setTimeout(requestThumbs, 600);
});
ts.on('manifest', () => setTimeout(svPaintStatus, 0));
