// TinyStudio 1.0: هوية القناة (اختياري): شعار كعلامة مائية، مقدمة وخاتمة، وأشرطة أسماء بلون القناة
// تنضاف لنسخة من المونتاج وقت التصدير بس، والحلقة نفسها ما تتغير
const BRAND = { cfg: null };
async function loadBrand() {
  BRAND.cfg = await ts.getBrand().catch(() => null);
  return BRAND.cfg;
}
const brandHas = (b, k) => !!(b && b[k] && !b[`${k}Missing`]);
const brandReady = (b) => brandHas(b, 'logo') || brandHas(b, 'intro') || brandHas(b, 'outro');
const imgSize = (p) =>
  new Promise((res) => {
    const i = new Image();
    i.onload = () => res([i.naturalWidth || 1, i.naturalHeight || 1]);
    i.onerror = () => res([1, 1]);
    i.src = fileUrl(p);
  });

// نسخة من المونتاج ويه الهوية
async function brandEdl(src, on) {
  const b = BRAND.cfg || (await loadBrand());
  if (!on || !brandReady(b) || !feat('brand')) return src;
  const e = JSON.parse(JSON.stringify(src));
  const fps = e.fps || P.fps || 30;
  const W = e.width || P.width;
  const H = e.height || P.height;
  const fade = Math.round(fps * 0.4);
  const contentEnd = () => Math.max(0, ...e.clips.filter((c) => !c.disabled).map((c) => c.start + c.dur));
  const addTrack = (id, name) => {
    let tid = id;
    while (e.tracks.some((t) => t.id === tid)) tid += "'";
    e.tracks.unshift({ id: tid, kind: 'video', name });
    return tid;
  };
  const piece = (kind, file, sec, imgSec) => {
    const dur = Math.max(fps, Math.round((kind === 'video' ? sec || imgSec : imgSec) * fps));
    return { type: kind === 'video' ? 'video' : 'image', src: file, dur, in: 0, speed: 1, volume: 0, fit: 'cover', props: {} };
  };
  let shift = 0;
  let introTrack = null;
  if (brandHas(b, 'intro')) {
    const c = piece(b.introKind, b.intro, b.introSec, b.introSec || 3);
    shift = c.dur;
    for (const k of e.clips) k.start += shift;
    for (const m of e.markers || []) if (typeof m.f === 'number') m.f += shift;
    if (e.io) for (const k of ['in', 'out']) if (typeof e.io[k] === 'number') e.io[k] += shift;
    introTrack = addTrack('VB', 'هوية القناة');
    e.clips.push({ ...c, id: 'brand-intro', track: introTrack, start: 0, label: 'المقدمة', tout: { type: 'fade', dur: fade } });
  }
  const end = contentEnd();
  if (brandHas(b, 'logo') && end > shift) {
    const [iw, ih] = await imgSize(b.logo);
    const lw = (W * b.size) / 100;
    const lh = lw * (ih / iw);
    // الصورة تتوسط الفريم بـ contain وبعدين تصغر: نحسب الصغر والمكان
    const containW = iw / ih > W / H ? W : H * (iw / ih);
    const scale = lw / containW;
    const m = Math.round(Math.min(W, H) * 0.045);
    const x = (b.pos.endsWith('r') ? 1 : -1) * (W / 2 - m - lw / 2);
    const y = (b.pos.startsWith('t') ? -1 : 1) * (H / 2 - m - lh / 2);
    const tid = addTrack('VL', 'شعار القناة');
    e.clips.push({ id: 'brand-logo', track: tid, type: 'image', src: b.logo, label: 'شعار القناة', start: shift, dur: end - shift, fit: 'contain', props: { x: Math.round(x), y: Math.round(y), scale: +scale.toFixed(4), opacity: b.opacity / 100 }, tin: { type: 'fade', dur: fade }, tout: { type: 'fade', dur: fade } });
  }
  if (brandHas(b, 'outro')) {
    const c = piece(b.outroKind, b.outro, b.outroSec, b.outroSec || 4);
    const tid = introTrack || addTrack('VB', 'هوية القناة');
    e.clips.push({ ...c, id: 'brand-outro', track: tid, start: end, label: 'الخاتمة', tin: { type: 'fade', dur: fade } });
  }
  return e;
}
// الي تنرسل للتصدير والطابور
async function exportEdl(options) {
  const box = $('#ex-brand-f');
  const on = box && !box.classList.contains('hidden') && $('#ex-brand').checked && $('#ex-range').value === 'all' && !['mp3', 'wav', 'png'].includes(options.format);
  if (on) T('brand');
  return brandEdl(E.edl, on);
}

// ---------- نافذة التصدير ----------
async function paintExportBrand() {
  const b = await loadBrand();
  const ok = brandReady(b) && feat('brand');
  show($('#ex-brand-f'), ok);
  if (!ok) return;
  $('#ex-brand').checked = !!b.enabled;
  $('#ex-brand-what').textContent = `(${[brandHas(b, 'logo') && 'الشعار', brandHas(b, 'intro') && 'المقدمة', brandHas(b, 'outro') && 'الخاتمة'].filter(Boolean).join('، ')}، للحلقة كلها)`;
}
new MutationObserver(() => $('#dlg-export').open && paintExportBrand()).observe($('#dlg-export'), { attributes: true, attributeFilter: ['open'] });

// ---------- الإعدادات ← القناة ----------
function brandName(p) {
  return p ? p.split(/[\\/]/).pop().replace(/^(logo|intro|outro)-\d+/, (m) => ({ logo: 'شعار', intro: 'مقدمة', outro: 'خاتمة' })[m.split('-')[0]]) : '';
}
async function paintBrandSettings() {
  const b = await loadBrand();
  if (!b) return;
  for (const k of ['logo', 'intro', 'outro']) {
    const el = $(`#br-${k}`);
    el.textContent = b[k] ? (b[`${k}Missing`] ? 'الملف انحذف' : `${brandName(b[k])}${b[`${k}Kind`] === 'video' ? ' (فيديو)' : ''}`) : k === 'logo' ? 'ما محدد' : 'ما محددة';
    el.classList.toggle('missing', !!b[`${k}Missing`]);
    el.title = b[k] || '';
    show($(`#br-${k}-clear`), !!b[k]);
  }
  $('#br-pos').value = b.pos;
  $('#br-size').value = b.size;
  $('#br-op').value = b.opacity;
  $('#br-size-v').textContent = `${b.size}%`;
  $('#br-op-v').textContent = `${b.opacity}%`;
  $('#br-intro-sec').value = b.introSec;
  $('#br-outro-sec').value = b.outroSec;
  $('#br-color').value = b.color;
  $('#br-text').value = b.text;
  $('#br-enabled').checked = !!b.enabled;
  paintBrandPreview();
}
async function paintBrandPreview() {
  const b = BRAND.cfg;
  const img = $('#br-prev-logo');
  const lt = $('#br-prev-lt');
  lt.style.background = b.color;
  lt.style.color = b.text;
  if (!brandHas(b, 'logo')) return show(img, false);
  const frame = $('#br-prev .brand-prev-frame');
  const W = frame.clientWidth || 200;
  const H = frame.clientHeight || 112;
  const [iw, ih] = await imgSize(b.logo);
  const lw = (W * b.size) / 100;
  const lh = lw * (ih / iw);
  const m = Math.min(W, H) * 0.045;
  Object.assign(img.style, { width: `${lw}px`, height: `${lh}px`, opacity: b.opacity / 100, top: b.pos.startsWith('t') ? `${m}px` : `${H - m - lh}px`, left: b.pos.endsWith('r') ? `${W - m - lw}px` : `${m}px` });
  img.src = fileUrl(b.logo);
  show(img, true);
}
async function setBrand(patch) {
  try {
    BRAND.cfg = await ts.setBrand(patch);
  } catch (e) {
    toast(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), true);
  }
  paintBrandSettings();
}
for (const k of ['logo', 'intro', 'outro']) {
  $(`#br-${k}-pick`).onclick = async () => {
    if (!needPro('brand')) return;
    let f;
    try {
      f = await ts.pickBrand(k);
    } catch (e) {
      return toast(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), true);
    }
    if (!f) return;
    const patch = { [k]: f.path };
    if (k !== 'logo') patch[`${k}Kind`] = f.kind;
    if (k !== 'logo' && f.kind === 'video' && f.sec) patch[`${k}Sec`] = Math.round(f.sec * 10) / 10;
    // أول ملف: نشغّل الإضافة التلقائية
    if (!brandReady(BRAND.cfg)) patch.enabled = true;
    setBrand(patch);
  };
  $(`#br-${k}-clear`).onclick = () => setBrand({ [k]: '', ...(k !== 'logo' ? { [`${k}Kind`]: '' } : {}) });
}
$('#br-pos').onchange = () => setBrand({ pos: $('#br-pos').value });
$('#br-size').oninput = () => (($('#br-size-v').textContent = `${$('#br-size').value}%`), (BRAND.cfg.size = +$('#br-size').value), paintBrandPreview());
$('#br-size').onchange = () => setBrand({ size: +$('#br-size').value });
$('#br-op').oninput = () => (($('#br-op-v').textContent = `${$('#br-op').value}%`), (BRAND.cfg.opacity = +$('#br-op').value), paintBrandPreview());
$('#br-op').onchange = () => setBrand({ opacity: +$('#br-op').value });
$('#br-intro-sec').onchange = () => setBrand({ introSec: Math.max(1, Math.min(15, +$('#br-intro-sec').value || 3)) });
$('#br-outro-sec').onchange = () => setBrand({ outroSec: Math.max(1, Math.min(20, +$('#br-outro-sec').value || 4)) });
$('#br-color').onchange = () => setBrand({ color: $('#br-color').value });
$('#br-text').onchange = () => setBrand({ text: $('#br-text').value });
$('#br-enabled').onchange = () => {
  if ($('#br-enabled').checked && !needPro('brand')) return ($('#br-enabled').checked = false);
  if ($('#br-enabled').checked && !brandReady(BRAND.cfg)) toast('اختار شعار أو مقدمة أو خاتمة أول');
  setBrand({ enabled: $('#br-enabled').checked });
};
new MutationObserver(() => $('#dlg-settings').open && paintBrandSettings()).observe($('#dlg-settings'), { attributes: true, attributeFilter: ['open'] });

// ---------- أشرطة أسماء بلون القناة (بالمكتبة ← عناصر) ----------
PRESETS.push(
  {
    preset: 'brandLower',
    label: 'شريط اسم (لون القناة)',
    icon: 'tag',
    clip: () => {
      const b = BRAND.cfg || {};
      return { type: 'text', text: 'الاسم\nالصفة', style: { size: 54, weight: 700, color: b.text || '#ffffff', bg: b.color || '#e5a84f', radius: 10, valign: 'bottom', align: 'right', pad: 110 } };
    },
  },
  {
    preset: 'brandTitle',
    label: 'عنوان فقرة (لون القناة)',
    icon: 'text',
    clip: () => {
      const b = BRAND.cfg || {};
      return { type: 'text', text: 'عنوان الفقرة', style: { size: 76, weight: 800, color: b.text || '#ffffff', bg: b.color || '#e5a84f', radius: 14, valign: 'top', align: 'right', pad: 90 } };
    },
  },
);
setTimeout(loadBrand, 1200);
