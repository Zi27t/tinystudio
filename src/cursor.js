// TinyStudio 1.1: مؤشر الماوس: عادي (مال ويندوز)، أو مثل ماك: سهم ماك، ومؤشر كتابة ماك،
// وتمييز ناعم ينزلق بين الأزرار وأنت تمرر عليها (مثل الآيباد والماك)
const CURSORS = { normal: 'عادي (ويندوز)', mac: 'مثل ماك (تفاعلي)' };
function setCursorStyle(name) {
  if (!CURSORS[name]) name = 'normal';
  document.documentElement.dataset.cursor = name;
  localStorage.setItem('ts-cursor', name);
  ts.setSettings({ cursor: name }).catch(() => {});
  if (name !== 'mac') haloHide();
  markCursorPick();
  T(`cursor_${name}`);
}
function markCursorPick() {
  const cur = document.documentElement.dataset.cursor || 'normal';
  $$('#st-cursor [data-cursor]').forEach((b) => b.classList.toggle('on', b.dataset.cursor === cur));
}
$('#st-cursor').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cursor]');
  if (b) setCursorStyle(b.dataset.cursor), toast(`المؤشر: ${CURSORS[b.dataset.cursor]}`);
});
new MutationObserver(() => $('#dlg-settings').open && markCursorPick()).observe($('#dlg-settings'), { attributes: true, attributeFilter: ['open'] });

// ---------- التمييز التفاعلي ----------
const HALO_SEL = 'button:not(:disabled), select, summary, .ptab, .tool, .mb, .page-tab, .snd, .eitem, .mitem, .sitem, .hb, a[href], [data-act-id]';
const halo = document.createElement('div');
halo.id = 'cursor-halo';
document.body.appendChild(halo);
let haloOn = null;
const haloActive = () => document.documentElement.dataset.cursor === 'mac' && document.documentElement.dataset.eco !== '1';
function haloHide() {
  haloOn = null;
  halo.classList.remove('on', 'down');
}
function haloPlace(t) {
  const r = t.getBoundingClientRect();
  // العناصر الكبيرة (بطاقات، قوائم كاملة) ما تحتاج تمييز
  if (!r.width || !r.height || r.width > 360 || r.height > 90) return haloHide();
  // داخل نافذة مفتوحة: التمييز لازم يكون داخلها حتى يطلع فوقها
  const host = t.closest('dialog[open]') || document.body;
  const fresh = !halo.classList.contains('on') || halo.parentElement !== host;
  if (halo.parentElement !== host) host.appendChild(halo);
  const pad = r.height < 26 ? 3 : 2;
  const br = parseFloat(getComputedStyle(t).borderTopLeftRadius) || 6;
  // أول ظهور: بمكانه مباشرة، وبعدها ينزلق من زر لزر
  halo.classList.toggle('jump', fresh);
  Object.assign(halo.style, { transform: `translate(${r.left - pad}px, ${r.top - pad}px)`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px`, borderRadius: `${Math.min(br + pad, (r.height + pad * 2) / 2)}px` });
  halo.classList.add('on');
  if (fresh) requestAnimationFrame(() => halo.classList.remove('jump'));
  haloOn = t;
}
document.addEventListener(
  'pointerover',
  (e) => {
    if (!haloActive() || e.pointerType === 'touch') return haloOn && haloHide();
    const t = e.target.closest && e.target.closest(HALO_SEL);
    if (t === haloOn) return;
    if (!t) return haloHide();
    haloPlace(t);
  },
  true,
);
document.addEventListener('pointerdown', () => haloOn && halo.classList.add('down'), true);
document.addEventListener('pointerup', () => halo.classList.remove('down'), true);
document.addEventListener('pointerleave', haloHide);
window.addEventListener('blur', haloHide);
window.addEventListener('scroll', () => haloOn && haloPlace(haloOn), true);
window.addEventListener('resize', haloHide);
// الزر انشال أو انخفى (نافذة تسكرت مثلاً)
setInterval(() => haloOn && !haloOn.isConnected && haloHide(), 500);
