// TinyStudio 1.3: ثيمك الخاص، وقطّارة الألوان
// - الثيم المخصص: تختار الألوان الأساسية (الخلفية، اللوحات، النص، لون التمييز) والفرعية (الحدود، الخانات، التايملاين،
//   التحديد، مؤشر الوقت، لون اللقطات والصوت، النجاح والخطأ)، والباقي يتحسب منها. و«كل الألوان» يفتح كل لون بالبرنامج.
//   التغيير يبين على البرنامج نفسه فوراً، وتحفظ أكثر من ثيم باسمه
// - قطّارة: مرّر على أي خانة لون بالبرنامج، يطلع زر ياخذ اللون من أي مكان بالشاشة
const TH = { cur: null, saved: [], open: false };

// ---------- ألوان ----------
const hexOk = (h) => /^#[0-9a-f]{6}$/i.test(String(h || ''));
function hexRgb(h) {
  const n = parseInt(String(h).slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgbHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
function mix(a, b, t) {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return rgbHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
}
function lum(h) {
  const c = hexRgb(h).map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
const rgba = (h, a) => `rgba(${hexRgb(h).join(', ')}, ${a})`;
const inkOn = (h) => (lum(h) > 0.45 ? '#141414' : '#ffffff');

// ---------- الألوان الأساسية والفرعية، والقوالب ----------
const TH_BASE = [
  ['bg', 'الخلفية', 'خلفية البرنامج والمسافات بين اللوحات'],
  ['panel', 'اللوحات', 'خلفية اللوحات والنوافذ'],
  ['text', 'النص', 'لون الكتابة'],
  ['accent', 'لون التمييز', 'الأزرار الرئيسية والتبويب المختار والتحديد'],
];
const TH_SUB = [
  ['line', 'الحدود', 'الخطوط بين الأجزاء'],
  ['field', 'الخانات', 'خانات الكتابة والقوائم'],
  ['track', 'التايملاين', 'خلفية المسارات'],
  ['sel', 'تحديد المقاطع', 'إطار المقطع المحدد'],
  ['ph', 'مؤشر الوقت', 'الخط الأحمر بالتايملاين'],
  ['shot', 'لقطات التايملاين', 'لون مقاطع اللقطات'],
  ['audio', 'مقاطع الصوت', 'لون مقاطع الصوت'],
  ['green', 'النجاح', 'العلامات الخضرة (خلص، شغّال)'],
  ['red', 'الخطأ', 'التنبيهات والأخطاء'],
];
const TH_PRESETS = {
  'ليلي': { bg: '#0d1117', panel: '#161b22', text: '#e6edf3', accent: '#2f81f7', line: '#30363d', field: '#0d1117', track: '#11161d', sel: '#f2cc60', ph: '#ff6b6b', shot: '#2b5c9e', audio: '#2c7a55', green: '#3fb950', red: '#f85149' },
  'قهوة': { bg: '#1b1512', panel: '#241c18', text: '#efe4d8', accent: '#d9a066', line: '#3a2e27', field: '#17110e', track: '#1f1814', sel: '#ffd27a', ph: '#ff6a4d', shot: '#8a5a3c', audio: '#5f7a3a', green: '#8fbf5a', red: '#ff6a4d' },
  'بنفسجي': { bg: '#141021', panel: '#1d1730', text: '#ece6ff', accent: '#a879ff', line: '#2f2747', field: '#120e1d', track: '#18122a', sel: '#ffd60a', ph: '#ff5c8a', shot: '#5b3fa8', audio: '#2f7a6a', green: '#4fd18b', red: '#ff5c8a' },
  'غابة': { bg: '#0f1512', panel: '#16201b', text: '#e3efe8', accent: '#3ecf8e', line: '#26352d', field: '#0c120f', track: '#121a16', sel: '#f5d547', ph: '#ff5f56', shot: '#2f6e58', audio: '#3a7a3c', green: '#3ecf8e', red: '#ff5f56' },
  'ورق': { bg: '#efe9df', panel: '#fbf8f2', text: '#2b2520', accent: '#c2622d', line: '#ddd3c4', field: '#ffffff', track: '#f5f0e7', sel: '#e0a400', ph: '#d63a2f', shot: '#6b8fb5', audio: '#5c9a6e', green: '#2f9a55', red: '#c8362b' },
  'ثلج': { bg: '#e9eef5', panel: '#ffffff', text: '#18202b', accent: '#0a6cff', line: '#d3dbe6', field: '#ffffff', track: '#f4f7fb', sel: '#f2b600', ph: '#e5352b', shot: '#5b8fd9', audio: '#4aa27a', green: '#1f9d55', red: '#d93025' },
};
// يبدي من الثيم الحالي (أسود، رصاصي، أبيض) حتى ما يتغيّر شي أول ما تفتح المحرر
function baseFromCurrent() {
  const g = (v, d) => {
    const x = getComputedStyle(document.documentElement).getPropertyValue(v).trim();
    return hexOk(x) ? x : d;
  };
  return { bg: g('--bg', '#1c1c1c'), panel: g('--panel', '#2c2c2c'), text: g('--text', '#e6e6e6'), accent: g('--gold', '#e5a84f'), line: g('--line-2', '#3c3c3c'), field: g('--field', '#1f1f1f'), track: g('--track', '#252525'), sel: g('--sel', '#ffd60a'), ph: g('--ph', '#ff453a'), shot: '#3a6aa8', audio: '#2c8457', green: g('--green', '#32d74b'), red: g('--red', '#ff6961') };
}

// كل متغيّرات الثيم تنحسب من الأساسية والفرعية
function themeVars(b) {
  const dark = lum(b.bg) < 0.4;
  const toward = dark ? '#ffffff' : '#000000';
  const v = {
    '--bg': b.bg,
    '--bg-1': mix(b.bg, b.panel, 0.25),
    '--bg-2': mix(b.bg, b.panel, 0.5),
    '--panel': b.panel,
    '--panel-2': mix(b.panel, b.text, 0.05),
    '--panel-3': mix(b.panel, b.text, 0.11),
    '--raise': mix(b.panel, b.text, 0.17),
    '--line': mix(b.line, b.panel, 0.45),
    '--line-2': b.line,
    '--line-3': mix(b.line, b.text, 0.12),
    '--text': b.text,
    '--text-2': mix(b.text, b.panel, 0.2),
    '--muted': mix(b.text, b.panel, 0.42),
    '--faint': mix(b.text, b.panel, 0.6),
    '--text-hi': mix(b.text, toward, 0.5),
    '--field': b.field,
    '--canvas': mix(b.bg, '#000000', dark ? 0.35 : 0.12),
    '--track': b.track,
    '--track-a': mix(b.track, b.audio, 0.06),
    '--well': mix(b.bg, '#000000', dark ? 0.15 : 0.03),
    '--menu': rgba(mix(b.panel, b.text, 0.06), 0.98),
    '--toast': mix(b.panel, b.text, 0.1),
    '--scroll': mix(b.panel, b.text, 0.22),
    '--scroll-h': mix(b.panel, b.text, 0.32),
    '--overlay': rgba(b.bg, 0.94),
    '--ruler-major': mix(b.panel, b.text, 0.38),
    '--ruler-minor': mix(b.panel, b.text, 0.18),
    '--ruler-text': mix(b.text, b.panel, 0.32),
    '--shadow': dark ? 'rgba(0, 0, 0, 0.5)' : 'rgba(30, 30, 50, 0.18)',
    '--hover': dark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.045)',
    '--seg': rgba(mix(b.panel, b.text, 0.3), 0.3),
    '--seg-on': mix(b.panel, b.text, dark ? 0.25 : 0),
    '--gold': b.accent,
    '--gold-2': mix(b.accent, toward, 0.18),
    '--gold-ink': inkOn(b.accent),
    '--gold-soft': rgba(b.accent, 0.16),
    '--sel': b.sel,
    '--ph': b.ph,
    '--green': b.green,
    '--red': b.red,
    '--shot-clip': b.shot,
    '--audio-clip': b.audio,
  };
  return { vars: v, dark };
}
const TH_ALL_AR = {
  '--bg': 'الخلفية', '--bg-1': 'خلفية 1', '--bg-2': 'خلفية 2', '--panel': 'اللوحات', '--panel-2': 'لوحات 2', '--panel-3': 'لوحات 3', '--raise': 'البارز',
  '--line': 'حدود خفيفة', '--line-2': 'الحدود', '--line-3': 'حدود واضحة', '--text': 'النص', '--text-2': 'نص ثانوي', '--muted': 'نص باهت', '--faint': 'نص خافت', '--text-hi': 'نص ساطع',
  '--field': 'الخانات', '--canvas': 'خلف المعاينة', '--track': 'مسارات الصورة', '--track-a': 'مسارات الصوت', '--well': 'الأحواض', '--toast': 'التنبيهات', '--scroll': 'شريط التمرير', '--scroll-h': 'التمرير (تمرير الماوس)',
  '--ruler-major': 'خطوط المسطرة', '--ruler-minor': 'خطوط المسطرة الصغيرة', '--ruler-text': 'أرقام المسطرة', '--seg-on': 'التبويب المختار (حديث)',
  '--gold': 'لون التمييز', '--gold-2': 'التمييز (فاتح)', '--gold-ink': 'نص فوق التمييز', '--sel': 'التحديد', '--ph': 'مؤشر الوقت', '--green': 'النجاح', '--red': 'الخطأ', '--shot-clip': 'اللقطات', '--audio-clip': 'الصوت',
};

// ---------- تطبيق ----------
const TH_KEYS = new Set();
function applyCustom(t, quiet) {
  const r = document.documentElement;
  const { vars, dark } = themeVars(t.base);
  const all = { ...vars, ...(t.over || {}) };
  for (const k of TH_KEYS) if (!(k in all)) r.style.removeProperty(k);
  for (const [k, v] of Object.entries(all)) r.style.setProperty(k, v), TH_KEYS.add(k);
  r.style.colorScheme = dark ? 'dark' : 'light';
  r.dataset.theme = dark ? 'black' : 'white';
  r.dataset.custom = '1';
  localStorage.setItem('ts5-theme', 'custom');
  localStorage.setItem('ts5-custom-vars', JSON.stringify({ __dark: dark, ...all }));
  localStorage.setItem('ts5-custom-theme', JSON.stringify(t));
  cssCache.clear();
  TH.cur = t;
  syncChrome();
  if (!quiet && S.view === 'studio') renderTimeline(), (MET.dirty = true), drawMeters();
}
function clearCustom() {
  const r = document.documentElement;
  for (const k of TH_KEYS) r.style.removeProperty(k);
  try {
    for (const k of Object.keys(JSON.parse(localStorage.getItem('ts5-custom-vars') || '{}'))) if (k.startsWith('--')) r.style.removeProperty(k);
  } catch {}
  r.style.colorScheme = '';
  delete r.dataset.custom;
}
// الثيمات الجاهزة تشيل المخصص
const setTheme13 = setTheme;
setTheme = function (name) {
  if (name === 'custom') {
    const t = TH.cur || loadCustom() || { base: baseFromCurrent(), over: {} };
    applyCustom(t);
    toast('الثيم: ثيمك الخاص');
    return;
  }
  clearCustom();
  setTheme13(name);
};
// لون أزرار النافذة يتبع الثيم المخصص هم
syncChrome = async function () {
  const r = document.documentElement;
  const custom = r.dataset.custom === '1';
  const cs = getComputedStyle(r);
  try {
    const res = await ts.setChrome({ theme: custom ? 'custom' : r.dataset.theme, ui: r.dataset.ui, bg: custom ? cs.getPropertyValue('--bg').trim() : undefined, fg: custom ? cs.getPropertyValue('--text-2').trim() : undefined });
    const g = res && res.glassNative ? 'native' : 'css';
    r.dataset.glass = g;
    localStorage.setItem('ts5-glass', g);
  } catch {}
};
function loadCustom() {
  try {
    const t = JSON.parse(localStorage.getItem('ts5-custom-theme') || 'null');
    if (t && t.base && hexOk(t.base.bg)) return t;
  } catch {}
  const s = S.settings && S.settings.customTheme;
  return s && s.base && hexOk(s.base.bg) ? s : null;
}
function loadSaved() {
  try {
    const l = JSON.parse(localStorage.getItem('ts5-my-themes') || 'null');
    if (Array.isArray(l)) return l;
  } catch {}
  return (S.settings && Array.isArray(S.settings.myThemes) && S.settings.myThemes) || [];
}
// نحفظ نسخة بإعدادات البرنامج هم (إذا انمسحت بيانات المتصفح الداخلية ما يضيع ثيمك)
function persist() {
  localStorage.setItem('ts5-my-themes', JSON.stringify(TH.saved));
  ts.setSettings({ customTheme: TH.cur || null, myThemes: TH.saved }).catch(() => {});
}

// ---------- المحرر ----------
function colorRow(key, label, hint, val, group) {
  return `<label class="th-row" title="${esc(hint || '')}"><span class="th-l">${esc(label)}</span><span class="th-sw"><input type="color" data-${group}="${esc(key)}" value="${esc(val)}" /></span>${window.EyeDropper ? `<button type="button" class="th-drop" data-drop title="خذ اللون من أي مكان بالشاشة">${icon('dropper')}</button>` : ''}<input class="th-hex mono" data-hex="${group}:${esc(key)}" value="${esc(val)}" maxlength="7" spellcheck="false" /></label>`;
}
function renderEditor() {
  const t = TH.cur;
  const { vars } = themeVars(t.base);
  const all = { ...vars, ...(t.over || {}) };
  $('#th-base').innerHTML = TH_BASE.map(([k, l, h]) => colorRow(k, l, h, t.base[k], 'b')).join('');
  $('#th-sub').innerHTML = TH_SUB.map(([k, l, h]) => colorRow(k, l, h, t.base[k], 'b')).join('');
  $('#th-all').innerHTML = Object.keys(TH_ALL_AR)
    .filter((k) => hexOk(all[k]))
    .map((k) => colorRow(k, TH_ALL_AR[k] + (t.over && t.over[k] ? ' ●' : ''), k, all[k], 'v'))
    .join('');
  $('#th-presets').innerHTML = Object.entries(TH_PRESETS)
    .map(([n, b]) => `<button type="button" class="th-pre" data-pre="${esc(n)}" style="--a:${b.bg};--b:${b.panel};--c:${b.accent};--d:${b.text}"><i></i>${esc(n)}</button>`)
    .join('');
  $('#th-saved').innerHTML = TH.saved.length
    ? TH.saved.map((s, i) => `<span class="th-my"><button type="button" class="th-pre" data-my="${i}" style="--a:${s.base.bg};--b:${s.base.panel};--c:${s.base.accent};--d:${s.base.text}"><i></i>${esc(s.name)}</button><button type="button" class="th-del" data-del="${i}" title="احذف">×</button></span>`).join('')
    : '<span class="muted small">ما عندك ثيمات محفوظة بعد</span>';
}
function setBase(k, v) {
  if (!hexOk(v)) return;
  TH.cur = { ...TH.cur, base: { ...TH.cur.base, [k]: v.toLowerCase() } };
  applyCustom(TH.cur, true);
  scheduleTimeline();
}
function setOver(k, v) {
  if (!hexOk(v)) return;
  TH.cur = { ...TH.cur, over: { ...(TH.cur.over || {}), [k]: v.toLowerCase() } };
  applyCustom(TH.cur, true);
  scheduleTimeline();
}
let thTl = 0;
function scheduleTimeline() {
  clearTimeout(thTl);
  thTl = setTimeout(() => S.view === 'studio' && (renderTimeline(), (MET.dirty = true), drawMeters()), 120);
}
function openThemeEditor() {
  TH.saved = loadSaved();
  TH.cur = loadCustom() || { base: baseFromCurrent(), over: {} };
  if (document.documentElement.dataset.custom !== '1') applyCustom(TH.cur);
  if ($('#dlg-settings').open) $('#dlg-settings').close();
  renderEditor();
  $('#th-name').value = '';
  // نافذة جانبية مو حاجبة: تشوف البرنامج يتغيّر وراها
  $('#dlg-theme').show();
  TH.open = true;
  T('theme_custom');
}
$('#dlg-theme').addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.b) setBase(el.dataset.b, el.value), syncHex(el);
  else if (el.dataset.v) setOver(el.dataset.v, el.value), syncHex(el);
  else if (el.dataset.hex && hexOk(el.value)) {
    const [g, k] = el.dataset.hex.split(':');
    const sw = $(`#dlg-theme input[type=color][data-${g}="${CSS.escape(k)}"]`);
    if (sw) sw.value = el.value.toLowerCase();
    g === 'b' ? setBase(k, el.value) : setOver(k, el.value);
  }
});
function syncHex(sw) {
  const g = sw.dataset.b ? 'b' : 'v';
  const k = sw.dataset.b || sw.dataset.v;
  const hx = $(`#dlg-theme [data-hex="${g}:${CSS.escape(k)}"]`);
  if (hx) hx.value = sw.value;
}
// بعد ما يخلص اختيار لون أساسي، نحدّث قائمة «كل الألوان» (المحسوبة منه)
$('#dlg-theme').addEventListener('change', (e) => {
  if (e.target.dataset.b || e.target.dataset.hex) renderEditor();
});
$('#dlg-theme').addEventListener('click', async (e) => {
  const drop = e.target.closest('[data-drop]');
  if (drop) {
    e.preventDefault();
    const sw = drop.closest('.th-row').querySelector('input[type=color]');
    await eyePick(sw);
    return;
  }
  const pre = e.target.closest('[data-pre]');
  if (pre) {
    TH.cur = { base: { ...TH_PRESETS[pre.dataset.pre] }, over: {} };
    applyCustom(TH.cur);
    return renderEditor();
  }
  const my = e.target.closest('[data-my]');
  if (my) {
    const s = TH.saved[+my.dataset.my];
    TH.cur = { base: { ...s.base }, over: { ...(s.over || {}) } };
    applyCustom(TH.cur);
    return renderEditor();
  }
  const del = e.target.closest('[data-del]');
  if (del) {
    TH.saved.splice(+del.dataset.del, 1);
    persist();
    return renderEditor();
  }
});
$('#th-from').onchange = () => {
  const v = $('#th-from').value;
  $('#th-from').value = '';
  if (!v) return;
  clearCustom();
  setTheme13(v);
  TH.cur = { base: baseFromCurrent(), over: {} };
  applyCustom(TH.cur);
  renderEditor();
};
$('#th-reset-over').onclick = () => {
  TH.cur = { ...TH.cur, over: {} };
  applyCustom(TH.cur);
  renderEditor();
};
$('#th-save').onclick = () => {
  const name = $('#th-name').value.trim() || `ثيمي ${TH.saved.length + 1}`;
  const i = TH.saved.findIndex((s) => s.name === name);
  const item = { name: name.slice(0, 30), base: { ...TH.cur.base }, over: { ...(TH.cur.over || {}) } };
  if (i >= 0) TH.saved[i] = item;
  else TH.saved.unshift(item);
  TH.saved = TH.saved.slice(0, 12);
  persist();
  renderEditor();
  toast(`انحفظ «${item.name}» بثيماتك`);
};
$('#th-export').onclick = () => {
  navigator.clipboard.writeText(JSON.stringify({ tinystudioTheme: 1, ...TH.cur })).then(() => toast('انسخ الثيم: تگدر تلصقه عند صديق بـ «لصق ثيم»'));
};
$('#th-import').onclick = async () => {
  const raw = await askText('الصق كود الثيم', '', '{"tinystudioTheme":1,...}');
  if (!raw) return;
  try {
    const j = JSON.parse(raw);
    const base = { ...baseFromCurrent(), ...(j.base || {}) };
    if (!Object.values(base).every(hexOk)) throw new Error('bad');
    const over = {};
    for (const [k, v] of Object.entries(j.over || {})) if (/^--[a-z0-9-]+$/.test(k) && hexOk(v)) over[k] = v;
    TH.cur = { base, over };
    applyCustom(TH.cur);
    renderEditor();
    toast('انلصق الثيم');
  } catch {
    toast('كود الثيم مو صحيح', true);
  }
};
$('#th-done').onclick = () => {
  persist();
  $('#dlg-theme').close();
  TH.open = false;
  if (typeof markThemePick === 'function') markThemePick();
  toast('انحفظ ثيمك');
};
$('#th-cancel').onclick = () => {
  $('#dlg-theme').close();
  TH.open = false;
  setTheme('gray');
  if (typeof markThemePick === 'function') markThemePick();
};
$('#st-theme-custom').onclick = openThemeEditor;

// اختيار «مخصص» من الإعدادات
const markThemePick13 = markThemePick;
markThemePick = function () {
  markThemePick13();
  const custom = document.documentElement.dataset.custom === '1';
  $$('#st-theme [data-theme]').forEach((b) => b.classList.toggle('on', custom ? b.dataset.theme === 'custom' : b.dataset.theme === document.documentElement.dataset.theme));
};

// ---------- قطّارة الألوان ----------
const EYE = { input: null, hideT: 0 };
function eyePlace(input) {
  const b = $('#eyedrop');
  if (!window.EyeDropper || !input || !input.isConnected) return show(b, false);
  clearTimeout(EYE.hideT);
  EYE.input = input;
  const r = input.getBoundingClientRect();
  b.style.left = `${Math.round(r.left - 26)}px`;
  b.style.top = `${Math.round(r.top + r.height / 2 - 11)}px`;
  show(b, true);
}
function eyeHideSoon() {
  clearTimeout(EYE.hideT);
  EYE.hideT = setTimeout(() => show($('#eyedrop'), false), 450);
}
document.addEventListener('pointerover', (e) => {
  const t = e.target;
  if (t && t.matches && t.matches('input[type=color]') && !t.closest('.th-row')) eyePlace(t);
  else if (t && t.closest && t.closest('#eyedrop')) clearTimeout(EYE.hideT);
  else if (EYE.input) eyeHideSoon();
});
$('#eyedrop').onclick = async () => {
  const input = EYE.input;
  show($('#eyedrop'), false);
  await eyePick(input);
};
async function eyePick(input) {
  if (!input || !window.EyeDropper) return;
  try {
    const { sRGBHex } = await new EyeDropper().open();
    const hex = /^#[0-9a-f]{6}$/i.test(sRGBHex) ? sRGBHex : rgbToHexStr(sRGBHex);
    if (!hex) return;
    input.value = hex.toLowerCase();
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    T('eyedropper');
  } catch {}
}
function rgbToHexStr(s) {
  const m = String(s).match(/(\d+)\D+(\d+)\D+(\d+)/);
  return m ? rgbHex(+m[1], +m[2], +m[3]) : '';
}

// ---------- أول تشغيل: نتأكد إن الثيم المخصص مطبّق كامل (theme.js يطبّقه قبل الرسم من الذاكرة) ----------
(function initCustom() {
  if (localStorage.getItem('ts5-theme') !== 'custom') return;
  const t = loadCustom();
  if (t) applyCustom(t, true);
  else localStorage.setItem('ts5-theme', 'gray'), clearCustom();
})();
// بعد ما الإعدادات توصل: إذا الذاكرة انمسحت والثيم محفوظ بالإعدادات، نرجّعه
(async () => {
  const s = await ts.getSettings().catch(() => null);
  if (!s) return;
  if (!localStorage.getItem('ts5-my-themes') && Array.isArray(s.myThemes)) localStorage.setItem('ts5-my-themes', JSON.stringify(s.myThemes));
  if (s.theme === 'custom' && document.documentElement.dataset.custom !== '1' && s.customTheme && s.customTheme.base) applyCustom(s.customTheme, true);
})();
