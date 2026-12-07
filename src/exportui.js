// TinyStudio 0.4: نافذة التصدير (قوالب، خيارات واسعة، نسبة مئوية، الوقت الباقي، السرعة)
const EX = { caps: null, running: false, result: null, opts: null };
const EX_PRESETS = [
  { id: 'yt', label: 'يوتيوب 1080p', sub: 'H.264 · كرت الشاشة', o: { format: 'h264', encoder: 'gpu', scale: 1, crf: 19 } },
  { id: '4k', label: '4K', sub: 'H.264 · 3840×2160', feat: 'export4k', o: { format: 'h264', encoder: 'gpu', scale: 2, crf: 18 } },
  { id: 'shorts', label: 'شورتس · ريلز · تيك توك', sub: '1080×1920', o: { format: 'h264', encoder: 'gpu', scale: 1, crf: 20 } },
  { id: 'draft', label: 'مسودة سريعة', sub: '540p · للمراجعة', o: { format: 'h264', encoder: 'gpu', scale: 0.5, crf: 28 } },
  { id: 'hevc', label: 'H.265', sub: 'نفس الجودة بحجم أصغر', o: { format: 'h265', encoder: 'gpu', scale: 1, crf: 21 } },
  { id: 'prores', label: 'ProRes', sub: 'MOV للمونتاج', o: { format: 'prores', scale: 1 } },
  { id: 'mp3', label: 'صوت MP3', sub: 'الفويس والموسيقى', o: { format: 'mp3' } },
  { id: 'png', label: 'صورة PNG', sub: 'الفريم الحالي', o: { format: 'png', scale: 1 } },
];
const fmtDur = (s) => (s == null ? '—' : s < 60 ? `${Math.round(s)} ث` : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
function parseTC(txt) {
  const p = String(txt || '').trim().split(':').map((x) => parseInt(x, 10) || 0);
  const fps = P.fps;
  if (p.length >= 4) return ((p[0] * 60 + p[1]) * 60 + p[2]) * fps + p[3];
  if (p.length === 3) return (p[0] * 60 + p[1]) * fps + p[2];
  if (p.length === 2) return (p[0] * 60 + p[1]) * fps;
  return p[0] * fps;
}
function exRange() {
  const v = $('#ex-range').value;
  if (v === 'sel') {
    const r = ioRange();
    if (r) return [r[0], r[1] - 1];
    if (S.target && S.target.kind === 'range') return [S.target.from, S.target.to];
  }
  if (v === 'clip') {
    const m = mainTrack();
    const c = m && E.edl.clips.find((k) => k.track === m.id && P.frame >= k.start && P.frame < k.start + k.dur);
    if (c) return [c.start, c.start + c.dur - 1];
  }
  if (v === 'custom') {
    const a = parseTC($('#ex-from').value);
    const b = parseTC($('#ex-to').value);
    if (b > a) return [a, b];
  }
  return null;
}
function exUpdateFields() {
  const f = $('#ex-format').value;
  const video = ['h264', 'h265', 'prores', 'vp9', 'gif'].includes(f);
  const chunked = f === 'h264' || f === 'h265';
  const gpuOk = EX.caps && EX.caps.gpu && EX.caps.gpu[f];
  show($('#ex-enc-f'), chunked);
  $('#ex-encoder').querySelector('option[value="gpu"]').disabled = !gpuOk;
  if (!gpuOk && $('#ex-encoder').value === 'gpu') $('#ex-encoder').value = 'cpu';
  show($('#ex-res-f'), video || f === 'png');
  show($('#ex-fps-f'), video);
  show($('#ex-q-f'), chunked || f === 'vp9');
  show($('#ex-preset-f'), chunked && $('#ex-encoder').value === 'cpu');
  show($('#ex-audio-f'), video && f !== 'gif');
  show($('#ex-cache'), chunked);
  $('#ex-cache').parentElement.classList.toggle('hidden', !chunked);
  show($('#ex-custom-f'), $('#ex-range').value === 'custom');
  $('#ex-range').querySelector('option[value="sel"]').disabled = !(ioRange() || (S.target && S.target.kind === 'range'));
  $('#ex-range').querySelector('option[value="sel"]').textContent = ioRange() ? 'بين In و Out' : 'المقطع المحدد بالمسطرة';
  $('#ex-cores-v').textContent = `(${$('#ex-cores').value})`;
  const r = exRange() || [0, edlEnd() - 1];
  const frames = r[1] - r[0] + 1;
  const nth = +$('#ex-nth').value || 1;
  const sc = +$('#ex-scale').value || 1;
  const speed = +(localStorage.getItem('ts-ex-speed') || 28) * (f === 'h264' || f === 'h265' ? 1 : 0.7) / (sc * sc > 1 ? sc * sc * 0.8 : 1);
  const est = f === 'png' ? 5 : f === 'mp3' || f === 'wav' ? 6 : frames / nth / speed + 15;
  $('#ex-summary').innerHTML =
    f === 'png'
      ? `الفريم ${fmtTC(P.frame, P.fps)} · ${Math.round(P.width * sc)}×${Math.round(P.height * sc)}`
      : `<b>${fmtTC(frames, P.fps)}</b> · ${Math.round(frames / nth)} فريم${video ? ` · ${Math.round(P.width * sc)}×${Math.round(P.height * sc)}` : ''} · الوقت المتوقع <b>~${fmtDur(est)}</b>${chunked && $('#ex-cache').checked ? ' (أقل إذا أجزاء جاهزة)' : ''}`;
  $$('#ex-presets .exp').forEach((el) => el.classList.remove('on'));
}
async function openExportDialog(preset) {
  if (!E.edl) return toast('المونتاج لسه ما جاهز', true);
  if (preset && (EX.running || EX.result) && !EX.running) EX.result = null;
  const dlg = $('#dlg-export');
  if (EX.running || EX.result) {
    show($('#ex-setup'), false);
    show($('#ex-progress'), true);
    if (!dlg.open) dlg.showModal();
    return;
  }
  EX.caps = await ts.exportCaps();
  const scales = [[0.5, '50%'], [0.6667, '66%'], [1, '100%'], [1.5, '150%'], [2, '200%']];
  const big = feat('export4k');
  $('#ex-scale').innerHTML = scales
    .map(([v, l]) => `<option value="${v}" ${v === 1 ? 'selected' : ''} ${v > 1 && !big ? 'disabled' : ''}>${Math.round(P.width * v)}×${Math.round(P.height * v)} (${l})${v > 1 && !big ? ' · احترافية' : ''}</option>`)
    .join('');
  const nths = [[1, `${P.fps} fps (الأصلي)`]];
  if (P.fps % 2 === 0) nths.push([2, `${P.fps / 2} fps`]);
  if (P.fps === 60) nths.push([2.5, '24 fps (تقريبي)']);
  $('#ex-nth').innerHTML = nths.filter(([v]) => Number.isInteger(v)).map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  $('#ex-cores').max = String(EX.caps.cores);
  $('#ex-cores').value = String(EX.caps.cores);
  $('#ex-dir').textContent = EX.caps.dir;
  $('#ex-name').value = `${EX.caps.name}_edit`;
  $('#ex-sub').textContent = `${S.ep.title} · ${P.width}×${P.height} · ${P.fps}fps`;
  const studio = S.ep.mode === 'studio';
  show($('#ex-channel'), studio);
  show($('#ex-bake'), studio);
  // الشورتس: الحلقة العمودية تطلع 1080×1920 مباشرة؛ الأفقية تطلع عمودية بخلفية مضببة
  const sh = EX_PRESETS.find((x) => x.id === 'shorts');
  const vertical = P.height > P.width;
  sh.sub = vertical ? '1080×1920' : 'عمودي بخلفية مضببة';
  sh.o = { format: 'h264', encoder: 'gpu', crf: 20, scale: vertical ? +(1080 / P.width).toFixed(4) : 1, vfit: !vertical };
  EX.preset = null;
  EX.vfit = false;
  $('#ex-presets').innerHTML = EX_PRESETS.map((p) => `<button class="exp" data-p="${p.id}" ${p.feat && !feat(p.feat) ? 'data-locked' : ''}><b>${esc(p.label)}</b><span>${esc(p.sub)}</span></button>`).join('');
  $('#ex-presets').querySelectorAll('.exp').forEach((b) =>
    b.addEventListener('click', () => {
      const p = EX_PRESETS.find((x) => x.id === b.dataset.p);
      if (p.feat && !needPro(p.feat)) return;
      EX.preset = p.id;
      EX.vfit = !!p.o.vfit;
      if (p.o.scale && ![...$('#ex-scale').options].some((o) => +o.value === p.o.scale)) $('#ex-scale').insertAdjacentHTML('beforeend', `<option value="${p.o.scale}">${Math.round(P.width * p.o.scale)}×${Math.round(P.height * p.o.scale)}</option>`);
      if (p.o.format) $('#ex-format').value = p.o.format;
      if (p.o.encoder) $('#ex-encoder').value = p.o.encoder;
      if (p.o.scale) $('#ex-scale').value = String(p.o.scale);
      if (p.o.crf) $('#ex-crf').value = String(p.o.crf);
      const base = `${EX.caps.name}_${p.id === 'yt' ? 'edit' : p.id}`;
      $('#ex-name').value = base;
      exUpdateFields();
      b.classList.add('on');
    }),
  );
  if (!EX.caps.gpu.h264) $('#ex-encoder').value = 'cpu';
  exUpdateFields();
  show($('#ex-setup'), true);
  show($('#ex-progress'), false);
  dlg.showModal();
  if (preset) {
    const b = $(`#ex-presets .exp[data-p="${preset}"]`);
    if (b) b.click();
  }
  if (ioRange()) $('#ex-range').value = 'sel', exUpdateFields();
}
['#ex-format', '#ex-encoder', '#ex-scale', '#ex-nth', '#ex-crf', '#ex-range', '#ex-from', '#ex-to', '#ex-cores', '#ex-cache'].forEach((s) => $(s).addEventListener('input', exUpdateFields));
$('#ex-close').onclick = () => $('#dlg-export').close();
$('#ex-hide').onclick = () => $('#dlg-export').close();
$('#ex-pick').onclick = async () => {
  const p = await ts.pickFolder('اختار مجلد الحفظ');
  if (p) $('#ex-dir').textContent = p;
};
$('#ex-channel').onclick = () => ($('#dlg-export').close(), doChannelRender(false));
$('#ex-bake').onclick = () => ($('#dlg-export').close(), bakeEdit());

function setExportView(p) {
  if (p.stage !== 'done') EX.last = p;
  const pct = Math.max(0, Math.min(100, p.percent || 0));
  $('#ex-pct').textContent = `${Math.floor(pct)}%`;
  $('#ex-fill').style.width = `${pct}%`;
  const stageText = { bundle: 'تجهيز المشروع…', chunks: 'فحص الأجزاء الجاهزة…', render: 'رسم الفريمات', audio: 'مزج الصوت', mux: 'دمج الفيديو والصوت', done: 'خلص' }[p.stage] || p.stage;
  $('#ex-stage').textContent = p.stage === 'render' && p.chunks ? `${stageText} · جزء ${p.chunk || 1}/${p.chunks}` : stageText;
  $('#ex-eta').textContent = p.stage === 'done' ? '0' : p.eta != null ? fmtDur(p.eta) : p.stage === 'bundle' ? 'يحسب…' : '—';
  $('#ex-elapsed').textContent = fmtDur(p.elapsed || 0);
  $('#ex-speed').textContent = p.speed ? `${p.speed} فريم/ث · ${p.realtime}× الوقت الحقيقي` : '—';
  $('#ex-frames').textContent = p.total ? `${p.done} / ${p.total}` : p.chunks && p.cached === p.chunks ? 'كلها جاهزة' : '—';
  $('#ex-chunks').textContent = p.chunks ? `${p.chunks} جزء · ${p.cached} جاهز من الكاش` : '—';
  $('#ep-fill').style.width = `${pct}%`;
  $('#ep-text').textContent = `${Math.floor(pct)}%${p.eta != null && p.stage !== 'done' ? ` · باقي ${fmtDur(p.eta)}` : ''}`;
  if (p.speed && p.stage === 'render') localStorage.setItem('ts-ex-speed', String(p.speed));
}
ts.on('export:progress', (p) => EX.running && setExportView(p));

$('#ex-start').onclick = async () => {
  const f = $('#ex-format').value;
  const audio = $('#ex-audio').value;
  const options = {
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
  const dir = $('#ex-dir').textContent;
  const name = $('#ex-name').value.trim() || 'episode';
  clearTimeout(saveTimer);
  await ts.saveEdl(E.edl);
  T('export');
  EX.running = true;
  EX.result = null;
  EX.last = null;
  S.rendering = true;
  updateBar();
  show($('#ex-setup'), false);
  show($('#ex-progress'), true);
  ['#ex-again', '#ex-folder', '#ex-openfile', '#ex-log'].forEach((s) => show($(s), false));
  show($('#ex-cancel'), true);
  show($('#ex-hide'), true);
  $('#ex-file').textContent = `${dir}\\${name}`;
  setExportView({ stage: 'bundle', percent: 0, elapsed: 0 });
  show($('#export-pill'), true);
  const r = await ts.exportEdit({ edl: typeof exportEdl === 'function' ? await exportEdl(options) : E.edl, options, dir, name });
  EX.running = false;
  EX.result = r;
  S.rendering = false;
  updateBar();
  show($('#ex-cancel'), false);
  show($('#ex-again'), true);
  if (r.ok) {
    const last = EX.last || {};
    setExportView({ stage: 'done', percent: 100, elapsed: r.seconds, chunks: r.chunks, cached: r.cached, total: last.total, done: last.total, speed: last.speed, realtime: last.realtime });
    $('#ex-stage').textContent = `خلص بـ ${fmtDur(r.seconds)}${r.chunks ? ` · ${r.cached}/${r.chunks} جزء من الكاش` : ''}`;
    $('#ex-file').textContent = r.file;
    show($('#ex-folder'), true);
    show($('#ex-openfile'), true);
    $('#ep-text').textContent = 'خلص التصدير';
    toast('خلص التصدير');
    if ($('#ex-open').checked) ts.revealFile(r.file);
  } else {
    $('#ex-stage').textContent = 'ما اكتمل التصدير';
    $('#ex-pct').textContent = '×';
    $('#ex-log').textContent = r.log || 'انلغى';
    show($('#ex-log'), !!r.log);
    $('#ep-text').textContent = 'ما اكتمل التصدير';
  }
  setTimeout(() => !EX.running && show($('#export-pill'), false), 15000);
};
$('#ex-cancel').onclick = () => ts.cancelExport();
$('#ex-again').onclick = () => {
  EX.result = null;
  show($('#ex-setup'), true);
  show($('#ex-progress'), false);
  exUpdateFields();
};
$('#ex-folder').onclick = () => EX.result && ts.revealFile(EX.result.file);
$('#ex-openfile').onclick = () => EX.result && ts.openFile(EX.result.file);
$('#export-pill').onclick = () => openExportDialog();
