// TinyStudio 1.2: إضافات شريط Claude: ملاحظة بالصوت، طابور الرسائل، أوامر «/» و«@»، نسخ وتعديل،
// البحث بالمحادثة، «اسألني قبل»، وميزانية التوكنز لكل حلقة
const C2 = { files: null, ac: null, acSel: 0, budget: null, warned: false, hits: [], hitI: -1 };
const COMPACT_TEXT = '/compact Keep: the episode plan, every shot and its status, decisions and preferences the user stated, open problems, and the exact next step. Drop: old tool outputs and file contents (the files on disk are the source of truth).';
const cleanErr = (e) => String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

// ---------- نافذة تأكيد ----------
function confirmBox(title, text, ok = 'تمام', cancel = 'إلغاء') {
  return new Promise((resolve) => {
    const d = $('#dlg-confirm');
    $('#cf-title').textContent = title;
    $('#cf-text').textContent = text;
    $('#cf-ok').textContent = ok;
    $('#cf-cancel').textContent = cancel;
    const done = (v) => (d.close(), ($('#cf-ok').onclick = $('#cf-cancel').onclick = null), resolve(v));
    $('#cf-ok').onclick = () => done(true);
    $('#cf-cancel').onclick = () => done(false);
    d.onclose = () => resolve(false);
    d.showModal();
  });
}

// ---------- الإرسال: الطابور والميزانية ----------
// extra (1.3): { image: صورة الفريم، pin: دبوس على التايملاين }
sendToClaude = async function (text, kind, display, force, extra = {}) {
  if (!(await ensureAuth())) return false;
  const r = await ts.sendToClaude({ text, kind, display, force: !!force, ...extra });
  if (r && r.over) {
    const go = await confirmBox('وصلت ميزانية الحلقة', `صرفت ${fmtK(r.spent)} من ${fmtK(r.limit)} توكن. تكمل وترسل الرسالة؟ (تگدر تزيد الميزانية من فوق الشريط)`, 'أرسل', 'لا');
    return go ? sendToClaude(text, kind, display, true, extra) : false;
  }
  if (r && r.queued) toast('Claude شغال: رسالتك بالطابور وتوصله أول ما يخلص هالدور.');
  return r || true;
};
function paintMsgQueue(list) {
  const box = $('#cc-queue');
  show(box, list.length > 0);
  box.innerHTML = list
    .map(
      (m) => `<div class="cc-q" data-id="${m.id}"><span class="cc-q-ic">⏳</span><span class="cc-q-t" title="${esc(m.display)}">${esc(m.display)}</span>
      <button type="button" data-q="edit" title="عدّل">${icon('pen')}</button><button type="button" data-q="now" title="أرسلها هسه (Claude ياخذها وهو شغال)">${icon('send')}</button><button type="button" data-q="remove" title="احذفها">×</button></div>`,
    )
    .join('');
}
ts.on('claude:queue', paintMsgQueue);
$('#cc-queue').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-q]');
  if (!b) return;
  const row = b.closest('.cc-q');
  const id = +row.dataset.id;
  if (b.dataset.q !== 'edit') return paintMsgQueue(await ts.claudeQueue({ action: b.dataset.q, id }));
  const t = await askText('عدّل الرسالة قبل ما توصل Claude', row.querySelector('.cc-q-t').title);
  if (t != null && t.trim()) paintMsgQueue(await ts.claudeQueue({ action: 'edit', id, text: t.trim() }));
});

// ---------- ملاحظة بالصوت ----------
const VO = { rec: null, chunks: [], t0: 0, timer: null, stream: null, busy: false, cancel: false };
function paintMic() {
  const b = $('#cc-mic');
  b.classList.toggle('rec', !!VO.rec);
  b.classList.toggle('busy', VO.busy);
  b.title = VO.rec ? 'وقّف التسجيل وحوّله لنص (Esc يلغيه)' : VO.busy ? 'يكتب كلامك…' : 'ملاحظة بالصوت: اضغط واحچي';
  const sec = VO.rec ? Math.floor((Date.now() - VO.t0) / 1000) : 0;
  $('#cc-mic-t').textContent = VO.rec ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : '';
}
async function voiceToggle() {
  if (VO.busy) return;
  if (VO.rec) return voiceStop(false);
  try {
    VO.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
  } catch {
    return toast('ما گدرت أوصل للمايكروفون. تأكد إنه موصول ومسموح بويندوز (الإعدادات ← الخصوصية ← المايكروفون).', true);
  }
  VO.chunks = [];
  VO.cancel = false;
  VO.rec = new MediaRecorder(VO.stream, { mimeType: 'audio/webm;codecs=opus' });
  VO.rec.ondataavailable = (e) => e.data && e.data.size && VO.chunks.push(e.data);
  VO.rec.onstop = voiceDone;
  VO.rec.start(250);
  VO.t0 = Date.now();
  // الموديل يتحمّل وأنت بعدك تحچي، حتى الكتابة تكون فورية
  ts.dictateWarm().catch(() => {});
  VO.timer = setInterval(() => {
    paintMic();
    if (Date.now() - VO.t0 > 180e3) voiceStop(false);
  }, 250);
  paintMic();
  T('voice_start');
}
function voiceStop(cancel) {
  if (!VO.rec) return;
  VO.cancel = cancel;
  try {
    VO.rec.stop();
  } catch {}
  VO.stream.getTracks().forEach((t) => t.stop());
}
async function voiceDone() {
  clearInterval(VO.timer);
  const ms = Date.now() - VO.t0;
  const blob = new Blob(VO.chunks, { type: 'audio/webm' });
  VO.rec = null;
  paintMic();
  if (VO.cancel || ms < 700) return VO.cancel || toast('التسجيل قصير هواية', true);
  VO.busy = true;
  paintMic();
  const ph = $('#note').placeholder;
  $('#note').placeholder = 'يكتب كلامك…';
  try {
    const r = await ts.dictate(new Uint8Array(await blob.arrayBuffer()));
    const txt = (r.text || '').trim();
    if (!txt) toast('ما سمعت كلام واضح. جرب مرة ثانية وقرّب المايكروفون.', true);
    else insertAtCaret($('#note'), txt);
  } catch (e) {
    const m = cleanErr(e);
    toast(/python|whisper/.test(m) ? 'الكتابة بالصوت تحتاج Python وfaster-whisper. ثبّتهن من الإعدادات ← البيئة (نفس الي تحتاجه الترجمة التلقائية).' : `ما گدرت أكتب الصوت: ${m.slice(0, 120)}`, true);
  }
  VO.busy = false;
  $('#note').placeholder = ph;
  paintMic();
}
function insertAtCaret(el, txt) {
  const a = el.selectionStart ?? el.value.length;
  const b = el.selectionEnd ?? a;
  const before = el.value.slice(0, a);
  const sep = before && !/\s$/.test(before) ? ' ' : '';
  el.value = before + sep + txt + el.value.slice(b);
  const pos = (before + sep + txt).length;
  el.focus();
  el.setSelectionRange(pos, pos);
  el.dispatchEvent(new Event('input'));
}
ts.on('dictate:msg', (m) => ($('#note').placeholder = m));
$('#cc-mic').onclick = voiceToggle;

// ---------- أوامر «/» و«@» ----------
const CC_CMDS = [
  { k: 'كمّل', d: 'يكمّل الشغل من وين ما وقف', run: () => $('#btn-continue').click() },
  { k: 'وين وصلت', d: 'ملخص بسطرين ويه الخطوة الجاية', run: () => sendToClaude('لخّص بسطرين وين وصلت وشنو الخطوة الجاية.', '', 'وين وصلت؟') },
  { k: 'خطة', d: 'يكتب خطة عمله للخطوات الجاية', run: () => sendToClaude('اكتب خطة عملك للخطوات الجاية بأداة الخطة (المهام)، وبعدين وقّف وانتظرني.', '', 'سوّي خطة') },
  { k: 'لخّص', d: 'يلخّص المحادثة حتى يخف السياق (الشغل محفوظ)', run: () => sendToClaude(COMPACT_TEXT, 'تلخيص', 'لخّص المحادثة') },
  { k: 'ثبّت المونتاج', d: 'يطبّق تعديلات التايملاين على كود الحلقة', run: () => bakeEdit() },
  { k: 'جلسة جديدة', d: 'محادثة جديدة فاضية (الشغل محفوظ بالملفات)', run: () => newSession() },
  { k: 'وقّف', d: 'يوگّف Claude هسه', run: () => ts.interrupt() },
  { k: 'ميزانية', d: 'تحدد سقف توكنز لهالحلقة', run: () => setBudget() },
  { k: 'مساعدة', d: 'شرح شريط Claude', run: () => openHelp('claude') },
];
async function newSession() {
  if (S.claudeState === 'running') return toast('وگّف Claude أول', true);
  if (await confirmBox('جلسة جديدة؟', 'Claude ينسى المحادثة الحالية ويبدي من جديد بسياق فاضي. الشغل نفسه (الكود والمونتاج) محفوظ بالملفات.', 'ابدي جلسة جديدة')) {
    await ts.claudeReset();
    C2.warned = false;
  }
}
async function acSource(mode, q) {
  q = q.toLowerCase();
  if (mode === '/') {
    // الي اسمه يطابق أول، وبعدين الي وصفه يطابق
    const byName = CC_CMDS.filter((c) => !q || c.k.includes(q));
    const byDesc = q ? CC_CMDS.filter((c) => !c.k.includes(q) && c.d.includes(q)) : [];
    return [...byName, ...byDesc].map((c) => ({ label: '/' + c.k, sub: c.d, cmd: c }));
  }
  if (!C2.files) C2.files = await ts.episodeFiles().catch(() => ({ files: [], shots: [] }));
  const shots = C2.files.shots.filter((s) => !q || s.id.toLowerCase().includes(q) || s.title.toLowerCase().includes(q)).map((s) => ({ label: '@' + s.id, sub: s.title ? `لقطة: ${s.title}` : 'لقطة', ins: '@' + s.id }));
  const files = C2.files.files.filter((f) => !q || f.toLowerCase().includes(q)).map((f) => ({ label: '@' + f, sub: 'ملف', ins: '@' + f }));
  return [...shots, ...files].slice(0, 40);
}
function acContext() {
  const el = $('#note');
  const pre = el.value.slice(0, el.selectionStart);
  if (/^\/[^\n]*$/.test(pre)) return { mode: '/', q: pre.slice(1), start: 0 };
  const m = /(^|\s)@([^\s@]*)$/.exec(pre);
  if (m) return { mode: '@', q: m[2], start: pre.length - m[2].length - 1 };
  return null;
}
async function acUpdate() {
  const ctx = acContext();
  if (!ctx) return acClose();
  const items = await acSource(ctx.mode, ctx.q);
  if (!items.length) return acClose();
  C2.ac = { ...ctx, items };
  C2.acSel = Math.min(C2.acSel, items.length - 1);
  $('#cc-ac').innerHTML = items.map((it, i) => `<button type="button" class="${i === C2.acSel ? 'on' : ''}" data-i="${i}"><b>${esc(it.label)}</b><span>${esc(it.sub)}</span></button>`).join('');
  show($('#cc-ac'), true);
  const on = $('#cc-ac .on');
  if (on) on.scrollIntoView({ block: 'nearest' });
}
function acClose() {
  C2.ac = null;
  C2.acSel = 0;
  show($('#cc-ac'), false);
}
function acPick(i) {
  const ac = C2.ac;
  if (!ac) return;
  const it = ac.items[i];
  const el = $('#note');
  acClose();
  if (it.cmd) {
    el.value = '';
    return it.cmd.run();
  }
  const end = el.selectionStart;
  el.value = el.value.slice(0, ac.start) + it.ins + ' ' + el.value.slice(end);
  const pos = ac.start + it.ins.length + 1;
  el.focus();
  el.setSelectionRange(pos, pos);
}
$('#note').addEventListener('input', () => acUpdate());
$('#note').addEventListener('click', () => acUpdate());
$('#note').addEventListener('blur', () => setTimeout(acClose, 150));
$('#note').addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && VO.rec) return e.preventDefault(), e.stopPropagation(), voiceStop(true);
  if (!C2.ac) return;
  const n = C2.ac.items.length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    C2.acSel = (C2.acSel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
    return acUpdate();
  }
  if ((e.key === 'Enter' && !e.ctrlKey) || e.key === 'Tab') return e.preventDefault(), e.stopImmediatePropagation(), acPick(C2.acSel);
  if (e.key === 'Escape') return e.preventDefault(), e.stopPropagation(), acClose();
});
$('#cc-ac').addEventListener('mousedown', (e) => {
  const b = e.target.closest('[data-i]');
  if (b) e.preventDefault(), acPick(+b.dataset.i);
});
// قبل الإرسال: «@» تصير إشارة واضحة لـ Claude
function expandMentions(text) {
  const f = C2.files || { files: [], shots: [] };
  const shots = new Set(f.shots.map((s) => s.id));
  const files = new Set(f.files);
  const named = [];
  const out = text.replace(/(^|\s)@([^\s@]+)/g, (all, sp, tok) => {
    if (shots.has(tok)) return `${sp}@${tok} (اللقطة ${tok})`;
    if (files.has(tok)) named.push(tok);
    return all;
  });
  return named.length ? `${out}\n\n(الملفات المذكورة: ${[...new Set(named)].join('، ')}. اقرأها إذا تحتاجها.)` : out;
}

// ---------- نسخ، وعدّل وأرسل ----------
new MutationObserver((ms) => {
  for (const m of ms)
    for (const n of m.addedNodes) {
      if (n.nodeType !== 1 || !(n.classList.contains('cc-user') || n.classList.contains('cc-text')) || n.querySelector('.cc-acts')) continue;
      const user = n.classList.contains('cc-user');
      n.insertAdjacentHTML('beforeend', `<div class="cc-acts"><button type="button" data-act="copy" title="نسخ">${icon('copy')}</button>${user ? `<button type="button" data-act="edit" title="عدّل وأرسل">${icon('pen')}</button><button type="button" data-act="again" title="أرسلها مرة ثانية">${icon('refresh')}</button>` : ''}</div>`);
    }
}).observe($('#feed'), { childList: true });
const rawOf = (el) => (el.classList.contains('cc-user') ? el.querySelector('.t').textContent : el.querySelector('.cc-md').innerText).trim();
$('#feed').addEventListener('click', (e) => {
  const b = e.target.closest('.cc-acts [data-act]');
  if (b) {
    const el = b.closest('.cc-user, .cc-text');
    const txt = rawOf(el);
    if (b.dataset.act === 'copy') return navigator.clipboard.writeText(txt).then(() => toast('انسخت'));
    if (b.dataset.act === 'edit') {
      const n = $('#note');
      n.value = txt;
      n.focus();
      n.setSelectionRange(txt.length, txt.length);
      return toast('عدّلها واضغط Ctrl+Enter');
    }
    if (b.dataset.act === 'again') return sendToClaude(txt, '', txt);
  }
  const p = e.target.closest('[data-perm]');
  if (p) {
    const card = p.closest('.cc-perm');
    card.querySelectorAll('button').forEach((x) => (x.disabled = true));
    ts.permit(+card.dataset.id, p.dataset.perm);
  }
});

// ---------- «اسألني قبل»: بطاقات الموافقة ----------
const PERM_AR = { delete: 'حذف ملفات', git: 'Git (رفع أو إرجاع)', install: 'تثبيت برامج', system: 'أمر نظام', network: 'تحميل من الإنترنت', long: 'أمر طويل' };
function ccExtra(e, feed) {
  if (e.type === 'permission') {
    const d = document.createElement('div');
    d.className = 'cc-perm';
    d.dataset.id = e.id;
    d.innerHTML = `<div class="cc-perm-h">${icon('lock')}<b>Claude يريد يشغّل ${esc(PERM_AR[e.kind] || 'أمر')}</b></div><pre></pre>
      <div class="cc-perm-b"><button type="button" class="primary small-btn" data-perm="allow">اسمح</button><button type="button" class="small-btn" data-perm="always">اسمح دائماً لـ«${esc(PERM_AR[e.kind] || e.kind)}»</button><button type="button" class="ghost small-btn" data-perm="deny">ارفض</button></div>`;
    d.querySelector('pre').textContent = e.detail || '';
    feed.appendChild(d);
    CC.activity = 'ينتظر موافقتك…';
    if (S.sideTab !== 'claude') show($('#claude-new'), true);
    return true;
  }
  if (e.type === 'permissionDone') {
    const card = feed.querySelector(`.cc-perm[data-id="${e.id}"]`);
    const line = e.aborted ? 'انلغى الطلب' : e.allow ? `سمحت${e.always ? ' (دائماً لهذا النوع)' : ''}` : 'رفضت';
    if (card) {
      card.classList.add(e.aborted ? 'aborted' : e.allow ? 'allowed' : 'denied');
      card.querySelector('.cc-perm-b').innerHTML = `<span class="cc-perm-res">${e.allow ? '✓' : '✗'} ${line}</span>`;
    } else if (!e.aborted) feed.insertAdjacentHTML('beforeend', `<div class="cc-sys">${e.allow ? '✓' : '✗'} ${esc(line)}: ${esc(PERM_AR[e.kind] || '')} <code>${esc(String(e.detail || '').slice(0, 80))}</code></div>`);
    CC.activity = '';
    return true;
  }
  if (e.type === 'sys') {
    feed.insertAdjacentHTML('beforeend', `<div class="cc-sys">${esc(e.text)}</div>`);
    return true;
  }
  // 1.3: «تغيّر بهذا الدور»
  if (e.type === 'changed' && Array.isArray(e.shots) && e.shots.length && typeof svChangedHtml === 'function') {
    feed.insertAdjacentHTML('beforeend', svChangedHtml(e.shots));
    return true;
  }
  // 1.3: إعادة المحاولة التلقائية بعد خطأ مؤقت (عداد تنازلي، وتگدر توگفها)
  if (e.type === 'retry') {
    clearInterval(C2.retryTimer);
    feed.querySelectorAll('.cc-retry').forEach((x) => x.remove());
    if (e.cancel) return true;
    if (e.giveUp) {
      feed.insertAdjacentHTML('beforeend', '<div class="cc-sys">جربت 3 مرات وما زبطت. تأكد من الإنترنت، وبعدين اضغط «كمّل».</div>');
      return true;
    }
    const d = document.createElement('div');
    d.className = 'cc-retry';
    d.innerHTML = `<span class="cc-retry-t"></span><button type="button" class="small-btn" data-retry="now">جرّب هسه</button><button type="button" class="small-btn ghost" data-retry="stop">لا تعيد</button>`;
    feed.appendChild(d);
    const until = Date.now() + e.in * 1000;
    const tick = () => {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      d.querySelector('.cc-retry-t').textContent = left ? `أعيد المحاولة وحدي بعد ${left} ثانية (${e.n} من ${e.of})` : 'أعيد المحاولة…';
      if (!left) clearInterval(C2.retryTimer);
    };
    tick();
    C2.retryTimer = setInterval(tick, 500);
    return true;
  }
  return false;
}
// وصلت رسالة جديدة (منك أو المحاولة التلقائية): عداد إعادة المحاولة القديم ينشال
ts.on('claude:event', (e) => {
  if (e.type !== 'user') return;
  clearInterval(C2.retryTimer);
  $$('#feed .cc-retry').forEach((x) => x.remove());
});
$('#feed').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-retry]');
  if (!b) return;
  clearInterval(C2.retryTimer);
  b.closest('.cc-retry').remove();
  await ts.retryCancel();
  if (b.dataset.retry === 'now') sendToClaude('كمّل من وين ما وقفت (الدور السابق انقطع بسبب خطأ مؤقت بالاتصال).', 'محاولة', 'كمّل (جرّب هسه)');
});
async function paintAsk(on) {
  if (on === undefined) on = !!((await ts.getSettings().catch(() => ({}))) || {}).askBefore;
  $('#cc-ask').classList.toggle('on', on);
  $('#cc-ask').title = on ? '«اسألني قبل» شغال: Claude يطلب موافقتك قبل الحذف وGit والتثبيت والأوامر الطويلة' : '«اسألني قبل» طافي: Claude ينفّذ كل الأوامر مباشرة';
}
$('#cc-ask').onclick = async () => {
  const on = await ts.setAskBefore(!$('#cc-ask').classList.contains('on'));
  paintAsk(on);
  toast(on ? 'اسألني قبل: Claude راح يطلب موافقتك قبل الأوامر الحساسة (من الرسالة الجاية)' : 'اسألني قبل: طافي');
};

// ---------- ميزانية التوكنز (اختيارية) ----------
const parseTok = (s) => {
  const m = /^\s*([\d.]+)\s*([kKmMكم]|ألف|مليون)?\s*$/.exec(String(s || ''));
  if (!m) return null;
  const u = (m[2] || '').toLowerCase();
  return Math.round(+m[1] * (u === 'm' || u === 'م' || u === 'مليون' ? 1e6 : u === 'k' || u === 'ك' || u === 'ألف' ? 1e3 : 1));
};
async function paintBudget(b) {
  if (b === undefined) b = await ts.claudeBudget().catch(() => null);
  C2.budget = b;
  const el = $('#cc-budget');
  if (!b || !b.limit) {
    el.classList.remove('set', 'warn', 'over');
    $('#cc-budget-t').textContent = 'ميزانية';
    el.title = 'حدد سقف توكنز لهالحلقة (اختياري)';
    return;
  }
  const pct = Math.min(100, (b.spent / b.limit) * 100);
  $('#cc-budget-t').textContent = `${fmtK(b.spent)} / ${fmtK(b.limit)}`;
  $('#cc-budget-fill').style.width = `${pct}%`;
  el.classList.add('set');
  el.classList.toggle('warn', pct >= 80 && pct < 100);
  el.classList.toggle('over', pct >= 100);
  el.title = `ميزانية الحلقة: صرفت ${fmtK(b.spent)} من ${fmtK(b.limit)} توكن (${pct.toFixed(0)}%). تشمل كل الي قراه وكتبه Claude بهالحلقة، ومنها قراءة الكاش. كلك حتى تغيّرها.`;
  if (pct >= 80 && !C2.warned) (C2.warned = true), toast(pct >= 100 ? 'وصلت ميزانية التوكنز مال الحلقة. الرسالة الجاية تطلب تأكيد.' : `صرفت ${pct.toFixed(0)}% من ميزانية الحلقة`, pct >= 100);
}
async function setBudget() {
  const cur = C2.budget && C2.budget.limit ? fmtK(C2.budget.limit) : '';
  const v = await askText('ميزانية التوكنز لهالحلقة (مثلاً 5M أو 800K). فارغ = بدون ميزانية', cur, '5M');
  if (v == null) return;
  const n = v.trim() ? parseTok(v) : 0;
  if (n == null) return toast('اكتب رقم مثل 5M أو 800K', true);
  C2.warned = false;
  paintBudget(await ts.claudeBudget({ limit: n }));
}
$('#cc-budget').onclick = setBudget;
ts.on('claude:event', (e) => e.type === 'result' && S.ep && paintBudget());

// ---------- البحث بالمحادثة ----------
function searchClear() {
  $$('#feed mark.cc-hit').forEach((m) => m.replaceWith(document.createTextNode(m.textContent)));
  $('#feed').normalize();
  C2.hits = [];
  C2.hitI = -1;
}
function searchFocus(i) {
  if (!C2.hits.length) return ($('#cc-s-n').textContent = '0');
  C2.hitI = (i + C2.hits.length) % C2.hits.length;
  C2.hits.forEach((h, k) => h.classList.toggle('cur', k === C2.hitI));
  const h = C2.hits[C2.hitI];
  // نفتح المطوي (تفكير، أدوات) حتى تبين النتيجة
  for (let p = h.parentElement; p && p.id !== 'feed'; p = p.parentElement) {
    if (p.tagName === 'DETAILS') p.open = true;
    if (p.classList.contains('cc-tool')) p.classList.add('open');
    if (p.classList.contains('cc-tools')) p.classList.add('open');
  }
  h.scrollIntoView({ block: 'center' });
  $('#cc-s-n').textContent = `${C2.hitI + 1}/${C2.hits.length}`;
}
let searchT = null;
async function searchRun() {
  const q = $('#cc-s-q').value.trim();
  searchClear();
  $('#cc-s-old').innerHTML = '';
  if (q.length < 2) return ($('#cc-s-n').textContent = '');
  const needle = q.toLowerCase();
  const walker = document.createTreeWalker($('#feed'), NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) if (walker.currentNode.nodeValue.toLowerCase().includes(needle)) nodes.push(walker.currentNode);
  for (const n of nodes) {
    let node = n;
    let k;
    while ((k = node.nodeValue.toLowerCase().indexOf(needle)) >= 0) {
      const mid = node.splitText(k);
      node = mid.splitText(q.length);
      const mark = document.createElement('mark');
      mark.className = 'cc-hit';
      mark.textContent = mid.nodeValue;
      mid.replaceWith(mark);
      C2.hits.push(mark);
    }
  }
  searchFocus(C2.hits.length - 1);
  // سجل الحلقة كله: نتايج أقدم من الي معروض
  const r = await ts.searchChat(q).catch(() => null);
  if (r && r.total > C2.hits.length) {
    $('#cc-s-old').innerHTML = `<div class="muted small">${r.total} نتيجة بكل تاريخ الحلقة (الأقدم ما معروضة بالشريط):</div>` + r.hits.map((h) => `<div class="cc-s-hit"><span class="muted small">${h.t ? new Date(h.t).toLocaleString('ar-IQ', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''}</span> ${esc(h.text)}</div>`).join('');
  }
}
function searchOpen() {
  show($('#cc-search'), true);
  $('#cc-s-q').focus();
  $('#cc-s-q').select();
}
function searchClose() {
  searchClear();
  show($('#cc-search'), false);
  $('#cc-s-old').innerHTML = '';
}
$('#cc-search-btn').onclick = () => ($('#cc-search').classList.contains('hidden') ? searchOpen() : searchClose());
$('#cc-s-q').addEventListener('input', () => (clearTimeout(searchT), (searchT = setTimeout(searchRun, 250))));
$('#cc-s-q').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') e.preventDefault(), searchFocus(C2.hitI + (e.shiftKey ? 1 : -1));
  if (e.key === 'Escape') e.preventDefault(), searchClose();
});
$('#cc-s-prev').onclick = () => searchFocus(C2.hitI - 1);
$('#cc-s-next').onclick = () => searchFocus(C2.hitI + 1);
$('#cc-s-x').onclick = searchClose;
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f' && document.activeElement && document.activeElement.closest('#side-claude')) e.preventDefault(), searchOpen();
});

// ---------- فتح حلقة ----------
const _chatReset = chatReset;
chatReset = function (data) {
  _chatReset(data);
  C2.files = null;
  C2.warned = false;
  searchClose();
  acClose();
  paintMsgQueue([]);
  paintAsk();
  paintBudget();
};
paintAsk();
