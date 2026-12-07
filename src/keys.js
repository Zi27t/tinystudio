// TinyStudio 0.5: الأوامر والاختصارات (قالب أدوبي بريمير افتراضياً، وقالب 0.4)، محرر الاختصارات، وشريط القوائم
// كل أمر ينعرّف مرة وحدة هنا، والقوائم والأزرار والمحرر كلهم ياخذون منه

const advOn = () => typeof ADV !== 'undefined' && ADV.on;
// نص محدد بالماوس برّه التايملاين (رسائل Claude، التقدم، المساعدة)
function textSelected() {
  const s = window.getSelection();
  if (!s || s.isCollapsed || !String(s).trim()) return false;
  const n = s.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement);
  return !!n && !n.closest('.timeline, #tracks');
}
const elFocus = () => advOn() && E.elSel;
function fileSave() {
  if (!needEdl()) return;
  clearTimeout(saveTimer);
  ts.saveEdl(E.edl).then(() => (setSaveState('محفوظ'), toast('انحفظ المونتاج')));
}
function arrow(dx, dy, frames) {
  if (elFocus()) return nudgeElement(dx, dy);
  if (frames) seek(P.frame + frames);
}
function delAction(ripple) {
  if (E.elSel) return toggleElementHidden();
  if (E.trSel) return edit(() => (E.edl.transitions = E.edl.transitions.filter((t) => t.id !== E.trSel)), 'حذف انتقال'), (E.trSel = null), renderInspector();
  deleteSelected(ripple);
}
function escapeAction() {
  if (document.querySelector('.menubar .mb.open')) return closeMenus();
  if (E.elSel) return selectElement(null);
  if (advOn()) return exitAdvanced();
  selectOnly(null);
  setTarget(null);
  setTool('select');
  renderInspector();
}

// [id, المجموعة, الاسم, التنفيذ, أدوبي, 0.4]
const A = (id, g, label, run, adobe = [], legacy) => ({ id, g, label, run, adobe, legacy: legacy === undefined ? adobe : legacy });
const ACTIONS = [
  // ملف
  A('save', 'file', 'حفظ', fileSave, ['Ctrl+S']),
  A('import', 'file', 'استيراد وسائط…', () => $('#btn-import').click(), ['Ctrl+I']),
  A('export', 'file', 'تصدير…', () => openExportDialog(), ['Ctrl+M'], ['Ctrl+E', 'Ctrl+M']),
  A('exportFrame', 'file', 'تصدير الفريم الحالي (PNG)…', () => openExportDialog('png'), ['Ctrl+Shift+E']),
  A('backups', 'file', 'النسخ الاحتياطية…', () => openBackups(), []),
  A('exportEpisode', 'file', 'تصدير الحلقة كملف…', () => exportEpisodeFile(), []),
  A('importEpisode', 'file', 'استيراد حلقة…', () => importEpisodeFile(), []),
  A('queue', 'file', 'طابور التصدير…', () => openQueue(), []),
  A('autoprod', 'file', 'طابور الإنتاج (Claude يبني بالليل)…', () => openAutoprod(), []),
  A('publish', 'file', 'حزمة النشر…', () => typeof openPublish === 'function' && openPublish(), []),
  A('shorts', 'file', 'صانع الشورتس…', () => typeof openShorts === 'function' && openShorts(), []),
  A('shortcuts', 'file', 'اختصارات الكيبورد…', () => openKeyEditor(), ['Ctrl+Alt+K']),
  A('settings', 'file', 'الإعدادات…', () => openSettings(), ['Ctrl+,']),
  A('newChannel', 'file', 'قناة جديدة…', () => openNewChannel(), []),
  A('welcome', 'file', 'معالج البداية…', () => openWelcome(0), []),
  A('environment', 'file', 'البيئة (البرامج المطلوبة)…', () => openSettings('env'), []),
  A('about', 'file', 'حول TinyStudio…', () => openAbout(), []),
  A('help', 'file', 'مركز المساعدة…', () => openHelp(), ['F1']),
  A('tour', 'file', 'الجولة التعريفية', () => startTour(), []),
  A('whatsnew', 'file', 'شنو الجديد بـ 1.0', () => openWhatsNew(), []),
  A('updates', 'file', 'التحقق من التحديثات…', () => openSettings('updates'), []),
  A('terms', 'file', 'شروط الاستخدام', () => openHelp('terms'), []),
  A('privacy', 'file', 'سياسة الخصوصية', () => openHelp('privacy'), []),
  // تعديل
  A('undo', 'edit', 'تراجع', () => undo(), ['Ctrl+Z']),
  A('redo', 'edit', 'إعادة', () => redo(), ['Ctrl+Shift+Z', 'Ctrl+Y']),
  A('cut', 'edit', 'قص', () => (elFocus() ? (copyElement(), toggleElementHidden()) : cutSelected()), ['Ctrl+X']),
  A('copy', 'edit', 'نسخ', () => (elFocus() ? copyElement() : copySelected()), ['Ctrl+C']),
  A('paste', 'edit', 'لصق', () => (advOn() && ADV.clip ? pasteElement() : paste()), ['Ctrl+V']),
  A('pasteInsert', 'edit', 'لصق مع إزاحة (Insert)', () => pasteInsert(), ['Ctrl+Shift+V']),
  A('pasteAttrs', 'edit', 'لصق الخصائص', () => (elFocus() ? pasteElementAttrs() : pasteAttributes()), ['Ctrl+Alt+V']),
  A('delete', 'edit', 'حذف', () => delAction(false), ['Delete', 'Backspace']),
  A('rippleDelete', 'edit', 'حذف وسد الفراغ (Ripple Delete)', () => delAction(true), ['Shift+Delete', 'Shift+Backspace']),
  A('duplicate', 'edit', 'تكرار', () => (elFocus() ? duplicateElement() : duplicateSelected()), ['Ctrl+J'], ['Ctrl+D']),
  A('selectAll', 'edit', 'تحديد الكل', () => (clearSubSelection(), (E.sel = new Set(E.edl ? E.edl.clips.map((c) => c.id) : [])), renderSelection()), ['Ctrl+A']),
  A('deselectAll', 'edit', 'إلغاء التحديد', () => (selectOnly(null), selectElement(null)), ['Ctrl+Shift+A']),
  // مقطع
  A('speed', 'clip', 'السرعة والمدة…', () => openSpeedDialog(), ['Ctrl+R']),
  A('enable', 'clip', 'تفعيل / تعطيل المقطع', () => toggleEnable(), ['Shift+E']),
  A('link', 'clip', 'ربط / فك ربط الصوت', () => toggleLink(), ['Ctrl+L']),
  A('group', 'clip', 'تجميع', () => groupSelected(), ['Ctrl+G']),
  A('ungroup', 'clip', 'فك التجميع', () => ungroupSelected(), ['Ctrl+Shift+G']),
  A('nudgeL', 'clip', 'تحريك المقطع فريم لليسار', () => nudge(-1), ['Alt+Left']),
  A('nudgeR', 'clip', 'تحريك المقطع فريم لليمين', () => nudge(1), ['Alt+Right']),
  A('nudgeL5', 'clip', 'تحريك المقطع 5 فريمات لليسار', () => nudge(-5), ['Alt+Shift+Left']),
  A('nudgeR5', 'clip', 'تحريك المقطع 5 فريمات لليمين', () => nudge(5), ['Alt+Shift+Right']),
  A('moveUp', 'clip', 'نقل المقطع لمسار فوق', () => moveTrack(1), ['Alt+Up']),
  A('moveDown', 'clip', 'نقل المقطع لمسار جوه', () => moveTrack(-1), ['Alt+Down']),
  A('selectAt', 'clip', 'تحديد المقطع عند المؤشر', () => selectAtPlayhead(), ['D']),
  A('text', 'clip', 'نص جديد عند المؤشر', () => addText(), ['T']),
  // تسلسل
  A('addEdit', 'seq', 'قص عند المؤشر (Add Edit)', () => addEdit(false), ['Ctrl+K'], ['S', 'B', 'Ctrl+K']),
  A('addEditAll', 'seq', 'قص بكل المسارات', () => addEdit(true), ['Ctrl+Shift+K']),
  A('trimStart', 'seq', 'قص البداية للمؤشر (Ripple Trim)', () => rippleTrimToPlayhead('start'), ['Q']),
  A('trimEnd', 'seq', 'قص النهاية للمؤشر (Ripple Trim)', () => rippleTrimToPlayhead('end'), ['W']),
  A('extend', 'seq', 'مد الحافة للمؤشر (Extend Edit)', () => extendEdit(), ['E'], []),
  A('lift', 'seq', 'Lift: شيل المدى وخلّي فراغ', () => liftExtract(false), [';']),
  A('extract', 'seq', 'Extract: شيل المدى وسد الفراغ', () => liftExtract(true), ["'"]),
  A('transition', 'seq', 'انتقال صورة افتراضي', () => transitionAtPlayhead('dissolve'), ['Ctrl+D'], ['Ctrl+T']),
  A('audioTransition', 'seq', 'انتقال صوت (Crossfade)', () => audioCrossfade(), ['Ctrl+Shift+D']),
  A('bothTransition', 'seq', 'انتقال صورة وصوت', () => (transitionAtPlayhead('dissolve'), audioCrossfade()), ['Shift+D']),
  A('snap', 'seq', 'المغناطيس (التقاط الحواف)', () => $('#tg-snap').click(), ['S'], ['N']),
  A('rippleMode', 'seq', 'المسار الرئيسي بدون فراغات', () => $('#tg-ripple').click(), []),
  A('zoomIn', 'seq', 'تكبير التايملاين', () => setZoom(E.ppf * 1.5), ['=', 'Shift+='], ['=', 'Shift+=']),
  A('zoomOut', 'seq', 'تصغير التايملاين', () => setZoom(E.ppf / 1.5), ['-']),
  A('zoomFit', 'seq', 'ملاءمة التسلسل', () => fitTimeline(), ['\\'], ['Shift+Z', '\\']),
  // علامات
  A('addMarker', 'mark', 'علامة', () => addMarker(), ['M']),
  A('nextMarker', 'mark', 'العلامة التالية', () => gotoMarker(1), ['Shift+M']),
  A('prevMarker', 'mark', 'العلامة السابقة', () => gotoMarker(-1), ['Ctrl+Shift+M']),
  A('markIn', 'mark', 'نقطة البداية (In)', () => setIn(), ['I']),
  A('markOut', 'mark', 'نقطة النهاية (Out)', () => setOut(), ['O']),
  A('markClip', 'mark', 'In/Out حول المقطع', () => markClip(), ['X']),
  A('clearIO', 'mark', 'مسح In و Out', () => clearIO(), ['Ctrl+Shift+X']),
  A('clearIn', 'mark', 'مسح In', () => clearIO('i'), ['Ctrl+Shift+I']),
  A('clearOut', 'mark', 'مسح Out', () => clearIO('o'), ['Ctrl+Shift+O']),
  A('goIn', 'mark', 'روح للـ In', () => io().i != null && seek(io().i), ['Shift+I']),
  A('goOut', 'mark', 'روح للـ Out', () => io().o != null && seek(io().o - 1), ['Shift+O']),
  // تشغيل
  A('play', 'play', 'تشغيل / إيقاف', () => (SH.rate ? shuttleStop() : cmd('toggle')), ['Space']),
  A('shuttleL', 'play', 'تشغيل لگدام (كرر للتسريع)', () => shuttle(1), ['L']),
  A('shuttleK', 'play', 'وقوف', () => ((SH.k = true), shuttleStop()), ['K']),
  A('shuttleJ', 'play', 'تشغيل لورا (كرر للتسريع)', () => shuttle(-1), ['J']),
  A('frameBack', 'play', 'فريم لورا', () => arrow(-1, 0, -1), ['Left']),
  A('frameFwd', 'play', 'فريم لگدام', () => arrow(1, 0, 1), ['Right']),
  A('back5', 'play', '5 فريمات لورا', () => arrow(-10, 0, -5), ['Shift+Left'], []),
  A('fwd5', 'play', '5 فريمات لگدام', () => arrow(10, 0, 5), ['Shift+Right'], []),
  A('backSec', 'play', 'ثانية لورا', () => seek(P.frame - P.fps), [], ['Shift+Left']),
  A('fwdSec', 'play', 'ثانية لگدام', () => seek(P.frame + P.fps), [], ['Shift+Right']),
  A('prevEdit', 'play', 'القطع السابق', () => (elFocus() ? nudgeElement(0, -1) : gotoEdit(-1)), ['Up']),
  A('nextEdit', 'play', 'القطع التالي', () => (elFocus() ? nudgeElement(0, 1) : gotoEdit(1)), ['Down']),
  A('elUp10', 'play', 'تحريك العنصر 10 لفوق', () => elFocus() && nudgeElement(0, -10), ['Shift+Up']),
  A('elDown10', 'play', 'تحريك العنصر 10 لجوه', () => elFocus() && nudgeElement(0, 10), ['Shift+Down']),
  A('home', 'play', 'بداية الحلقة', () => seek(0), ['Home']),
  A('end', 'play', 'نهاية الحلقة', () => seek(edlEnd() - 1), ['End']),
  // أدوات
  A('tSelect', 'tool', 'أداة التحديد', () => setTool('select'), ['V']),
  A('tTrack', 'tool', 'تحديد المسار للأمام', () => setTool('track'), ['A']),
  A('tRipple', 'tool', 'أداة Ripple', () => setTool('ripple'), ['B'], []),
  A('tRoll', 'tool', 'أداة Rolling', () => setTool('roll'), ['N'], []),
  A('tRate', 'tool', 'أداة Rate Stretch', () => setTool('rate'), ['R']),
  A('tSlip', 'tool', 'أداة Slip', () => setTool('slip'), ['Y']),
  A('tSlide', 'tool', 'أداة Slide', () => setTool('slide'), ['U']),
  A('tRazor', 'tool', 'الشفرة', () => setTool('razor'), ['C']),
  A('tPen', 'tool', 'القلم', () => setTool('pen'), ['P']),
  A('tHand', 'tool', 'اليد', () => setTool('hand'), ['H']),
  A('tZoom', 'tool', 'الزوم', () => setTool('zoom'), ['Z']),
  // عرض ونافذة
  A('advanced', 'view', 'وضع التعديل المتقدم للعناصر', () => toggleAdvanced(), ['Tab'], ['E', 'Tab']),
  A('maximize', 'view', 'تكبير اللوحة الي تحت الماوس', () => toggleMaximize(), ['`']),
  A('safe', 'view', 'هوامش الأمان', () => $('#btn-safe').click(), []),
  A('ws1', 'view', 'مساحة العمل: مونتاج', () => setWorkspace('edit'), ['Alt+Shift+1']),
  A('ws2', 'view', 'مساحة العمل: عناصر', () => setWorkspace('elements'), ['Alt+Shift+2']),
  A('ws3', 'view', 'مساحة العمل: ألوان ومؤثرات', () => setWorkspace('color'), ['Alt+Shift+3']),
  A('ws4', 'view', 'مساحة العمل: صوت', () => setWorkspace('audio'), ['Alt+Shift+4']),
  A('ws5', 'view', 'مساحة العمل: Claude', () => setWorkspace('claude'), ['Alt+Shift+5']),
  A('escape', 'view', 'إلغاء / خروج', escapeAction, ['Escape']),
];
const GROUPS = { file: 'ملف', edit: 'تعديل', clip: 'مقطع', seq: 'تسلسل', mark: 'علامات', play: 'تشغيل وتنقل', tool: 'أدوات', view: 'عرض ونافذة' };
const ACT = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));

// ---------- الخريطة الفعلية ----------
const KM = { preset: 'adobe', custom: {} };
try {
  Object.assign(KM, JSON.parse(localStorage.getItem('ts5-keymap') || '{}'));
} catch {}
const saveKM = () => localStorage.setItem('ts5-keymap', JSON.stringify(KM));
const keysFor = (id) => (KM.custom[id] ? KM.custom[id] : (ACT[id] && ACT[id][KM.preset === 'legacy' ? 'legacy' : 'adobe']) || []);
function keyOf(id) {
  const k = keysFor(id)[0];
  return k ? prettyKey(k) : '';
}
const prettyKey = (k) => k.replace('Left', '←').replace('Right', '→').replace('Up', '↑').replace('Down', '↓');
let comboMap = null;
function buildComboMap() {
  comboMap = new Map();
  for (const a of ACTIONS) for (const k of keysFor(a.id)) if (!comboMap.has(k)) comboMap.set(k, a);
}
buildComboMap();

const CODE_NAMES = {
  Space: 'Space', Enter: 'Enter', NumpadEnter: 'Enter', Escape: 'Escape', Tab: 'Tab', Delete: 'Delete', Backspace: 'Backspace', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
  ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', Equal: '=', NumpadAdd: '=', Minus: '-', NumpadSubtract: '-', Backslash: '\\', IntlBackslash: '\\', Backquote: '`',
  Semicolon: ';', Quote: "'", Comma: ',', Period: '.', BracketLeft: '[', BracketRight: ']', Slash: '/',
};
function comboOf(e) {
  let k = CODE_NAMES[e.code];
  if (!k && /^Key[A-Z]$/.test(e.code)) k = e.code.slice(3);
  if (!k && /^Digit\d$/.test(e.code)) k = e.code.slice(5);
  if (!k && /^Numpad\d$/.test(e.code)) k = e.code.slice(6);
  if (!k && /^F\d+$/.test(e.code)) k = e.code;
  if (!k) return null;
  return `${e.ctrlKey || e.metaKey ? 'Ctrl+' : ''}${e.altKey ? 'Alt+' : ''}${e.shiftKey ? 'Shift+' : ''}${k}`;
}

window.addEventListener('keydown', (e) => {
  if (KE.rec) return;
  if (S.view !== 'studio' || typing() || document.querySelector('dialog[open]')) return;
  const combo = comboOf(e);
  if (!combo) return;
  if (/^Ctrl\+(C|X|A|Insert)$/.test(combo) && textSelected()) return;
  const a = comboMap.get(combo);
  if (!a) return;
  e.preventDefault();
  if (e.repeat && !/^(frame|back|fwd|nudge|el|prev|next|zoom|undo|redo)/.test(a.id)) return;
  try {
    a.run(e);
  } catch (err) {
    console.error(err);
    toast(`ما اشتغل الأمر: ${a.label}`, true);
  }
});

// ---------- محرر الاختصارات ----------
const KE = { rec: null };
function openKeyEditor() {
  $('#ke-preset').value = KM.preset;
  $('#ke-search').value = '';
  renderKeyEditor();
  $('#dlg-keys').showModal();
}
function renderKeyEditor() {
  const q = $('#ke-search').value.trim().toLowerCase();
  const used = new Map();
  for (const a of ACTIONS) for (const k of keysFor(a.id)) used.set(k, (used.get(k) || 0) + 1);
  let html = '';
  for (const [g, gname] of Object.entries(GROUPS)) {
    const list = ACTIONS.filter((a) => a.g === g && (!q || a.label.toLowerCase().includes(q) || keysFor(a.id).some((k) => k.toLowerCase().includes(q))));
    if (!list.length) continue;
    html += `<div class="ke-group">${gname}</div>`;
    html += list
      .map((a) => {
        const ks = keysFor(a.id);
        const chips = ks.map((k) => `<span class="ke-chip ${used.get(k) > 1 ? 'clash' : ''}" title="${used.get(k) > 1 ? 'نفس الاختصار لأمر ثاني' : 'اضغط لحذفه'}" data-del="${esc(a.id)}|${esc(k)}">${esc(prettyKey(k))}<i>×</i></span>`).join('');
        const rec = KE.rec === a.id ? '<span class="ke-rec">اضغط الاختصار الجديد… (Esc إلغاء)</span>' : '';
        return `<div class="ke-row ${KM.custom[a.id] ? 'mod' : ''}"><span class="ke-label">${esc(a.label)}</span><span class="ke-keys" dir="ltr">${chips}${rec}</span><button class="icon-btn sm" data-add="${a.id}" title="إضافة اختصار">+</button><button class="icon-btn sm" data-reset="${a.id}" title="رجّع الافتراضي" ${KM.custom[a.id] ? '' : 'disabled'}>↺</button></div>`;
      })
      .join('');
  }
  $('#ke-list').innerHTML = html || '<div class="muted small" style="padding:20px">ما في نتائج</div>';
}
$('#ke-search').oninput = renderKeyEditor;
$('#ke-preset').onchange = () => {
  KM.preset = $('#ke-preset').value;
  KM.custom = {};
  saveKM();
  buildComboMap();
  renderKeyEditor();
  refreshShortcutLabels();
  toast(KM.preset === 'legacy' ? 'رجعت اختصارات TinyStudio 0.4' : 'اختصارات أدوبي بريمير');
};
$('#ke-list').addEventListener('click', (e) => {
  const add = e.target.closest('[data-add]');
  if (add) {
    KE.rec = add.dataset.add;
    return renderKeyEditor();
  }
  const reset = e.target.closest('[data-reset]');
  if (reset) {
    delete KM.custom[reset.dataset.reset];
    saveKM();
    buildComboMap();
    refreshShortcutLabels();
    return renderKeyEditor();
  }
  const del = e.target.closest('[data-del]');
  if (del) {
    const [id, k] = del.dataset.del.split('|');
    KM.custom[id] = keysFor(id).filter((x) => x !== k);
    saveKM();
    buildComboMap();
    refreshShortcutLabels();
    renderKeyEditor();
  }
});
window.addEventListener(
  'keydown',
  (e) => {
    if (!KE.rec) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.code === 'Escape') {
      KE.rec = null;
      return renderKeyEditor();
    }
    if (['ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight'].includes(e.code)) return;
    const combo = comboOf(e);
    if (!combo) return;
    const id = KE.rec;
    KE.rec = null;
    // الاختصار ينشال من أي أمر ثاني
    for (const a of ACTIONS) if (a.id !== id && keysFor(a.id).includes(combo)) KM.custom[a.id] = keysFor(a.id).filter((x) => x !== combo);
    KM.custom[id] = [...new Set([...keysFor(id), combo])];
    saveKM();
    buildComboMap();
    refreshShortcutLabels();
    renderKeyEditor();
  },
  true,
);
$('#ke-close').onclick = () => ((KE.rec = null), $('#dlg-keys').close());
$('#ke-reset-all').onclick = () => {
  KM.custom = {};
  saveKM();
  buildComboMap();
  refreshShortcutLabels();
  renderKeyEditor();
};

// تلميحات الأزرار تاخذ الاختصار من الخريطة
function refreshShortcutLabels() {
  $$('[data-act-id]').forEach((el) => {
    const a = ACT[el.dataset.actId];
    if (!a) return;
    const k = keyOf(a.id);
    el.title = k ? `${a.label} (${k})` : a.label;
  });
  renderMenuBar();
}

// ---------- شريط القوائم ----------
const MENUS = [
  ['ملف', ['save', 'import', '-', 'export', 'exportFrame', 'queue', 'autoprod', '-', 'publish', 'shorts', '-', 'exportEpisode', 'importEpisode', 'backups', '-', 'newChannel', 'welcome', 'environment', '-', 'shortcuts', 'settings']],
  ['تعديل', ['undo', 'redo', '-', 'cut', 'copy', 'paste', 'pasteInsert', 'pasteAttrs', '-', 'delete', 'rippleDelete', 'duplicate', '-', 'selectAll', 'deselectAll']],
  ['مقطع', ['speed', 'enable', '-', 'link', 'group', 'ungroup', '-', 'nudgeL', 'nudgeR', 'moveUp', 'moveDown', '-', 'selectAt', 'text', { label: 'خفض الموسيقى تحت الصوت', run: () => autoDuck() }, { label: 'حفظ النص كقالب', run: () => saveTextTemplate() }]],
  ['تسلسل', ['addEdit', 'addEditAll', 'trimStart', 'trimEnd', 'extend', '-', 'lift', 'extract', '-', 'transition', 'audioTransition', 'bothTransition', '-', 'snap', 'rippleMode', '-', 'zoomIn', 'zoomOut', 'zoomFit', '-', { label: 'ترجمة تلقائية من الصوت…', run: () => openCaptions() }]],
  ['علامات', ['markIn', 'markOut', 'markClip', 'goIn', 'goOut', 'clearIn', 'clearOut', 'clearIO', '-', 'addMarker', 'nextMarker', 'prevMarker']],
  ['أدوات', ['tSelect', 'tTrack', 'tRipple', 'tRoll', 'tRate', 'tSlip', 'tSlide', 'tRazor', 'tPen', 'tHand', 'tZoom']],
  ['مساعدة', ['help', 'tour', 'whatsnew', '-', 'shortcuts', 'updates', '-', 'terms', 'privacy', '-', 'about']],
  ['عرض', ['advanced', 'safe', 'maximize', '-', 'ws1', 'ws2', 'ws3', 'ws4', 'ws5', '-', { label: 'الثيم: أسود', run: () => setTheme('black') }, { label: 'الثيم: رصاصي', run: () => setTheme('gray') }, { label: 'الثيم: أبيض', run: () => setTheme('white') }]],
];
function closeMenus() {
  $$('.menubar .mb.open').forEach((b) => b.classList.remove('open'));
  show($('#mb-drop'), false);
}
function openMenuBar(btn) {
  const i = +btn.dataset.m;
  const [, items] = MENUS[i];
  closeMenus();
  btn.classList.add('open');
  const drop = $('#mb-drop');
  const studio = S.view === 'studio' && E.edl;
  drop.innerHTML = items
    .map((it, j) => {
      if (it === '-') return '<hr />';
      const a = typeof it === 'string' ? ACT[it] : it;
      if (!a) return '';
      const k = typeof it === 'string' ? keyOf(it) : '';
      const off = !studio && !['shortcuts', 'settings', 'newChannel', 'welcome', 'environment', 'importEpisode', 'autoprod', 'about', 'help', 'whatsnew', 'updates', 'terms', 'privacy'].includes(a.id) && a.g !== undefined && typeof it === 'string';
      return `<button data-j="${j}" ${off ? 'disabled' : ''}><span>${esc(a.label)}</span>${k ? `<span class="k">${esc(k)}</span>` : ''}</button>`;
    })
    .join('');
  const r = btn.getBoundingClientRect();
  show(drop, true);
  const dw = drop.getBoundingClientRect().width;
  drop.style.top = `${r.bottom + 2}px`;
  drop.style.left = `${clamp(r.right - dw, 4, window.innerWidth - dw - 4)}px`;
  drop.querySelectorAll('button').forEach((b) => {
    b.onclick = () => {
      closeMenus();
      const it = items[+b.dataset.j];
      const a = typeof it === 'string' ? ACT[it] : it;
      try {
        a.run();
      } catch (err) {
        console.error(err);
      }
    };
  });
}
function renderMenuBar() {
  const bar = $('#menubar');
  if (!bar) return;
  bar.innerHTML = MENUS.map(([name], i) => `<button class="mb" data-m="${i}">${name}</button>`).join('');
}
$('#menubar').addEventListener('click', (e) => {
  const b = e.target.closest('.mb');
  if (!b) return;
  if (b.classList.contains('open')) return closeMenus();
  openMenuBar(b);
});
$('#menubar').addEventListener('pointerover', (e) => {
  const b = e.target.closest('.mb');
  if (b && document.querySelector('.menubar .mb.open') && !b.classList.contains('open')) openMenuBar(b);
});
window.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#menubar') && !e.target.closest('#mb-drop')) closeMenus();
});
renderMenuBar();
refreshShortcutLabels();
