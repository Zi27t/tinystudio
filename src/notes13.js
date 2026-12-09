// TinyStudio 1.3: الملاحظات
// - «شوف شاشتي»: صورة الفريم الي على الشاشة تروح ويه الملاحظة (Claude يشوف نفس الي تشوفه)
// - «ارسم على الشاشة»: قلم وسهم ودائرة بالأحمر فوق المعاينة، والرسم يتصوّر ويه الفريم
// - دبابيس الملاحظات على مسطرة التايملاين: برتقالي ينتظر، أصفر Claude يشتغل عليه، أخضر خلص
// - «3 نسخ»: Claude يسوي 3 أشكال للقطة، وتبدّل بيناتها بالمعاينة وتعتمد وحدة
const NT = { attach: null, pins: [], vars: false, draw: null, varData: null, varBusy: false };

// ---------- مكان الصورة على الشاشة ----------
function videoClientRect() {
  const st = $('#vp-stage').getBoundingClientRect();
  const r = compRect();
  const vp = $('#viewport').getBoundingClientRect();
  const x0 = Math.max(st.left + r.x, vp.left);
  const y0 = Math.max(st.top + r.y, vp.top);
  const x1 = Math.min(st.left + r.x + r.w, vp.right);
  const y1 = Math.min(st.top + r.y + r.h, vp.bottom);
  return { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) };
}
function shotAt(frame) {
  if (!E.edl) return null;
  const m = mainTrack();
  const c = E.edl.clips.find((k) => k.type === 'shot' && (!m || k.track === m.id) && frame >= k.start && frame < k.start + k.dur) || E.edl.clips.find((k) => k.type === 'shot' && frame >= k.start && frame < k.start + k.dur);
  return c || null;
}

// ---------- «شوف شاشتي» ----------
async function captureFrame(withDrawing) {
  if (!S.ep || !P.ready) return toast('المعاينة لسه ما جاهزة', true), null;
  if (P.playing) cmd('pause');
  const rect = videoClientRect();
  if (rect.width < 40 || rect.height < 30) return toast('كبّر الشاشة شوية حتى أصوّر الفريم', true), null;
  // نخفي الإرشادات والإطارات فوق الصورة لحظة التصوير (الرسم يبقى)
  const hide = ['#guides', '#safe', '#xform', '#elbox', '#elpick', '#elmulti', '#sg-v', '#sg-h', '#draw-bar', '#var-bar'].map((s) => $(s)).filter(Boolean);
  const vis = hide.map((el) => el.style.visibility);
  hide.forEach((el) => (el.style.visibility = 'hidden'));
  if (!withDrawing && $('#draw-canvas')) $('#draw-canvas').style.visibility = 'hidden';
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  let res = null;
  try {
    res = await ts.captureFrame(rect);
  } catch {}
  hide.forEach((el, i) => (el.style.visibility = vis[i]));
  if ($('#draw-canvas')) $('#draw-canvas').style.visibility = '';
  if (!res) return toast('ما گدرت أصوّر الفريم', true), null;
  const c = shotAt(P.frame);
  NT.attach = { path: res.path, frame: P.frame, shot: c ? c.ref : '', drawn: !!withDrawing };
  paintAttach();
  T('frame_attach');
  return NT.attach;
}
function paintAttach() {
  const box = $('#cc-attach');
  const a = NT.attach;
  show(box, !!a);
  $('#cc-shot').classList.toggle('on', !!a);
  if (!a) return;
  $('#cc-attach-img').src = fileUrl(a.path);
  $('#cc-attach-t').textContent = `${a.drawn ? 'الفريم ويه رسمك' : 'الفريم الحالي'} · ${fmtTC(a.frame, P.fps)}${a.shot ? ` · لقطة ${a.shot}` : ''}`;
}
$('#cc-shot').onclick = async () => {
  if (NT.attach) return ((NT.attach = null), paintAttach());
  if (await captureFrame(false)) toast('الفريم انرفق: Claude يشوفه ويه ملاحظتك (حوالي 1500 توكن)');
};
$('#cc-attach-x').onclick = () => ((NT.attach = null), paintAttach());
$('#cc-attach-img').onclick = () => NT.attach && ts.openFile(NT.attach.path);

// ---------- «ارسم على الشاشة» ----------
const DRAW_COLORS = ['#ff3b30', '#ffd60a', '#30d158', '#0a84ff', '#ffffff'];
function drawStart() {
  if (!S.ep || !P.ready) return toast('المعاينة لسه ما جاهزة', true);
  if (NT.draw) return drawStop();
  if (P.playing) cmd('pause');
  const cv = $('#draw-canvas');
  NT.draw = { tool: 'pen', color: DRAW_COLORS[0], strokes: [], cur: null };
  drawFit();
  show(cv, true);
  show($('#draw-bar'), true);
  $('#cc-draw').classList.add('on');
  paintDrawBar();
  drawPaint();
  T('draw');
}
function drawStop() {
  NT.draw = null;
  show($('#draw-canvas'), false);
  show($('#draw-bar'), false);
  $('#cc-draw').classList.remove('on');
}
function drawFit() {
  const cv = $('#draw-canvas');
  const r = compRect();
  Object.assign(cv.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.max(1, Math.round(r.w * dpr));
  cv.height = Math.max(1, Math.round(r.h * dpr));
}
function paintDrawBar() {
  const d = NT.draw;
  if (!d) return;
  $$('#draw-bar [data-dt]').forEach((b) => b.classList.toggle('on', b.dataset.dt === d.tool));
  $$('#draw-bar [data-dc]').forEach((b) => b.classList.toggle('on', b.dataset.dc === d.color));
  $('#draw-undo').disabled = !d.strokes.length;
}
function drawPaint() {
  const d = NT.draw;
  const cv = $('#draw-canvas');
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (!d) return;
  const W = cv.width;
  const H = cv.height;
  const lw = Math.max(3, W / 260);
  for (const s of [...d.strokes, ...(d.cur ? [d.cur] : [])]) {
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = lw * 1.2;
    const pts = s.pts.map(([x, y]) => [x * W, y * H]);
    if (!pts.length) continue;
    ctx.beginPath();
    if (s.tool === 'pen') {
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
      ctx.stroke();
    } else if (s.tool === 'circle' && pts.length > 1) {
      const [a, b] = [pts[0], pts[pts.length - 1]];
      ctx.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2 + 1, Math.abs(b[1] - a[1]) / 2 + 1, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (s.tool === 'arrow' && pts.length > 1) {
      const [a, b] = [pts[0], pts[pts.length - 1]];
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const head = lw * 4.5;
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(b[0], b[1]);
      ctx.lineTo(b[0] - head * Math.cos(ang - 0.45), b[1] - head * Math.sin(ang - 0.45));
      ctx.lineTo(b[0] - head * Math.cos(ang + 0.45), b[1] - head * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
    }
  }
}
$('#draw-canvas').addEventListener('pointerdown', (e) => {
  const d = NT.draw;
  if (!d || e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  const cv = e.currentTarget;
  cv.setPointerCapture(e.pointerId);
  const r = cv.getBoundingClientRect();
  const at = (ev) => [clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1)];
  d.cur = { tool: d.tool, color: d.color, pts: [at(e)] };
  const move = (ev) => {
    if (!d.cur) return;
    if (d.tool === 'pen') d.cur.pts.push(at(ev));
    else d.cur.pts[1] = at(ev);
    drawPaint();
  };
  const up = () => {
    cv.removeEventListener('pointermove', move);
    cv.removeEventListener('pointerup', up);
    if (d.cur && (d.cur.pts.length > 1 || d.tool === 'pen')) d.strokes.push(d.cur);
    d.cur = null;
    drawPaint();
    paintDrawBar();
  };
  cv.addEventListener('pointermove', move);
  cv.addEventListener('pointerup', up);
});
$('#draw-bar').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || !NT.draw) return;
  if (b.dataset.dt) NT.draw.tool = b.dataset.dt;
  if (b.dataset.dc) NT.draw.color = b.dataset.dc;
  if (b.id === 'draw-undo') NT.draw.strokes.pop();
  if (b.id === 'draw-clear') NT.draw.strokes = [];
  if (b.id === 'draw-cancel') return drawStop();
  if (b.id === 'draw-ok') {
    if (!NT.draw.strokes.length) return toast('ارسم أول على الشاشة (دائرة أو سهم على الي تقصده)', true);
    const ok = await captureFrame(true);
    drawStop();
    if (ok) {
      selectSideTab('claude');
      $('#note').focus();
      toast('الرسم انرفق ويه الفريم. اكتب ملاحظتك وأرسلها.');
    }
    return;
  }
  paintDrawBar();
  drawPaint();
});
$('#cc-draw').onclick = drawStart;
new ResizeObserver(() => NT.draw && (drawFit(), drawPaint())).observe($('#vp-stage'));
document.addEventListener(
  'keydown',
  (e) => {
    if (!NT.draw) return;
    if (e.key === 'Escape') e.preventDefault(), e.stopPropagation(), drawStop();
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') e.preventDefault(), e.stopPropagation(), NT.draw.strokes.pop(), drawPaint(), paintDrawBar();
  },
  true,
);

// ---------- الإرسال: الصورة والدبوس و«3 نسخ» (app.js → sendNote) ----------
async function noteExtras(note, target) {
  const x = { image: null, pin: null, suffix: '', kindAdd: '' };
  let shot = '';
  let frame = null;
  let to = null;
  if (target && target.kind === 'clip') {
    const c = clipById(target.id);
    if (c) (frame = c.start), (to = c.start + c.dur), (shot = c.type === 'shot' ? c.ref : '');
  } else if (target && target.kind === 'range') {
    frame = target.from;
    to = target.to;
    const c = shotAt(target.from);
    shot = c ? c.ref : '';
  }
  const a = NT.attach;
  if (a) {
    x.image = a.path;
    if (frame == null) (frame = a.frame), (shot = a.shot);
    x.suffix += `\n\n(مرفقة صورة الفريم ${a.frame} من التايملاين (${fmtTC(a.frame, P.fps)})${a.shot ? `، من اللقطة ${a.shot}` : ''}، مثل ما يشوفه المستخدم بالمعاينة بالضبط${a.drawn ? '. الرسم الملوّن عليها (خطوط ودوائر وأسهم) من المستخدم، يأشّر على الي يقصده بالملاحظة، ومو جزء من الحلقة' : ''}.)`;
  }
  // @03 بالملاحظة: الدبوس يروح لهذي اللقطة
  if (frame == null && E.edl) {
    const m = note.match(/(^|\s)@([^\s@]+)/);
    const c = m && E.edl.clips.find((k) => k.type === 'shot' && k.ref === m[2]);
    if (c) (frame = c.start), (to = c.start + c.dur), (shot = c.ref);
  }
  if (NT.vars) {
    if (!shot) {
      const c = shotAt(P.frame);
      if (c) (shot = c.ref), frame == null && ((frame = c.start), (to = c.start + c.dur));
    }
    if (!shot) {
      toast('«3 نسخ» تحتاج لقطة: حدد لقطة بالتايملاين أو حط المؤشر عليها', true);
      return false;
    }
    const paths = await ts.variantsPaths().catch(() => null);
    if (!paths) return false;
    x.suffix += `\n\n[TinyStudio: 3 versions]\nMake 3 clearly different versions of shot ${shot} that each apply the note above, so the user can compare them and pick one:\n- Do not change the shot's current file.\n- Each version is a complete copy of that shot's source file, saved next to it in the same folder as <name>.v1.tsx, <name>.v2.tsx and <name>.v3.tsx (same extension as the original), with the same exports and the same relative imports, so it can replace the file as is. Do not register or import the versions anywhere.\n- Make them differ in a meaningful way (composition, motion, timing or color), each one faithful to the note and to the channel style.\n- When all 3 are written, write this JSON file: ${paths.file}\n  {"shot": "${shot}", "file": "<path of the shot's current file>", "versions": ["<path of v1>", "<path of v2>", "<path of v3>"], "labels": ["<short Arabic description of v1>", "<v2>", "<v3>"]}\n- TinyStudio shows the versions to the user and swaps the shot file itself, so do not render each version unless you must check that it compiles.\n- Reply in one or two short Arabic lines.`;
    x.kindAdd = ' · 3 نسخ';
  }
  if (frame != null) x.pin = { frame, to, shot, text: note };
  return x;
}
function noteSent() {
  NT.attach = null;
  paintAttach();
  if (NT.vars) setVars(false);
}
function setVars(on) {
  NT.vars = !!on;
  $('#cc-vars').classList.toggle('on', NT.vars);
  if (NT.vars) toast('«3 نسخ» شغّال: Claude يسوي 3 أشكال للقطة، وتختار وحدة. كلفتها تقريباً مثل 3 تعديلات.');
}
$('#cc-vars').onclick = () => setVars(!NT.vars);

// ---------- دبابيس الملاحظات ----------
const PIN_COL = { queued: '#ff9f0a', working: '#ffd60a', done: '#30d158', failed: '#ff453a' };
const PIN_AR = { queued: 'تنتظر دورها', working: 'Claude يشتغل عليها', done: 'خلصت', failed: 'ما كملت' };
function pinsFor(c) {
  return NT.pins.filter((p) => p.frame >= c.start && p.frame < c.start + c.dur);
}
async function loadPins() {
  NT.pins = (await ts.notePins().catch(() => [])) || [];
  drawRuler();
}
ts.on('notes:pins', (list) => {
  NT.pins = Array.isArray(list) ? list : [];
  if (E.edl) drawRuler();
});
// تنرسم فوق مسطرة التايملاين (timeline.js → drawRuler)
function drawPins(ctx, left, w) {
  for (const p of NT.pins) {
    const x = p.frame * E.ppf - left;
    const col = PIN_COL[p.status] || PIN_COL.queued;
    if (p.to != null && p.to > p.frame) {
      const x2 = p.to * E.ppf - left;
      if (x2 >= 0 && x <= w) {
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.45;
        ctx.fillRect(Math.max(0, x), 0, Math.min(w, x2) - Math.max(0, x), 2);
        ctx.globalAlpha = 1;
      }
    }
    if (x < -8 || x > w + 8) continue;
    ctx.fillStyle = col;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, 7, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, 11.5);
    ctx.lineTo(x, 15);
    ctx.strokeStyle = col;
    ctx.stroke();
  }
}
function pinAt(e) {
  if (!NT.pins.length || !E.edl) return null;
  const r = $('#ruler-canvas').getBoundingClientRect();
  const y = e.clientY - r.top;
  if (y > 17) return null;
  const x = e.clientX - r.left + tlScroll.scrollLeft;
  let best = null;
  let bd = 7;
  for (const p of NT.pins) {
    const d = Math.abs(p.frame * E.ppf - x);
    if (d <= bd) (bd = d), (best = p);
  }
  return best;
}
function openPin(p) {
  seek(p.frame);
  selectSideTab('claude');
  const msg = [...$$('#feed .cc-user')].reverse().find((m) => m.dataset.pin === p.id);
  if (msg) {
    msg.scrollIntoView({ block: 'center', behavior: 'smooth' });
    msg.classList.remove('flash');
    void msg.offsetWidth;
    msg.classList.add('flash');
  } else toast(`ملاحظة (${PIN_AR[p.status] || ''}): ${p.text}`);
}
$('#ruler').addEventListener(
  'pointerdown',
  (e) => {
    if (e.button !== 0) return;
    const p = pinAt(e);
    if (!p) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    openPin(p);
  },
  true,
);
$('#ruler').addEventListener(
  'contextmenu',
  (e) => {
    const p = pinAt(e);
    if (!p) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    const act = async (action) => (NT.pins = (await ts.notePin({ id: p.id, action })) || []) && drawRuler();
    openMenu(e.clientX, e.clientY, [
      { label: 'روح للملاحظة', icon: 'note', fn: () => openPin(p) },
      p.status === 'done' ? { label: 'رجّعها مفتوحة', icon: 'reset', fn: () => act('open') } : { label: 'علّمها خالصة', icon: 'check', fn: () => act('done') },
      { label: 'احذف الدبوس', icon: 'trash', fn: () => act('delete') },
      '-',
      { label: 'احذف كل الدبابيس الخالصة', fn: () => act('clearDone') },
    ]);
  },
  true,
);
$('#ruler').addEventListener('pointermove', (e) => {
  const p = pinAt(e);
  if (!p) return tip('');
  tip(`${PIN_AR[p.status] || ''}${p.shot ? ` · لقطة ${p.shot}` : ''}: ${String(p.text || '').slice(0, 90)}`, e.clientX, e.clientY);
});
$('#ruler').addEventListener('pointerleave', () => tip(''));

// ---------- «3 نسخ»: اختيار النسخة ----------
function paintVarBar() {
  const v = NT.varData;
  const bar = $('#var-bar');
  show(bar, !!v);
  if (!v) return;
  if (v.error) {
    bar.innerHTML = `<span class="vb-t">${icon('alert')}نسخ اللقطة ${esc(v.shot || '')}: ${esc(v.error)}</span><button type="button" class="small-btn" data-vb="cancel">تجاهل</button>`;
    return;
  }
  const btn = (i, label, title) => `<button type="button" class="vb-v ${v.shown === i ? 'on' : ''}" data-vb="show" data-i="${i}" title="${esc(title || '')}" ${NT.varBusy ? 'disabled' : ''}>${esc(label)}</button>`;
  bar.innerHTML = `<span class="vb-t">${icon('layers')}نسخ اللقطة <b class="mono">${esc(v.shot)}</b></span>
    <div class="vb-list">${btn(-1, 'الأصلية', 'رجّع النسخة الي قبل الملاحظة')}${Array.from({ length: v.count }, (_, i) => btn(i, `${i + 1}${v.labels[i] ? ' · ' + v.labels[i] : ''}`, v.labels[i])).join('')}</div>
    <div class="spacer"></div><button type="button" class="small-btn primary" data-vb="apply" ${v.shown < 0 ? 'disabled' : ''}>اعتمد هذي</button><button type="button" class="small-btn ghost" data-vb="cancel">رجّع الأصلية</button>`;
}
async function varShow(i) {
  NT.varBusy = true;
  paintVarBar();
  const r = await ts.variantsShow(i).catch(() => null);
  NT.varBusy = false;
  if (r && !r.error) NT.varData = r;
  paintVarBar();
  // نروح لبداية اللقطة ونشغّلها، بعد ما المعاينة تتبني بالنسخة الجديدة (أو بعد ثانيتين إذا ما تغيّر شي)
  const c = E.edl && E.edl.clips.find((k) => k.type === 'shot' && k.ref === (NT.varData && NT.varData.shot));
  if (!c) return;
  if (P.playing) cmd('pause');
  seek(c.start);
  P.lastFrame = c.start;
  NT.playAfter = { start: c.start, end: c.start + c.dur - 1 };
  clearTimeout(NT.playT);
  NT.playT = setTimeout(varPlay, 2500);
}
function varPlay() {
  const p = NT.playAfter;
  NT.playAfter = null;
  clearTimeout(NT.playT);
  if (!p || !P.ready) return;
  seek(p.start);
  setTimeout(() => {
    if (typeof SV !== 'undefined') SV.stopAt = p.end;
    cmd('play');
  }, 250);
}
window.addEventListener('message', (e) => {
  const d = e.data;
  if (d && d.src === 'ts-preview' && d.type === 'ready' && NT.playAfter) {
    clearTimeout(NT.playT);
    NT.playT = setTimeout(varPlay, 500);
  }
});
$('#var-bar').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-vb]');
  if (!b || NT.varBusy) return;
  if (b.dataset.vb === 'show') return varShow(+b.dataset.i);
  if (b.dataset.vb === 'apply') {
    const n = NT.varData.shown + 1;
    await ts.variantsApply();
    NT.varData = null;
    paintVarBar();
    toast(`اعتمدت النسخة ${n}. Claude يعرف بالاختيار ويه رسالتك الجاية.`);
  }
  if (b.dataset.vb === 'cancel') {
    await ts.variantsCancel();
    NT.varData = null;
    paintVarBar();
    toast('رجعت النسخة الأصلية، وانحذفت النسخ');
  }
});
ts.on('variants:ready', (v) => {
  if (!S.ep) return;
  NT.varData = v;
  paintVarBar();
  if (v && !v.error) {
    toast(`جهزت ${v.count} نسخ للّقطة ${v.shot}. بدّل بيناتهن من الشريط تحت المعاينة واعتمد وحدة.`);
    varShow(0);
  }
});

// ---------- فتح حلقة ----------
const openEpisode13 = openEpisode;
openEpisode = async function (...args) {
  NT.attach = null;
  NT.varData = null;
  NT.pins = [];
  drawStop();
  paintAttach();
  paintVarBar();
  if (typeof SV !== 'undefined') (SV.clipKey = new Map()), SV.working.clear(), (SV.errShots = new Set()), (SV.turn = null);
  const r = await openEpisode13(...args);
  if (S.ep) {
    loadPins();
    NT.varData = await ts.variantsGet().catch(() => null);
    paintVarBar();
  }
  return r;
};
