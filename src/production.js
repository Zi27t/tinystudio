// TinyStudio 0.9: طابور التصدير، حزمة النشر، صانع الشورتس

// ================= طابور التصدير =================
const QU = { jobs: [], running: false, paused: false };
const QSTATE = { pending: 'بالانتظار', running: 'يتصدر', done: 'خلص', failed: 'ما اكتمل', cancelled: 'انلغى' };

function exportOptionsFromDialog() {
  const f = $('#ex-format').value;
  const audio = $('#ex-audio').value;
  return {
    format: f,
    encoder: $('#ex-encoder').value,
    scale: +$('#ex-scale').value || 1,
    everyNth: +$('#ex-nth').value || 1,
    crf: +$('#ex-crf').value || 19,
    preset: $('#ex-preset').value,
    concurrency: +$('#ex-cores').value,
    range: f === 'png' ? null : exRange(),
    frame: P.frame,
    audio: audio !== 'none',
    audioBitrate: audio === 'none' ? '256k' : audio,
    useCache: $('#ex-cache').checked,
    vfit: !!EX.vfit,
  };
}

async function addToQueue() {
  if (!needPro('queue')) return;
  T('queue');
  if ($('#ex-format').value === 'png') return toast('الطابور للفيديو والصوت', true);
  clearTimeout(saveTimer);
  await ts.saveEdl(E.edl);
  const p = EX_PRESETS.find((x) => x.id === EX.preset);
  try {
    const s = await ts.queueAdd({
      edl: typeof exportEdl === 'function' ? JSON.parse(JSON.stringify(await exportEdl(exportOptionsFromDialog()))) : JSON.parse(JSON.stringify(E.edl)),
      options: exportOptionsFromDialog(),
      dir: $('#ex-dir').textContent,
      name: $('#ex-name').value.trim() || 'episode',
      title: S.ep.title,
      label: p ? p.label : `${$('#ex-format').value.toUpperCase()} · ${Math.round(P.height * (+$('#ex-scale').value || 1))}p`,
    });
    paintQueue(s);
    $('#dlg-export').close();
    toast(`انضافت للطابور (${s.jobs.filter((j) => j.state === 'pending' || j.state === 'running').length} بالطابور)`);
  } catch (e) {
    toast(String(e.message || e).replace(/^.*Error: /, ''), true);
  }
}

function paintQueue(s) {
  if (s) Object.assign(QU, s);
  const act = QU.jobs.filter((j) => j.state === 'pending' || j.state === 'running');
  const run = QU.jobs.find((j) => j.state === 'running');
  const pill = $('#queue-pill');
  show(pill, act.length > 0);
  $('#queue-pill-text').textContent = QU.paused ? `الطابور واكف · ${act.length}` : run ? `الطابور ${QU.jobs.indexOf(run) + 1}/${QU.jobs.length} · ${run.percent}%` : `الطابور · ${act.length}`;
  const box = $('#queue-list');
  if (!box) return;
  $('#q-pause').textContent = QU.paused ? 'كمّل' : 'وگّف';
  show($('#q-pause'), act.length > 0);
  show($('#q-clear'), QU.jobs.some((j) => !['pending', 'running'].includes(j.state)));
  box.innerHTML = QU.jobs.length
    ? QU.jobs
        .map(
          (j) => `<div class="q-item ${j.state}">
        <div class="q-main"><b>${esc(j.title || j.name)}</b><span class="muted small">${esc(j.label || '')} · ${esc(j.name)}</span>
          ${j.state === 'running' ? `<div class="q-bar"><i style="width:${j.percent}%"></i></div>` : ''}
          ${j.state === 'failed' && j.error ? `<span class="q-err">${esc(j.error.split('\n').filter(Boolean).pop() || '')}</span>` : ''}</div>
        <span class="q-state">${QSTATE[j.state] || j.state}${j.state === 'running' ? ` ${j.percent}%${j.eta ? ' · باقي ' + fmtDur(j.eta) : ''}` : j.state === 'done' && j.seconds ? ` · ${fmtDur(j.seconds)}` : ''}</span>
        <div class="q-acts">${j.state === 'done' ? `<button class="small-btn" data-q-open="${esc(j.out)}">فتح</button>` : ''}<button class="small-btn ghost" data-q-del="${j.id}">${j.state === 'running' ? 'إلغاء' : 'شيل'}</button></div>
      </div>`,
        )
        .join('')
    : '<div class="muted" style="padding:30px;text-align:center">الطابور فارغ. من نافذة التصدير اضغط «أضف للطابور»، وكرر لكل حلقة أو صيغة تريدها.</div>';
}
ts.on('queue:status', paintQueue);
function openQueue() {
  if (!needPro('queue')) return;
  ts.queueState().then(paintQueue);
  $('#dlg-queue').showModal();
}
$('#queue-pill').onclick = openQueue;
$('#q-close').onclick = () => $('#dlg-queue').close();
$('#q-pause').onclick = async () => paintQueue(await ts.queuePause(!QU.paused));
$('#q-clear').onclick = async () => paintQueue(await ts.queueClear());
$('#queue-list').addEventListener('click', async (e) => {
  const o = e.target.closest('[data-q-open]');
  if (o) return ts.revealFile(o.dataset.qOpen);
  const d = e.target.closest('[data-q-del]');
  if (d) paintQueue(await ts.queueRemove(+d.dataset.qDel));
});
$('#ex-queue').onclick = addToQueue;
ts.queueState().then(paintQueue).catch(() => {});

// ================= حزمة النشر =================
// Claude (موديل خفيف، سؤال واحد) يكتب العناوين والوصف والتاغات والفصول ويختار لحظات الصور المصغّرة؛
// الصور تنرسم من لقطات الحلقة نفسها، والنص فوگها يتعدل مباشرة
const PB = { data: null, thumbs: [], fonts: [], frames: [], busy: false };
const ytTime = (s) => {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};
function publishShots() {
  const m = mainTrack();
  const shots = (S.manifest && S.manifest.shots) || [];
  return E.edl.clips
    .filter((c) => c.track === m.id && !c.disabled)
    .sort((a, b) => a.start - b.start)
    .map((c) => {
      const sh = shots.find((x) => x.id === c.ref) || {};
      return { t: +(c.start / P.fps).toFixed(1), dur: +(c.dur / P.fps).toFixed(1), title: sh.title || c.name || c.ref || '', text: String(sh.scriptExcerpt || c.text || '').slice(0, 220) };
    });
}
// فصول يوتيوب: أول فصل 0:00، كل فصل 10 ثواني على الأقل، 3 فصول أو أكثر
function fixChapters(list, dur) {
  const out = [];
  for (const c of (list || []).map((x) => ({ t: Math.max(0, Math.round(+x.t || 0)), title: String(x.title || '').trim() })).sort((a, b) => a.t - b.t)) {
    if (!c.title || c.t > dur - 5) continue;
    if (!out.length) out.push({ ...c, t: 0 });
    else if (c.t - out[out.length - 1].t >= 10) out.push(c);
  }
  return out;
}
function chaptersText() {
  return PB.data.chapters.map((c) => `${ytTime(c.t)} ${c.title}`).join('\n');
}
function fullDescription() {
  const d = $('#pb-desc').value.trim();
  const ch = PB.data.chapters.length >= 3 ? `\n\n${chaptersText()}` : '';
  const hs = (PB.data.hashtags || []).join(' ');
  const cr = typeof soundCredits === 'function' ? soundCredits() : '';
  return `${d}${ch}${cr ? `\n\n${cr}` : ''}${hs ? `\n\n${hs}` : ''}`;
}

async function loadPublishFonts() {
  if (PB.fontsLoaded) return;
  PB.fontsLoaded = true;
  try {
    for (const f of await ts.publishFonts()) {
      const bin = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
      const face = new FontFace(f.family, bin.buffer);
      await face.load();
      document.fonts.add(face);
      PB.fonts.push(f.family);
    }
  } catch {}
}

// رسم صورة مصغّرة: صورة اللقطة (cover)، تدرج غامق جهة النص، والنص بحدود وظل، والكلمة المميزة بلون
function drawThumb(cv, t) {
  const vertical = P.height > P.width;
  const W = vertical ? 1080 : 1280;
  const H = vertical ? 1920 : 720;
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, W, H);
  if (t.img && t.img.naturalWidth) {
    const s = Math.max(W / t.img.naturalWidth, H / t.img.naturalHeight) * (t.zoom || 1);
    const w = t.img.naturalWidth * s;
    const h = t.img.naturalHeight * s;
    ctx.drawImage(t.img, (W - w) / 2, (H - h) / 2, w, h);
  }
  const pos = t.pos || 'right';
  const g = vertical ? ctx.createLinearGradient(0, H, 0, H * 0.45) : pos === 'center' ? ctx.createLinearGradient(0, H, 0, H * 0.35) : pos === 'right' ? ctx.createLinearGradient(W, 0, W * 0.25, 0) : ctx.createLinearGradient(0, 0, W * 0.75, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.78)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const text = String(t.text || '').trim();
  if (!text) return;
  const family = PB.fonts[0] ? `"${PB.fonts[0]}", "IBM Plex Sans Arabic"` : '"IBM Plex Sans Arabic", "Segoe UI"';
  const words = text.split(/\s+/);
  const lines = words.length > 2 ? [words.slice(0, Math.ceil(words.length / 2)), words.slice(Math.ceil(words.length / 2))] : [words];
  const maxW = (vertical ? 0.9 : pos === 'center' ? 0.86 : 0.58) * W;
  let size = vertical ? 170 : 150;
  ctx.direction = 'rtl';
  const fontOf = (sz) => `700 ${sz}px ${family}`;
  const widthOf = (line) => (ctx.font = fontOf(size), ctx.measureText(line.join(' ')).width);
  while (size > 40 && lines.some((l) => widthOf(l) > maxW)) size -= 4;
  ctx.font = fontOf(size);
  ctx.textBaseline = 'middle';
  const lh = size * 1.18;
  const total = lh * lines.length;
  const x = vertical || pos === 'center' ? W / 2 : pos === 'right' ? W - W * 0.05 : W * 0.05 + maxW;
  const y0 = vertical ? H * 0.74 - total / 2 : H / 2 - total / 2 + lh / 2;
  const accent = String(t.accent || '').trim();
  lines.forEach((line, i) => {
    const y = y0 + i * lh;
    // نرسم كل كلمة لوحدها (حتى نلوّن الكلمة المميزة)، من اليمين لليسار
    const full = line.join(' ');
    const fw = ctx.measureText(full).width;
    let cx = vertical || pos === 'center' ? x + fw / 2 : x;
    const space = ctx.measureText(' ').width;
    for (const wd of line) {
      const ww = ctx.measureText(wd).width;
      ctx.textAlign = 'right';
      ctx.lineJoin = 'round';
      ctx.lineWidth = size * 0.14;
      ctx.strokeStyle = 'rgba(0,0,0,0.9)';
      ctx.shadowColor = 'rgba(0,0,0,0.55)';
      ctx.shadowBlur = size * 0.25;
      ctx.shadowOffsetY = size * 0.06;
      ctx.strokeText(wd, cx, y);
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = accent && wd.replace(/[^\p{L}\p{N}]/gu, '') === accent.replace(/[^\p{L}\p{N}]/gu, '') ? t.color || '#ffd60a' : '#ffffff';
      ctx.fillText(wd, cx, y);
      cx -= ww + space;
    }
  });
}

function paintThumbs() {
  const box = $('#pb-thumbs');
  const colors = [['#ffd60a', 'أصفر'], ['#ff453a', 'أحمر'], ['#40c8ff', 'أزرق'], ['#ffffff', 'أبيض']];
  const poss = [['right', 'يمين'], ['center', 'وسط'], ['left', 'يسار']];
  box.innerHTML = PB.thumbs
    .map(
      (t, i) => `<div class="pb-thumb" data-i="${i}"><canvas></canvas>
      <input class="pb-ttext" value="${esc(t.text)}" placeholder="نص الصورة" />
      <div class="pb-trow"><input class="pb-taccent" value="${esc(t.accent || '')}" placeholder="الكلمة المميزة" />
        <div class="pb-chips">${colors.map(([c, l]) => `<button type="button" class="pb-dot ${t.color === c ? 'on' : ''}" data-color="${c}" title="${l}" style="background:${c}"></button>`).join('')}</div></div>
      <div class="pb-chips">${poss.map(([p, l]) => `<button type="button" class="small-btn ${t.pos === p ? 'on' : ''}" data-pos="${p}">${l}</button>`).join('')}<span class="muted small" style="margin-inline-start:auto">${ytTime(t.t)}</span></div></div>`,
    )
    .join('');
  box.querySelectorAll('.pb-thumb').forEach((el) => drawThumb(el.querySelector('canvas'), PB.thumbs[+el.dataset.i]));
}
$('#pb-thumbs').addEventListener('input', (e) => {
  const el = e.target.closest('.pb-thumb');
  if (!el) return;
  const t = PB.thumbs[+el.dataset.i];
  if (e.target.classList.contains('pb-ttext')) t.text = e.target.value;
  if (e.target.classList.contains('pb-taccent')) t.accent = e.target.value;
  drawThumb(el.querySelector('canvas'), t);
});
$('#pb-thumbs').addEventListener('click', (e) => {
  const el = e.target.closest('.pb-thumb');
  const b = e.target.closest('button');
  if (!el || !b) return;
  const t = PB.thumbs[+el.dataset.i];
  if (b.dataset.color) t.color = b.dataset.color;
  if (b.dataset.pos) t.pos = b.dataset.pos;
  paintThumbs();
});

function paintPublish() {
  const d = PB.data;
  $('#pb-titles').innerHTML = d.titles
    .map((t, i) => `<label class="pb-title"><input type="radio" name="pb-title" value="${i}" ${i === (PB.titleIdx || 0) ? 'checked' : ''}/><span contenteditable="true" data-ti="${i}">${esc(t)}</span><button type="button" class="small-btn ghost" data-copy-title="${i}">نسخ</button></label>`)
    .join('');
  $('#pb-desc').value = d.description || '';
  $('#pb-chapters').innerHTML = d.chapters.length
    ? d.chapters.map((c, i) => `<div class="pb-ch"><span class="mono">${ytTime(c.t)}</span><input data-ch="${i}" value="${esc(c.title)}" /></div>`).join('') + (d.chapters.length < 3 ? '<div class="muted small">يوتيوب يحتاج 3 فصول على الأقل حتى يعرضها.</div>' : '')
    : '<div class="muted small">الحلقة قصيرة على الفصول.</div>';
  $('#pb-tags').innerHTML = (d.tags || []).map((t) => `<span class="pb-tag">${esc(t)}</span>`).join('');
  paintThumbs();
}
$('#pb-titles').addEventListener('input', (e) => {
  const s = e.target.closest('[data-ti]');
  if (s) PB.data.titles[+s.dataset.ti] = s.textContent.trim();
});
$('#pb-titles').addEventListener('change', (e) => e.target.name === 'pb-title' && (PB.titleIdx = +e.target.value));
$('#pb-titles').addEventListener('click', (e) => {
  const b = e.target.closest('[data-copy-title]');
  if (b) navigator.clipboard.writeText(PB.data.titles[+b.dataset.copyTitle]).then(() => toast('تم نسخ العنوان'));
});
$('#pb-chapters').addEventListener('input', (e) => {
  const i = e.target.dataset.ch;
  if (i != null) PB.data.chapters[+i].title = e.target.value;
});
$('#pb-copy-desc').onclick = () => navigator.clipboard.writeText(fullDescription()).then(() => toast('تم نسخ الوصف مع الفصول'));
$('#pb-copy-tags').onclick = () => navigator.clipboard.writeText((PB.data.tags || []).join(', ')).then(() => toast('تم نسخ التاغات'));

function pbView(v) {
  ['start', 'busy', 'result'].forEach((k) => show($('#pb-' + k), k === v));
  show($('#pb-save'), v === 'result');
  show($('#pb-again'), v === 'result');
}
async function generatePublish() {
  if (PB.busy) return;
  PB.busy = true;
  pbView('busy');
  $('#pb-busy-text').textContent = 'Claude يكتب العناوين والوصف والفصول…';
  try {
    clearTimeout(saveTimer);
    await ts.saveEdl(E.edl);
    const duration = edlEnd() / P.fps;
    const [d] = await Promise.all([ts.publishGenerate({ shots: publishShots(), duration, vertical: P.height > P.width }), loadPublishFonts()]);
    d.titles = (d.titles || []).slice(0, 3);
    d.chapters = fixChapters(d.chapters, duration);
    PB.data = d;
    PB.titleIdx = 0;
    const ths = (d.thumbs || []).slice(0, 3);
    while (ths.length < 3) ths.push({ t: (duration * (ths.length + 1)) / 4, text: S.ep.title, accent: '' });
    PB.thumbs = ths.map((t, i) => ({ t: Math.max(0, Math.min(duration - 0.1, +t.t || 0)), text: t.text, accent: t.accent, color: ['#ffd60a', '#ff453a', '#40c8ff'][i], pos: 'right' }));
    $('#pb-usage').textContent = d.usage ? `استهلك ${(d.usage.input + d.usage.output).toLocaleString('en-US')} توكن (موديل خفيف)` : '';
    $('#pb-busy-text').textContent = 'نطلّع صور اللقطات…';
    const vertical = P.height > P.width;
    const scale = vertical ? 1080 / P.width : 1280 / P.width;
    const files = await ts.publishFrames({ edl: E.edl, frames: PB.thumbs.map((t) => Math.round(t.t * P.fps)), scale });
    await Promise.all(
      files.map(
        (f, i) =>
          new Promise((res) => {
            const img = new Image();
            img.onload = img.onerror = res;
            img.src = 'file:///' + f.replace(/\\/g, '/') + '?v=' + Date.now();
            PB.thumbs[i].img = img;
          }),
      ),
    );
    paintPublish();
    pbView('result');
  } catch (e) {
    pbView('start');
    toast(String(e.message || e).replace(/^.*Error: /, '').slice(0, 200), true);
  } finally {
    PB.busy = false;
  }
}
ts.on('publish:progress', (p) => PB.busy && p.total && ($('#pb-busy-text').textContent = `نطلّع صور اللقطات… ${p.done || 0}/${p.total}`));
async function savePublish() {
  const files = [];
  $$('#pb-thumbs canvas').forEach((cv, i) => files.push({ name: `thumbnail-${i + 1}.png`, dataUrl: cv.toDataURL('image/png') }));
  const title = PB.data.titles[PB.titleIdx || 0] || S.ep.title;
  const text = `العنوان:\n${title}\n\nعناوين ثانية:\n${PB.data.titles.filter((_, i) => i !== (PB.titleIdx || 0)).join('\n')}\n\nالوصف:\n${fullDescription()}\n\nالتاغات:\n${(PB.data.tags || []).join(', ')}\n`;
  files.push({ name: 'youtube.txt', text });
  const caps = await ts.exportCaps();
  const dir = await ts.publishSave({ dir: caps.dir, name: S.ep.title, files });
  toast('انحفظت حزمة النشر');
  return dir;
}
function openPublish() {
  if (!S.ep || !E.edl) return toast('افتح حلقة أول', true);
  if (!needPro('publish')) return;
  $('#pb-sub').textContent = `${S.ep.title} · ${fmtTC(edlEnd(), P.fps)}`;
  pbView(PB.data && PB.epId === S.ep.id ? 'result' : 'start');
  PB.epId = S.ep.id;
  $('#dlg-publish').showModal();
}
$('#pb-go').onclick = generatePublish;
$('#pb-again').onclick = generatePublish;
$('#pb-save').onclick = savePublish;
$('#pb-close').onclick = () => $('#dlg-publish').close();
$('#btn-publish').onclick = openPublish;

// ================= صانع الشورتس =================
const SHO = { len: 30, list: [], words: [], clips: [], busy: false, stopAt: null };
// مقاطع صوت التعليق: أول مسار صوت بيه مقاطع
function voiceClips() {
  const t = tracks().find((x) => x.kind === 'audio' && E.edl.clips.some((c) => c.track === x.id && c.type === 'audio' && c.src && !c.disabled));
  if (!t) return [];
  return E.edl.clips
    .filter((c) => c.track === t.id && c.type === 'audio' && c.src && !c.disabled)
    .sort((a, b) => a.start - b.start)
    .map((c) => ({ src: c.src, at: c.start / P.fps, from: (c.in || 0) / P.fps, to: ((c.in || 0) + c.dur * (c.speed || 1)) / P.fps }));
}
function shView(v) {
  ['setup', 'busy', 'list', 'done'].forEach((k) => show($('#sh-' + k), k === v));
}
function paintShorts() {
  const n = SHO.list.filter((s) => s.on).length;
  $('#sh-items').innerHTML = SHO.list
    .map(
      (s, i) => `<div class="sh-item ${s.on ? 'on' : ''}" data-i="${i}">
      <input type="checkbox" class="sh-on" ${s.on ? 'checked' : ''} />
      <div class="sh-main"><input class="sh-title" value="${esc(s.title)}" /><span class="sh-hook">«${esc(s.hook)}»</span><span class="muted small">${esc(s.why)}</span></div>
      <div class="sh-side"><span class="mono">${ytTime(s.start)} – ${ytTime(s.end)}</span><span class="muted small">${Math.round(s.end - s.start)} ثانية</span><button type="button" class="small-btn sh-play" data-icon="play">معاينة</button></div></div>`,
    )
    .join('');
  paintIcons($('#sh-items'));
  $('#sh-make').textContent = n ? `سوّي ${n === 1 ? 'الشورت' : `${n} شورتس`}` : 'اختار مقطع';
  $('#sh-make').disabled = !n;
}
$('#sh-items').addEventListener('input', (e) => {
  const el = e.target.closest('.sh-item');
  if (!el) return;
  const s = SHO.list[+el.dataset.i];
  if (e.target.classList.contains('sh-title')) s.title = e.target.value;
  if (e.target.classList.contains('sh-on')) (s.on = e.target.checked), paintShorts();
});
$('#sh-items').addEventListener('click', (e) => {
  const b = e.target.closest('.sh-play');
  if (!b) return;
  const s = SHO.list[+b.closest('.sh-item').dataset.i];
  seek(Math.round(s.start * P.fps));
  SHO.stopAt = Math.round(s.end * P.fps);
  setTimeout(() => cmd('play'), 120);
});
// إيقاف المعاينة بنهاية المقطع
setInterval(() => {
  if (SHO.stopAt != null && P.playing && P.frame >= SHO.stopAt) (SHO.stopAt = null), cmd('pause');
}, 100);
$('#sh-lens').addEventListener('click', (e) => {
  const b = e.target.closest('[data-len]');
  if (!b) return;
  SHO.len = +b.dataset.len;
  $$('#sh-lens [data-len]').forEach((x) => x.classList.toggle('on', x === b));
});
ts.on('shorts:progress', (p) => SHO.busy && ($('#sh-busy-text').textContent = p.msg));
async function analyzeShorts() {
  if (SHO.busy) return;
  SHO.busy = true;
  shView('busy');
  $('#sh-busy-text').textContent = 'نكتب كلام الحلقة…';
  try {
    clearTimeout(saveTimer);
    await ts.saveEdl(E.edl);
    SHO.clips = voiceClips();
    const r = await ts.shortsAnalyze({ clips: SHO.clips, shots: publishShots(), count: +$('#sh-count').value, length: SHO.len, duration: edlEnd() / P.fps });
    SHO.words = r.words || [];
    SHO.list = r.shorts.map((s) => ({ ...s, on: true }));
    $('#sh-note').textContent = !r.transcribed ? `ما گدرت أكتب كلام الحلقة${r.note ? ` (${r.note})` : ''}، فاخترت من نصوص اللقطات. الأوقات تقريبية والترجمة ما راح تكون كلمة كلمة.` : '';
    show($('#sh-note'), !r.transcribed);
    $('#sh-usage').textContent = r.usage ? `استهلك ${(r.usage.input + r.usage.output).toLocaleString('en-US')} توكن (موديل خفيف). كتابة الكلام صارت على جهازك بدون توكنز.` : '';
    if (!SHO.list.length) throw new Error('Claude ما لگى مقاطع مناسبة. جرّب طول أقصر.');
    paintShorts();
    shView('list');
  } catch (e) {
    shView('setup');
    toast(String(e.message || e).replace(/^.*Error: /, '').slice(0, 220), true);
  } finally {
    SHO.busy = false;
  }
}
async function makeShorts() {
  const segs = SHO.list.filter((s) => s.on);
  if (!segs.length || SHO.busy) return;
  SHO.busy = true;
  shView('busy');
  $('#sh-busy-text').textContent = 'نجهّز الشورتس…';
  try {
    const r = await ts.shortsCreate({ segments: segs, words: SHO.words, clips: SHO.clips, captions: $('#sh-captions').checked, fps: P.fps });
    if (r.studio) {
      shView('setup');
      $('#dlg-shorts').close();
      selectSideTab('claude');
      await sendToClaude(r.note, 'صانع الشورتس', r.note);
      return;
    }
    $('#sh-made').innerHTML = r.made.map((m) => `<div class="sh-made"><span class="sh-mic" data-icon="film"></span><b>${esc(m.title)}</b><button type="button" class="small-btn primary" data-open="${esc(m.id)}">افتح</button></div>`).join('');
    paintIcons($('#sh-made'));
    shView('done');
  } catch (e) {
    shView('list');
    toast(String(e.message || e).replace(/^.*Error: /, '').slice(0, 220), true);
  } finally {
    SHO.busy = false;
  }
}
$('#sh-made').addEventListener('click', (e) => {
  const b = e.target.closest('[data-open]');
  if (!b) return;
  $('#dlg-shorts').close();
  openEpisode(b.dataset.open);
});
function openShorts() {
  if (!S.ep || !E.edl) return toast('افتح حلقة أول', true);
  if (!needPro('shorts')) return;
  if (P.height > P.width) return toast('هاي الحلقة عمودية أصلاً', true);
  $('#sh-sub').textContent = `${S.ep.title} · ${fmtTC(edlEnd(), P.fps)}`;
  shView(SHO.list.length && SHO.epId === S.ep.id ? 'list' : 'setup');
  SHO.epId = S.ep.id;
  $('#dlg-shorts').showModal();
}
$('#sh-go').onclick = analyzeShorts;
$('#sh-again').onclick = () => shView('setup');
$('#sh-make').onclick = makeShorts;
$('#sh-close').onclick = () => $('#dlg-shorts').close();
$('#btn-shorts').onclick = openShorts;
