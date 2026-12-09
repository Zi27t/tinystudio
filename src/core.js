// TinyStudio 0.5: أدوات مشتركة، أيقونات، والحالة العامة
// window.ts يجي من preload.js
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const ICON = {
  plus: 'M12 5v14M5 12h14',
  settings: 'M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065zM9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0',
  folder: 'M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2',
  building: 'M3 21h18M5 21v-14l8 -4v18M19 21v-10l-6 -4M9 9v.01M9 12v.01M9 15v.01M9 18v.01',
  studio: 'M3 5m0 2a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2zM10 9l5 3l-5 3z',
  back: 'M9 6l6 6l-6 6',
  chevron: 'M6 9l6 6l6 -6',
  pause: 'M6 5h4v14h-4zM14 5h4v14h-4z',
  play: 'M7 4v16l13 -8z',
  send: 'M10 14l11 -11M21 3l-6.5 18a.55 .55 0 0 1 -1 0l-3.5 -7l-7 -3.5a.55 .55 0 0 1 0 -1l18 -6.5',
  download: 'M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2M7 11l5 5l5 -5M12 4v12',
  upload: 'M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2M7 9l5 -5l5 5M12 4v12',
  check: 'M5 12l5 5l10 -10',
  refresh: 'M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4',
  sparkle: 'M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6z',
  file: 'M14 3v4a1 1 0 0 0 1 1h4M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2z',
  tool: 'M7 10h3v-3l-3.5 -3.5a6 6 0 0 1 8 8l6 6a2 2 0 0 1 -3 3l-6 -6a6 6 0 0 1 -8 -8l3.5 3.5',
  alert: 'M12 9v4M12 16v.01M5.07 19h13.86a2 2 0 0 0 1.75 -2.75l-6.93 -12a2 2 0 0 0 -3.5 0l-6.93 12a2 2 0 0 0 1.75 2.75',
  'skip-start': 'M20 5v14l-12 -7zM4 5v14',
  'skip-end': 'M4 5v14l12 -7zM20 5v14',
  'step-back': 'M15 6l-6 6l6 6',
  'step-fwd': 'M9 6l6 6l-6 6',
  volume: 'M15 8a5 5 0 0 1 0 8M17.7 5a9 9 0 0 1 0 14M6 15h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l3.5 -4.5a.8 .8 0 0 1 1.5 .5v14a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5',
  'volume-off': 'M6 15h-2a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h2l3.5 -4.5a.8 .8 0 0 1 1.5 .5v14a.8 .8 0 0 1 -1.5 .5l-3.5 -4.5M16 10l4 4m0 -4l-4 4',
  undo: 'M9 14l-4 -4l4 -4M5 10h11a4 4 0 1 1 0 8h-1',
  redo: 'M15 14l4 -4l-4 -4M19 10h-11a4 4 0 1 0 0 8h1',
  scissors: 'M6 7m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M6 17m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M8.6 8.6l10.4 10.4M8.6 15.4l10.4 -10.4',
  razor: 'M12 3v18M8 7l4 -4l4 4M8 17l4 4l4 -4',
  pointer: 'M7 4l11 7.5l-5.5 1l3.5 6.5l-2.5 1.2l-3.5 -6.5l-3 4z',
  magnet: 'M4 13v-8a2 2 0 0 1 2 -2h1a2 2 0 0 1 2 2v8a2 2 0 0 0 6 0v-8a2 2 0 0 1 2 -2h1a2 2 0 0 1 2 2v8a8 8 0 0 1 -16 0M4 8h5M15 8h4',
  snap: 'M4 4v16M20 4v16M8 12h8M12 9l-3 3l3 3',
  trash: 'M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3',
  marker: 'M12 3l7 6v12h-14v-12z',
  text: 'M6 4h12M12 4v16M9 20h6',
  'zoom-in': 'M10 10m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M7 10h6M10 7v6M21 21l-6 -6',
  'zoom-out': 'M10 10m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M7 10h6M21 21l-6 -6',
  fit: 'M4 8v-2a2 2 0 0 1 2 -2h2M4 16v2a2 2 0 0 0 2 2h2M16 4h2a2 2 0 0 1 2 2v2M16 20h2a2 2 0 0 0 2 -2v-2',
  frame: 'M4 7v-1a2 2 0 0 1 2 -2h2M4 17v1a2 2 0 0 0 2 2h2M16 4h2a2 2 0 0 1 2 2v1M16 20h2a2 2 0 0 0 2 -2v-1M9 9h6v6h-6z',
  eye: 'M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6',
  'eye-off': 'M10.585 10.587a2 2 0 0 0 2.829 2.828M16.681 16.673a8.717 8.717 0 0 1 -4.681 1.327c-3.6 0 -6.6 -2 -9 -6c1.272 -2.12 2.712 -3.678 4.32 -4.674m2.86 -1.146a9.055 9.055 0 0 1 1.82 -.18c3.6 0 6.6 2 9 6c-.666 1.11 -1.379 2.067 -2.138 2.87M3 3l18 18',
  lock: 'M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2zM8 11v-4a4 4 0 1 1 8 0v4',
  unlock: 'M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2zM8 11v-5a4 4 0 0 1 8 0',
  image: 'M15 8h.01M3 6a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3zM3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5M14 14l1 -1c.928 -.893 2.072 -.893 3 0l3 3',
  video: 'M15 10l4.553 -2.276a1 1 0 0 1 1.447 .894v6.764a1 1 0 0 1 -1.447 .894l-4.553 -2.276v-4zM3 6m0 2a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2z',
  music: 'M3 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0M13 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0M9 17v-13h10v13M9 8h10',
  mic: 'M9 2m0 3a3 3 0 0 1 3 -3h0a3 3 0 0 1 3 3v5a3 3 0 0 1 -3 3h0a3 3 0 0 1 -3 -3zM5 10a7 7 0 0 0 14 0M8 21l8 0M12 17l0 4',
  square: 'M4 4h16v16h-16z',
  diamond: 'M12 3l9 9l-9 9l-9 -9z',
  note: 'M8 9h8M8 13h6M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-5l-5 3v-3h-2a3 3 0 0 1 -3 -3v-8a3 3 0 0 1 3 -3h12z',
  film: 'M4 4m0 2a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2zM8 4v16M16 4v16M4 8h4M4 16h4M4 12h16M16 8h4M16 16h4',
  reset: 'M3.06 13a9 9 0 1 0 .49 -4.087M3 4.001v5h5',
  target: 'M12 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M12 12m-5 0a5 5 0 1 0 10 0a5 5 0 1 0 -10 0M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0',
  transition: 'M4 6l8 6l-8 6zM20 6l-8 6l8 6z',
  eyeplus: 'M12 5v14M5 12h14',
  copy: 'M7 7m0 2.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667zM4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1',
  grid: 'M4 4h16v16h-16zM4 9.33h16M4 14.66h16M9.33 4v16M14.66 4v16',
  'mark-in': 'M8 4v16M8 4h6M8 20h6',
  'mark-out': 'M16 4v16M16 4h-6M16 20h-6',
  'go-in': 'M5 5v14M19 6l-9 6l9 6z',
  'go-out': 'M19 5v14M5 6l9 6l-9 6z',
  lift: 'M4 18h4v-6h8v6h4M12 4v7M9 7l3 -3l3 3',
  extract: 'M4 18h16M8 12h8M12 4v8M9 9l3 3l3 -3',
  camera: 'M5 7h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2M9 13a3 3 0 1 0 6 0a3 3 0 0 0 -6 0',
  'track-fwd': 'M3 7h4M3 12h4M3 17h4M10 5l8 7l-8 7z',
  ripple: 'M5 5v14M5 12h10M12 9l3 3l-3 3M19 5v14',
  roll: 'M12 4v16M8 8l-4 4l4 4M16 8l4 4l-4 4',
  rate: 'M3 12h18M7 8l-4 4l4 4M17 8l4 4l-4 4M12 7v10',
  slip: 'M4 7h16v10h-16zM8 12h8M10 10l-2 2l2 2M14 10l2 2l-2 2',
  slide: 'M2 7h5v10h-5M22 7h-5v10h5M9 7h6v10h-6z',
  pen: 'M20 4l-12 12l-3 3l1 -4l12 -12zM14 6l4 4',
  hand: 'M8 13v-7.5a1.5 1.5 0 0 1 3 0v6.5M11 5.5v-2a1.5 1.5 0 1 1 3 0v8.5M14 5.5a1.5 1.5 0 0 1 3 0v6.5M17 7.5a1.5 1.5 0 0 1 3 0v8.5a6 6 0 0 1 -6 6h-2h.208a6 6 0 0 1 -5.012 -2.7l-.196 -.3c-.312 -.479 -1.407 -2.388 -3.286 -5.728a1.5 1.5 0 0 1 .536 -2.022a1.867 1.867 0 0 1 2.28 .28l1.47 1.47',
  'ripple-mode': 'M3 8h6v8h-6zM9 8h6v8h-6zM15 8h6v8h-6z',
  layers: 'M12 4l-8 4l8 4l8 -4l-8 -4M4 12l8 4l8 -4M4 16l8 4l8 -4',
  history: 'M12 8v4l2 2M3.05 11a9 9 0 1 1 .5 4m-.5 5v-5h5',
  mixer: 'M6 4v16M12 4v16M18 4v16M4 14h4M10 8h4M16 16h4',
  rotate: 'M19.95 11a8 8 0 1 0 -.5 4m.5 5v-5h-5',
  align: 'M4 4v16M8 7h12v4h-12zM8 13h8v4h-8z',
  plusbox: 'M4 4h16v16h-16zM12 8v8M8 12h8',
  shape: 'M4 4h7v7h-7zM17.5 7.5m-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M4 20l3.5 -6l3.5 6z',
  arrow: 'M5 19l14 -14M19 5h-6M19 5v6',
  tag: 'M3 8a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3zM7 10h10M7 14h6',
  wand: 'M6 21l15 -15l-3 -3l-15 15zM15 6l3 3M9 3a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2M19 13a2 2 0 0 0 2 2a2 2 0 0 0 -2 2a2 2 0 0 0 -2 -2a2 2 0 0 0 2 -2',
  solo: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0 -18M12 8v8',
  // 1.3
  circle: 'M12 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0 -16 0',
  palette: 'M12 21a9 9 0 0 1 0 -18c4.97 0 9 3.582 9 8c0 1.06 -.474 2.078 -1.318 2.828c-.844 .75 -1.989 1.172 -3.182 1.172h-2.5a2 2 0 0 0 -1 3.75a1.3 1.3 0 0 1 -1 2.25M7.5 10.5m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M12 7.5m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M16.5 10.5m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0',
  dropper: 'M11 7l6 6M4 16l11.7 -11.7a1 1 0 0 1 1.4 0l2.6 2.6a1 1 0 0 1 0 1.4l-11.7 11.7h-4v-4z',
};
const icon = (name, cls = '') =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" class="${cls}"><path d="${ICON[name] || ''}"/></svg>`;
function paintIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    if (el.dataset.painted) return;
    el.dataset.painted = '1';
    el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
  });
}
paintIcons();

// الباقة: الميزات المفتوحة لهذا المشترك (بنسخة التطوير أو بدون اشتراك مفروض: الكل)
const PLAN = { enforced: false, tier: 'pro', features: null };
const FEATURE_LABEL = {
  advanced: 'التعديل المتقدم للعناصر', captions: 'الترجمة التلقائية', effects: 'المؤثرات وقوالب النصوص', keyframes: 'الكيفريمات',
  mixer: 'الخلاط وخفض الموسيقى', export4k: 'تصدير 4K', queue: 'طابور التصدير', publish: 'حزمة النشر', shorts: 'صانع الشورتس', channels: 'أكثر من قناة',
};
const feat = (f) => !PLAN.enforced || !PLAN.features || PLAN.features.includes(f);
// إذا الميزة مقفولة: نوضح للمستخدم شلون يفتحها ونرجع false
function needPro(f) {
  if (feat(f)) return true;
  const d = $('#dlg-pro');
  $('#pro-name').textContent = FEATURE_LABEL[f] || f;
  $('#pro-contact').textContent = '';
  ts.licenseInfo().then((i) => ($('#pro-contact').textContent = (i && i.contact) || '')).catch(() => {});
  if (!d.open) d.showModal();
  return false;
}
// إحصائيات: كم مرة تُستعمل كل ميزة (تنرسل ويه التحقق الدوري إذا المستخدم موافق)
const T = (name) => {
  try {
    ts.track(name);
  } catch {}
};
// لوحة بمكان ميزة مقفولة
const proPanel = (f) =>
  `<div class="pro-panel"><div class="pro-badge">PRO</div><b>${esc(FEATURE_LABEL[f] || f)}</b><p>متوفرة بالباقة الاحترافية.</p><button type="button" class="small-btn pro-more" data-pro="${f}">شلون أفتحها؟</button></div>`;
document.addEventListener('click', (e) => {
  const b = e.target.closest('.pro-more');
  if (b) needPro(b.dataset.pro);
});
// أخطاء الواجهة تنرسل للعملية الرئيسية (هي تقرر: تسأل المستخدم أو ترسل أو تتجاهل)
function reportUiError(message, stack) {
  if (!message || /ResizeObserver loop|license_required|feature_locked/.test(message)) return;
  try {
    ts.reportError({ kind: 'ui', message: String(message).slice(0, 500), stack: String(stack || '').slice(0, 4000), ctx: `view:${typeof S !== 'undefined' && S ? S.view : ''}` });
  } catch {}
}
window.addEventListener('error', (e) => reportUiError(e.message, e.error && e.error.stack));
window.addEventListener('unhandledrejection', (e) => reportUiError(e.reason && (e.reason.message || String(e.reason)), e.reason && e.reason.stack));
// عدد الأيام بالعربي الصحيح: يوم واحد، يومين، 3 أيام، 11 يوم
const daysAr = (n) => (n === 1 ? 'يوم واحد' : n === 2 ? 'يومين' : n >= 3 && n <= 10 ? `${n} أيام` : `${n} يوم`);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const show = (el, on) => el && el.classList.toggle('hidden', !on);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clone = (o) => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(16).slice(2, 10);
function fmtSec(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
// تايمكود مثل برامج المونتاج: د:ث:فريم
function fmtTC(frame, fps) {
  fps = fps || 30;
  const f = Math.max(0, Math.round(frame || 0));
  const s = Math.floor(f / fps);
  const p2 = (n) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return `${h ? p2(h) + ':' : ''}${p2(Math.floor((s % 3600) / 60))}:${p2(s % 60)}:${p2(f % fps)}`;
}
const secs = (frames, fps) => ((frames || 0) / (fps || 30)).toFixed(2);
function fmtK(n) {
  n = n || 0;
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
  return String(n);
}
function fileUrl(p) {
  if (!p) return '';
  const parts = p.replace(/\\/g, '/').split('/');
  return 'file:///' + parts.map((s, i) => (i === 0 ? s : encodeURIComponent(s))).join('/');
}
function md(text) {
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const out = [];
  let list = false;
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trimEnd();
    const li = line.match(/^\s*[-*•]\s+(.*)/);
    if (li) {
      if (!list) out.push('<ul>');
      list = true;
      out.push(`<li>${inline(li[1])}</li>`);
      continue;
    }
    if (list) out.push('</ul>'), (list = false);
    const h = line.match(/^#{1,4}\s+(.*)/);
    if (h) out.push(`<h3>${inline(h[1])}</h3>`);
    else if (/^\|.*\|$/.test(line)) {
      if (!/[^\s|:-]/.test(line)) continue;
      out.push(`<div class="tr">${line.split('|').slice(1, -1).map((c) => `<span>${inline(c.trim())}</span>`).join('')}</div>`);
    } else if (line.trim()) out.push(`<div>${inline(line)}</div>`);
  }
  if (list) out.push('</ul>');
  return out.join('');
}
let toastTimer = null;
function toast(text, bad = false) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.toggle('bad', bad);
  show(t, true);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => show(t, false), 4800);
}
function needEdl() {
  if (typeof E !== 'undefined' && E.edl) return true;
  if (!S.ep) toast('افتح حلقة أول', true);
  else if (S.ep.mode === 'studio') toast('المونتاج يشتغل أول ما Claude يسجّل الفيلم بمحرك القناة. اكتب له «كمّل»، وتابع تبويب «التقدم».', true);
  else toast('المعاينة لسه تتحضّر. انتظر ثواني وجرب مرة ثانية.', true);
  return false;
}
const typing = () => {
  const a = document.activeElement;
  return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable);
};
function tip(text, x, y) {
  const t = $('#drag-tip');
  if (!text) return show(t, false);
  t.textContent = text;
  t.style.left = `${x + 14}px`;
  t.style.top = `${y - 30}px`;
  show(t, true);
}

// قيمة متغيّر CSS من الثيم الحالي (للرسم على canvas)
const cssCache = new Map();
function cssVar(name, fallback) {
  if (cssCache.has(name)) return cssCache.get(name);
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  cssCache.set(name, v);
  return v;
}
// سؤال نصي بنافذة (prompt ما يشتغل بـ Electron)
function askText(title, value = '', placeholder = '') {
  return new Promise((resolve) => {
    const d = $('#dlg-ask');
    $('#ask-title').textContent = title;
    const input = $('#ask-input');
    input.value = value;
    input.placeholder = placeholder;
    const done = (v) => {
      d.close();
      $('#ask-ok').onclick = $('#ask-cancel').onclick = input.onkeydown = null;
      resolve(v);
    };
    $('#ask-ok').onclick = () => done(input.value);
    $('#ask-cancel').onclick = () => done(null);
    input.onkeydown = (e) => {
      if (e.key === 'Enter') e.preventDefault(), done(input.value);
      if (e.key === 'Escape') e.preventDefault(), done(null);
    };
    d.showModal();
    input.select();
  });
}

// القائمة المنبثقة
function openMenu(x, y, items) {
  const m = $('#ctx-menu');
  m.innerHTML = items
    .map((it, i) => (it === '-' ? '<hr />' : `<button data-i="${i}" ${it.disabled ? 'disabled' : ''}>${it.icon ? icon(it.icon) : '<span class="ic"></span>'}<span>${esc(it.label)}</span>${it.key ? `<span class="k">${it.key}</span>` : ''}</button>`))
    .join('');
  show(m, true);
  const r = m.getBoundingClientRect();
  m.style.left = `${clamp(x, 6, window.innerWidth - r.width - 6)}px`;
  m.style.top = `${clamp(y, 6, window.innerHeight - r.height - 6)}px`;
  m.querySelectorAll('button').forEach((b) => (b.onclick = () => (show(m, false), items[+b.dataset.i].fn())));
}
window.addEventListener('pointerdown', (e) => !e.target.closest('#ctx-menu') && show($('#ctx-menu'), false));

// الحالة العامة
const S = {
  settings: null, channel: null, mode: 'standalone', auth: null, engineInstalled: false,
  view: 'home', ep: null, claudeState: 'idle', usage: null, rendering: false,
  manifest: null, progress: '', target: null, awaitingApply: false,
};
const P = { ready: false, fps: 30, width: 1920, height: 1080, duration: 0, frame: 0, playing: false, lastFrame: 0, url: null, muted: false };
