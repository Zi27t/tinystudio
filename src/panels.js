// TinyStudio 0.5: المفتّش (الخصائص)، المكتبة، وتحريك المقطع من العارض مباشرة
// ---------- التبويبات ----------
const SIDE_TABS = ['inspector', 'claude', 'layers', 'history', 'mixer'];
function selectSideTab(name) {
  $$('[data-stab]').forEach((b) => b.classList.toggle('active', b.dataset.stab === name));
  SIDE_TABS.forEach((n) => show($(`#side-${n}`), n === name));
  if (name === 'claude') show($('#claude-new'), false);
  S.sideTab = name;
  if (name === 'layers' && typeof renderLayers === 'function') renderLayers();
  if (name === 'history' && typeof renderHistory === 'function') renderHistory();
  if (name === 'mixer' && typeof renderMixer === 'function') renderMixer();
}
$$('[data-stab]').forEach((b) => (b.onclick = () => selectSideTab(b.dataset.stab)));
function selectLibTab(name) {
  $$('#lib-tabs .ptab').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  ['media', 'elements', 'transitions', 'effects', 'shots', 'progress', 'audio'].forEach((n) => show($(`#lib-${n}`), n === name));
  if (name === 'audio' && typeof openSounds === 'function') openSounds();
}
$$('#lib-tabs .ptab').forEach((b) => (b.onclick = () => selectLibTab(b.dataset.tab)));

function onSelectionChanged() {
  renderInspector();
  updateXform();
}

// ---------- الكيفريمات ----------
const DEFP = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, brightness: 1, contrast: 1, saturate: 1, blur: 0 };
const ease3 = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function kfVal(keys, f, base) {
  if (!keys || !keys.length) return base;
  if (f <= keys[0].f) return keys[0].v;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1];
    const b = keys[i];
    if (f <= b.f) {
      const t = (f - a.f) / Math.max(1, b.f - a.f);
      return a.v + (b.v - a.v) * (b.e === 'linear' ? t : b.e === 'hold' ? 0 : ease3(t));
    }
  }
  return keys[keys.length - 1].v;
}
const localF = (c) => Math.round(P.frame - c.start);
const baseProp = (c, k) => ((c.props || {})[k] ?? DEFP[k]);
const getProp = (c, k) => (c.kf && c.kf[k] && c.kf[k].length ? kfVal(c.kf[k], localF(c), baseProp(c, k)) : baseProp(c, k));
const keyAt = (c, k) => (c.kf && c.kf[k] ? c.kf[k].find((x) => Math.abs(x.f - localF(c)) < 0.5) : null);
function setProp(c, k, v) {
  if (c.kf && c.kf[k] && c.kf[k].length) {
    const l = localF(c);
    const ex = keyAt(c, k);
    if (ex) ex.v = v;
    else c.kf[k].push({ f: l, v, e: 'ease' }), c.kf[k].sort((a, b) => a.f - b.f);
  } else {
    c.props = c.props || {};
    c.props[k] = v;
  }
}
function toggleKey(c, k) {
  if (!needPro('keyframes')) return;
  T('keyframes');
  const l = localF(c);
  if (l < 0 || l > c.dur) return toast('حرّك المؤشر داخل المقطع أول', true);
  edit(() => {
    c.kf = c.kf || {};
    const arr = (c.kf[k] = c.kf[k] || []);
    const i = arr.findIndex((x) => Math.abs(x.f - l) < 0.5);
    if (i >= 0) arr.splice(i, 1);
    else arr.push({ f: l, v: getProp(c, k), e: 'ease' }), arr.sort((a, b) => a.f - b.f);
    if (!arr.length) delete c.kf[k];
  });
}
function jumpKey(c, k, dir) {
  const keys = (c.kf && c.kf[k]) || [];
  const l = localF(c);
  const next = dir > 0 ? keys.find((x) => x.f > l + 0.5) : [...keys].reverse().find((x) => x.f < l - 0.5);
  if (next) seek(c.start + next.f);
}

// ---------- المفتّش ----------
const PF = {
  x: { label: 'X', unit: 'px', step: 1 },
  y: { label: 'Y', unit: 'px', step: 1 },
  scale: { label: 'الحجم', unit: '%', mul: 100, step: 1, min: 1 },
  rotation: { label: 'الدوران', unit: '°', step: 0.5 },
  opacity: { label: 'الشفافية', unit: '%', mul: 100, step: 1, min: 0, max: 100 },
  brightness: { label: 'الإضاءة', unit: '%', mul: 100, step: 1, min: 0, max: 400 },
  contrast: { label: 'التباين', unit: '%', mul: 100, step: 1, min: 0, max: 400 },
  saturate: { label: 'التشبع', unit: '%', mul: 100, step: 1, min: 0, max: 400 },
  blur: { label: 'التنعيم', unit: 'px', step: 0.5, min: 0, max: 200 },
};
const TRANS = [
  ['none', 'بدون'], ['fade', 'تلاشي'], ['zoom', 'تكبير'], ['zoomout', 'تصغير'], ['slide-left', 'انزلاق لليسار'], ['slide-right', 'انزلاق لليمين'],
  ['slide-up', 'انزلاق لفوق'], ['slide-down', 'انزلاق لتحت'], ['blur', 'ضبابية'], ['wipe', 'مسح'],
];
const TYPE_NAME = { shot: 'لقطة', text: 'نص', image: 'صورة', video: 'فيديو', solid: 'لون', audio: 'صوت' };
const TYPE_ICON = { shot: 'film', text: 'text', image: 'image', video: 'video', solid: 'square', audio: 'music' };
let FONTS = [];

function propRow(c, k) {
  const f = PF[k];
  const v = getProp(c, k) * (f.mul || 1);
  const has = c.kf && c.kf[k] && c.kf[k].length;
  const on = !!keyAt(c, k);
  return `<div class="irow" data-prop="${k}"><label class="scrub" title="اسحب لتغيير القيمة">${f.label}</label>
    <input type="number" data-f="prop:${k}" value="${Math.round(v * 100) / 100}" step="${f.step}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} />
    <span class="unit">${f.unit}</span>
    <span class="kfbox ${has ? 'has' : ''}"><button class="kfn" data-kn="-1" data-k="${k}" title="الكيفريم السابق">‹</button><button class="kf ${on ? 'on' : ''}" data-kf="${k}" title="كيفريم عند المؤشر">◆</button><button class="kfn" data-kn="1" data-k="${k}" title="الكيفريم التالي">›</button></span></div>${has ? laneHtml(c.kf[k], c.dur, localF(c), `data-clip-lane="${k}"`) : ''}`;
}
const sec = (f) => Math.round(((f || 0) / P.fps) * 100) / 100;
function numRow(label, field, value, unit, step = 0.01, extra = '') {
  return `<div class="irow"><label class="scrub">${label}</label><input type="number" data-f="${field}" value="${value}" step="${step}" ${extra} /><span class="unit">${unit}</span><span class="kfbox"></span></div>`;
}
function section(title, body, open = true) {
  return `<details class="isec" ${open ? 'open' : ''}><summary>${title}</summary><div class="isec-body">${body}</div></details>`;
}
function selectHtml(field, value, options) {
  return `<select data-f="${field}">${options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
}
function renderInspector() {
  const box = $('#inspector');
  if (!box) return;
  if (E.edl && E.trSel) return renderTransitionInspector(box);
  if (E.edl && E.elSel) return renderElementInspector(box);
  const list = selected();
  if (!E.edl) return (box.innerHTML = '<div class="ins-empty">افتح حلقة حتى تعدّل خصائصها.</div>');
  if (!list.length) {
    box.innerHTML = `<div class="ins-empty"><b>ما في مقطع محدد</b>
      <p>حدد مقطع من التايملاين حتى تعدّل توقيته وحجمه ومكانه وألوانه ونصه وصوته وانتقالاته وكيفريماته.</p>
      <div class="kbd-list">
        ${['tSelect', 'tRazor', 'addEdit', 'trimStart', 'trimEnd', 'markIn', 'markOut', 'extract', 'transition', 'advanced', 'speed', 'shortcuts'].map((id) => `<div><kbd>${esc(keyOf(id) || '—')}</kbd> ${esc(ACT[id].label.replace(/ \(.*\)/, ''))}</div>`).join('')}
      </div>
      <div class="proj-info">${P.width}×${P.height} · ${P.fps}fps · ${fmtTC(edlEnd(), P.fps)}</div></div>`;
    return;
  }
  if (list.length > 1) {
    box.innerHTML = `<div class="ins-empty"><b>${list.length} مقاطع محددة</b><p>حرّكهم سوا بالسحب، أو احذفهم، أو انسخهم.</p>
      <div class="ins-actions"><button data-act="copy">${icon('copy')}نسخ</button><button data-act="delete">${icon('trash')}حذف</button></div></div>`;
    return;
  }
  const c = list[0];
  const visual = c.type !== 'audio';
  let html = `<div class="ins-head" style="${clipColor(c)}"><span class="ins-icon">${icon(TYPE_ICON[c.type])}</span>
    <div class="ins-title"><b>${esc(clipLabel(c))}</b><span>${TYPE_NAME[c.type]} · ${esc(c.track)}</span></div>
    <button class="icon-btn sm" data-act="goto" title="روح لبدايته">${icon('skip-start')}</button><button class="icon-btn sm" data-act="delete" title="حذف">${icon('trash')}</button></div>`;
  if (c.type === 'text') {
    const s = c.style || {};
    const fonts = [['', 'افتراضي'], ...FONTS.map((f) => [f, f.replace(/^TS /, '')])];
    html += section(
      'النص',
      `<textarea data-f="text" rows="3" dir="rtl">${esc(c.text || '')}</textarea>
      <div class="igrid"><label>الخط</label>${selectHtml('style.font', s.font || '', fonts)}</div>
      <div class="igrid2"><div class="irow"><label>الحجم</label><input type="number" data-f="style.size" value="${s.size || 72}" step="1" min="8" /></div>
        <div class="irow"><label>الوزن</label>${selectHtml('style.weight', s.weight || 700, [[400, 'عادي'], [500, 'متوسط'], [600, 'شبه عريض'], [700, 'عريض'], [800, 'أعرض'], [900, 'أسود']])}</div></div>
      <div class="igrid2"><div class="irow"><label>اللون</label><input type="color" data-f="style.color" value="${s.color || '#ffffff'}" /></div>
        <div class="irow"><label>خلفية</label><input type="checkbox" data-f="style.bgOn" ${s.bg ? 'checked' : ''} /><input type="color" data-f="style.bgColor" value="${(s.bg && s.bg.startsWith('#') ? s.bg : '#000000')}" /></div></div>
      <div class="igrid2"><div class="irow"><label>حدود</label><input type="checkbox" data-f="style.strokeOn" ${s.stroke ? 'checked' : ''} /><input type="color" data-f="style.stroke" value="${s.stroke || '#000000'}" /><input type="number" class="tiny" data-f="style.strokeW" value="${s.strokeW || 3}" min="1" step="1" /></div>
        <div class="irow"><label>ظل</label><input type="checkbox" data-f="style.shadow" ${s.shadow ? 'checked' : ''} /></div></div>
      <div class="seg3"><span>أفقي</span>${['right', 'center', 'left'].map((a, i) => `<button class="${(s.align || 'center') === a ? 'on' : ''}" data-set="style.align=${a}">${['يمين', 'وسط', 'يسار'][i]}</button>`).join('')}</div>
      <div class="seg3"><span>عمودي</span>${['top', 'center', 'bottom'].map((a, i) => `<button class="${(s.valign || 'center') === a ? 'on' : ''}" data-set="style.valign=${a}">${['فوق', 'وسط', 'تحت'][i]}</button>`).join('')}</div>`,
    );
  }
  html += section(
    'التوقيت',
    numRow('البداية', 'start', sec(c.start), 'ث') +
      numRow('المدة', 'dur', sec(c.dur), 'ث') +
      (['shot', 'video', 'audio'].includes(c.type) ? numRow('بداية المصدر', 'in', sec(c.in || 0), 'ث') + numRow('السرعة', 'speed', Math.round((c.speed || 1) * 100), '%', 1, 'min="10" max="800"') : ''),
  );
  if (c.type === 'shot') {
    html += section('عناصر اللقطة', `<div class="el-hint muted small">الشخصيات والوسوم والموشن داخل اللقطة. اختار عنصر، أو اضغط عليه بالعارض (Alt+كلك أو أداة العناصر).</div><div class="el-list" id="el-list"><div class="muted small">جاري التحميل…</div></div><button class="small-btn wide" data-act="ellist">${icon('refresh')}تحديث القائمة عند المؤشر</button>`);
    setTimeout(() => requestElementList(c.ref), 0);
  }
  if (visual) {
    html += section('التحويل', ['x', 'y', 'scale', 'rotation', 'opacity'].map((k) => propRow(c, k)).join('') + `<button class="small-btn wide" data-act="reset-xform">${icon('reset')}إعادة التحويل</button>`);
    html += section('الألوان', ['brightness', 'contrast', 'saturate', 'blur'].map((k) => propRow(c, k)).join(''), false);
  }
  if (visual && typeof clipFxSection === 'function') html += clipFxSection(c);
  if (c.type === 'image' || c.type === 'video') html += section('الإطار', `<div class="igrid"><label>الملاءمة</label>${selectHtml('fit', c.fit || 'contain', [['contain', 'احتواء'], ['cover', 'تغطية'], ['fill', 'تمديد']])}</div>`);
  if (c.type === 'solid') html += section('اللون', `<div class="irow"><label>اللون</label><input type="color" data-f="color" value="${c.color || '#000000'}" /></div>`);
  if (c.type === 'audio' || c.type === 'video') {
    html += section(
      'الصوت',
      `${c.type === 'video' ? `<div class="irow"><label>كتم</label><input type="checkbox" data-f="mute" ${c.mute ? 'checked' : ''} /></div>` : ''}
      <div class="irow"><label class="scrub">المستوى</label><input type="range" data-f="volume" min="-40" max="12" step="0.5" value="${c.volume || 0}" /><span class="unit">${(c.volume || 0) > 0 ? '+' : ''}${c.volume || 0} dB</span></div>` +
        numRow('تلاشي البداية', 'fadeIn', sec(c.fadeIn), 'ث') +
        numRow('تلاشي النهاية', 'fadeOut', sec(c.fadeOut), 'ث'),
    );
  }
  if (visual) {
    const tr = (key, label) => {
      const t = c[key] || { type: 'none', dur: 0 };
      return `<div class="igrid"><label>${label}</label>${selectHtml(`${key}.type`, t.type || 'none', TRANS)}<input type="number" class="tiny" data-f="${key}.dur" value="${sec(t.dur)}" step="0.05" min="0" /><span class="unit">ث</span></div>`;
    };
    html += section('الانتقالات', tr('tin', 'دخول') + tr('tout', 'خروج'));
  }
  box.innerHTML = html;
  paintIcons(box);
}
// تحديث القيم بس (لما المؤشر يتحرك والمقطع بيه كيفريمات)
function refreshInspectorValues() {
  const list = selected();
  if (list.length !== 1) return;
  const c = list[0];
  if (!hasKf(c)) return;
  for (const row of $$('#inspector .irow[data-prop]')) {
    if (!PF[row.dataset.prop]) continue;
    const k = row.dataset.prop;
    const input = row.querySelector('input');
    if (document.activeElement !== input) input.value = Math.round(getProp(c, k) * (PF[k].mul || 1) * 100) / 100;
    row.querySelector('.kf').classList.toggle('on', !!keyAt(c, k));
  }
  for (const ph of $$('#inspector [data-clip-lane] .kph')) ph.style.left = `${(localF(c) / Math.max(1, c.dur)) * 100}%`;
}

let insBefore = null;
function applyField(c, field, el) {
  const val = el.type === 'checkbox' ? el.checked : el.value;
  const num = parseFloat(val);
  const fr = (s) => Math.round((parseFloat(s) || 0) * P.fps);
  if (field.startsWith('prop:')) {
    const k = field.slice(5);
    if (!isNaN(num)) setProp(c, k, num / (PF[k].mul || 1));
    return;
  }
  if (field === 'text') c.text = val;
  else if (field === 'start') c.start = Math.max(0, fr(val));
  else if (field === 'dur') c.dur = Math.max(2, fr(val));
  else if (field === 'in') c.in = Math.max(0, fr(val));
  else if (field === 'speed') c.speed = clamp((num || 100) / 100, 0.1, 8);
  else if (field === 'volume') c.volume = num || 0;
  else if (field === 'fadeIn' || field === 'fadeOut') c[field] = Math.max(0, fr(val));
  else if (field === 'fit' || field === 'color') c[field] = val;
  else if (field === 'mute') c.mute = !!val;
  else if (field.startsWith('tin.') || field.startsWith('tout.')) {
    const [key, sub] = field.split('.');
    c[key] = c[key] || { type: 'none', dur: 0 };
    if (sub === 'type') {
      c[key].type = val;
      if (val !== 'none' && !c[key].dur) c[key].dur = Math.round(P.fps * 0.5);
    } else c[key].dur = Math.max(0, fr(val));
  } else if (field.startsWith('style.')) {
    const k = field.slice(6);
    c.style = c.style || {};
    if (k === 'bgOn') c.style.bg = val ? c.style.bg || '#000000' : '';
    else if (k === 'bgColor') c.style.bg = val;
    else if (k === 'strokeOn') c.style.stroke = val ? c.style.stroke || '#000000' : '';
    else if (k === 'size' || k === 'weight' || k === 'strokeW') c.style[k] = num || undefined;
    else if (k === 'shadow') c.style.shadow = !!val;
    else c.style[k] = val;
  }
}
$('#inspector').addEventListener('input', (e) => {
  const el = e.target.closest('[data-f]');
  const c = selected()[0];
  if (!el || !c) return;
  if (!insBefore) insBefore = JSON.stringify(E.edl);
  applyField(c, el.dataset.f, el);
  if (el.dataset.f === 'volume') el.nextElementSibling.textContent = `${c.volume > 0 ? '+' : ''}${c.volume} dB`;
  renderLight();
  syncPlayer();
  updateXform();
});
$('#inspector').addEventListener('change', (e) => {
  const el = e.target.closest('[data-f]');
  const c = selected()[0];
  if (!el || !c) return;
  if (!insBefore) insBefore = JSON.stringify(E.edl);
  applyField(c, el.dataset.f, el);
  pushUndo(insBefore);
  insBefore = null;
  commit();
});
$('#inspector').addEventListener('click', (e) => {
  const c = selected()[0];
  const kf = e.target.closest('[data-kf]');
  if (kf && c) return toggleKey(c, kf.dataset.kf);
  const kn = e.target.closest('[data-kn]');
  if (kn && c) return jumpKey(c, kn.dataset.k, +kn.dataset.kn);
  const set = e.target.closest('[data-set]');
  if (set && c) {
    const [f, v] = set.dataset.set.split('=');
    return edit(() => ((c.style = c.style || {}), (c.style[f.slice(6)] = v)));
  }
  const act = e.target.closest('[data-act]');
  if (!act) return;
  const a = act.dataset.act;
  if (a === 'delete') deleteSelected(false);
  else if (a === 'copy') copySelected();
  else if (a === 'goto' && c) seek(c.start);
  else if (a === 'ellist' && c) {
    if (P.frame < c.start || P.frame >= c.start + c.dur) seek(c.start + Math.floor(c.dur / 2));
    setTimeout(() => requestElementList(c.ref), 200);
  }
  else if (a === 'reset-xform' && c)
    edit(() => {
      ['x', 'y', 'scale', 'rotation', 'opacity'].forEach((k) => {
        if (c.props) delete c.props[k];
        if (c.kf) delete c.kf[k];
      });
    });
});
// سحب الاسم يغيّر القيمة (مثل برامج المونتاج)
$('#inspector').addEventListener('pointerdown', (e) => {
  const lab = e.target.closest('label.scrub');
  if (!lab || E.elSel) return;
  const input = lab.parentElement.querySelector('input');
  if (!input) return;
  e.preventDefault();
  const sx = e.clientX;
  const v0 = parseFloat(input.value) || 0;
  const step = parseFloat(input.step) || 1;
  const min = input.min !== '' ? parseFloat(input.min) : -Infinity;
  const max = input.max !== '' ? parseFloat(input.max) : Infinity;
  document.body.style.cursor = 'ew-resize';
  const move = (ev) => {
    const mult = ev.shiftKey ? 10 : ev.altKey ? 0.1 : 1;
    const v = clamp(v0 + Math.round((ev.clientX - sx) / 2) * step * mult, min, max);
    input.value = Math.round(v * 100) / 100;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const up = () => {
    document.body.style.cursor = '';
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
});

// ---------- المكتبة ----------
const PRESETS = [
  { preset: 'title', label: 'عنوان كبير', icon: 'text', clip: () => ({ type: 'text', text: 'عنوان', style: { size: 130, weight: 800, color: '#ffffff', shadow: true } }) },
  { preset: 'lower', label: 'عنوان سفلي', icon: 'text', clip: () => ({ type: 'text', text: 'الاسم\nالصفة', style: { size: 54, weight: 700, color: '#ffffff', bg: '#000000', radius: 10, valign: 'bottom', align: 'right', pad: 110 } }) },
  { preset: 'caption', label: 'ترجمة', icon: 'text', clip: () => ({ type: 'text', text: 'نص الترجمة', style: { size: 54, weight: 600, color: '#ffffff', stroke: '#000000', strokeW: 6, valign: 'bottom', pad: 70 } }) },
  { preset: 'quote', label: 'اقتباس', icon: 'text', clip: () => ({ type: 'text', text: '«اقتباس مهم»', style: { size: 88, weight: 700, color: '#ffe08a', shadow: true } }) },
  { preset: 'black', label: 'لون أسود', icon: 'square', clip: () => ({ type: 'solid', color: '#000000' }) },
  { preset: 'white', label: 'لون أبيض', icon: 'square', clip: () => ({ type: 'solid', color: '#ffffff' }) },
  { preset: 'curtain', label: 'ستارة سوداء (تلاشي)', icon: 'square', clip: () => ({ type: 'solid', color: '#000000', tin: { type: 'fade', dur: 15 }, tout: { type: 'fade', dur: 15 } }) },
];
function clipFromItem(item, frame) {
  const fps = P.fps;
  if (item.kind === 'media') {
    if (item.mkind === 'image') return { type: 'image', src: item.path, label: item.name, start: frame, dur: fps * 5, fit: 'contain' };
    if (item.mkind === 'video') return { type: 'video', src: item.path, label: item.name, start: frame, dur: item.dur || fps * 5, srcDur: item.dur || null, in: 0, speed: 1, volume: 0 };
    return { type: 'audio', src: item.path, label: item.name, start: frame, dur: item.dur || fps * 5, srcDur: item.dur || null, in: 0, speed: 1, volume: 0 };
  }
  if (item.kind === 'shot') return { type: 'shot', ref: item.ref, start: frame, dur: item.dur, in: 0, speed: 1 };
  if (item.kind === 'template') return clipFromTemplate(item.i, frame);
  if (item.kind === 'preset') {
    const p = PRESETS.find((x) => x.preset === item.preset);
    const c = p.clip();
    return { start: frame, dur: fps * 3, tin: { type: 'fade', dur: Math.round(fps * 0.3) }, tout: { type: 'fade', dur: Math.round(fps * 0.3) }, ...c };
  }
  return null;
}
function dragItem(el, item) {
  el.draggable = true;
  el.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('application/x-tinystudio', JSON.stringify(item));
    e.dataTransfer.effectAllowed = 'copy';
  });
  el.addEventListener('dblclick', () => {
    const c = clipFromItem(item, P.frame);
    if (c) addClip(c, { inspect: true });
  });
}
function renderLibrary() {
  const media = (E.edl && E.edl.media) || [];
  const grid = $('#media-grid');
  grid.innerHTML = media.length
    ? media.map((m, i) => `<div class="mitem" data-i="${i}" title="${esc(m.path)}"><div class="mthumb">${m.kind === 'image' ? `<img src="${fileUrl(m.path)}" alt="" loading="lazy"/>` : icon(m.kind === 'video' ? 'video' : 'music')}</div><div class="mname">${esc(m.name)}</div><div class="mmeta">${m.dur ? fmtTC(m.dur, P.fps) : m.kind === 'image' ? 'صورة' : ''}</div></div>`).join('')
    : `<div class="lib-empty">استورد صور أو فيديو أو صوت (موسيقى، مؤثرات)، واسحبها على التايملاين.</div>`;
  grid.querySelectorAll('.mitem').forEach((el) => {
    const m = media[+el.dataset.i];
    dragItem(el, { kind: 'media', path: m.path, mkind: m.kind, dur: m.dur, name: m.name });
  });
  const els = $('#elements');
  els.innerHTML = PRESETS.map((p) => `<div class="eitem" data-p="${p.preset}">${icon(p.icon)}<span>${esc(p.label)}</span></div>`).join('');
  els.querySelectorAll('.eitem').forEach((el) => dragItem(el, { kind: 'preset', preset: el.dataset.p }));
  renderTransitionLibrary();
  if (typeof renderEffectsLibrary === 'function') renderEffectsLibrary(), renderTemplates();
  renderShotLib();
}
function renderShotLib() {
  const base = (E.edl && E.edl.base && E.edl.base.shots) || [];
  const list = $('#shotlist');
  list.innerHTML = base.length
    ? base.map((s) => `<div class="sitem" data-ref="${esc(s.id)}"><span class="sid">${esc(s.id)}</span><span class="sdur">${secs(s.dur, P.fps)}ث</span></div>`).join('')
    : '<div class="lib-empty">لقطات الكود تظهر هنا أول ما تنبني المعاينة.</div>';
  list.querySelectorAll('.sitem').forEach((el) => {
    const s = base.find((x) => x.id === el.dataset.ref);
    dragItem(el, { kind: 'shot', ref: s.id, dur: s.dur });
    el.addEventListener('click', () => {
      const c = E.edl.clips.find((k) => k.type === 'shot' && k.ref === s.id);
      if (c) seek(c.start), selectOnly(c.id);
    });
  });
}
function markShotList(ref) {
  $$('#shotlist .sitem').forEach((el) => el.classList.toggle('cur', el.dataset.ref === ref));
}
$('#btn-import').onclick = async () => {
  if (!needEdl()) return;
  const items = await ts.importMedia(P.fps);
  if (!items.length) return;
  edit((edl) => {
    edl.media = edl.media || [];
    for (const it of items) if (!edl.media.some((m) => m.path === it.path)) edl.media.push({ path: it.path, kind: it.kind, dur: it.dur, name: it.name });
  });
  renderLibrary();
  toast(`انضاف ${items.length} ملف للوسائط`);
};

// ---------- التحريك من العارض ----------
// مكان الصورة داخل المسرح (المسرح يتكبر ويتصغر بزوم الشاشة، والإطارات فوقه تمشي وياه)
const stageRect = () => $('#vp-stage').getBoundingClientRect();
// حجم الشاشة محفوظ ويتحدث بس لما يتغيّر (قبل كان ينقاس ويه كل فريم، وهذا يجبر المتصفح يعيد ترتيب الصفحة)
let stageSize = null;
new ResizeObserver((es) => {
  const r = es[0].contentRect;
  stageSize = { width: r.width, height: r.height };
}).observe($('#vp-stage'));
function compRect() {
  const vp = stageSize && stageSize.width ? stageSize : stageRect();
  const s = Math.min(vp.width / P.width, vp.height / P.height);
  const w = P.width * s;
  const h = P.height * s;
  return { s, x: (vp.width - w) / 2, y: (vp.height - h) / 2, w, h };
}
function updateSafe() {
  const r = compRect();
  for (const id of ['#safe', '#guides']) Object.assign($(id).style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
}
$('#btn-safe').onclick = () => {
  const el = $('#safe');
  el.classList.toggle('hidden');
  updateSafe();
};
function updateXform() {
  const box = $('#xform');
  const list = selected();
  const c = list.length === 1 ? list[0] : null;
  if (!c || c.type === 'audio' || !P.ready || P.frame < c.start || P.frame >= c.start + c.dur) return show(box, false);
  const r = compRect();
  const sc = getProp(c, 'scale');
  const w = r.w * sc;
  const h = r.h * sc;
  const cx = r.x + r.w / 2 + getProp(c, 'x') * r.s;
  const cy = r.y + r.h / 2 + getProp(c, 'y') * r.s;
  Object.assign(box.style, { left: `${cx - w / 2}px`, top: `${cy - h / 2}px`, width: `${w}px`, height: `${h}px`, transform: `rotate(${getProp(c, 'rotation')}deg)` });
  show(box, true);
}
$('#xform').addEventListener('pointerdown', (e) => {
  const c = selected()[0];
  if (!c) return;
  e.preventDefault();
  const before = JSON.stringify(E.edl);
  const r = compRect();
  const handle = e.target.classList.contains('xh');
  const sx = e.clientX;
  const sy = e.clientY;
  const ox = getProp(c, 'x');
  const oy = getProp(c, 'y');
  const os = getProp(c, 'scale');
  const vp = stageRect();
  const cx = vp.left + r.x + r.w / 2 + ox * r.s;
  const cy = vp.top + r.y + r.h / 2 + oy * r.s;
  const d0 = Math.hypot(sx - cx, sy - cy) || 1;
  E.drag = true;
  const move = (ev) => {
    if (handle) {
      const sc = Math.max(0.02, os * (Math.hypot(ev.clientX - cx, ev.clientY - cy) / d0));
      setProp(c, 'scale', Math.round(sc * 1000) / 1000);
      tip(`الحجم ${Math.round(sc * 100)}%`, ev.clientX, ev.clientY);
    } else {
      let nx = ox + (ev.clientX - sx) / r.s;
      let ny = oy + (ev.clientY - sy) / r.s;
      if (!ev.altKey && Math.abs(nx) < 12) nx = 0;
      if (!ev.altKey && Math.abs(ny) < 12) ny = 0;
      setProp(c, 'x', Math.round(nx));
      setProp(c, 'y', Math.round(ny));
      tip(`X ${Math.round(nx)} · Y ${Math.round(ny)}`, ev.clientX, ev.clientY);
    }
    updateXform();
    syncPlayer();
    refreshInspectorValues();
  };
  const up = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    E.drag = false;
    tip(null);
    pushUndo(before);
    commit();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
});
window.addEventListener('resize', () => {
  updateXform();
  updateSafe();
});
