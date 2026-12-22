// TinyStudio 1.1: شريط Claude بواجهة مثل Claude Code: التفكير، وخطة العمل، والأدوات وحالتها،
// وسطر الحالة ويه الوقت، وحجم السياق من المليون، والموديل والتفكير من شريط الكتابة
const CC = { window: 1000000, ctx: 0, turnAt: 0, tools: new Map(), plan: [], planOpen: null, activity: '', last: '', spinI: 0, timer: null, replay: false };
const CC_SPIN = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢'];
const CC_IC = { Read: 'file', Write: 'pen', Edit: 'pen', MultiEdit: 'pen', Bash: 'tool', PowerShell: 'tool', Glob: 'zoom-in', Grep: 'zoom-in', WebSearch: 'eye', WebFetch: 'eye', Skill: 'sparkle', TaskStop: 'pause' };
const CC_KIND = { Read: 'read', Write: 'edit', Edit: 'edit', MultiEdit: 'edit', Bash: 'cmd', PowerShell: 'cmd', Glob: 'search', Grep: 'search', WebSearch: 'web', WebFetch: 'web', Skill: 'skill' };
const arN = (n, one, two, many) => (n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${many}` : `${n} ${one}`);
const CC_KIND_AR = {
  read: (n) => `قرا ${arN(n, 'ملف', 'ملفين', 'ملفات')}`,
  edit: (n) => `عدّل ${arN(n, 'ملف', 'ملفين', 'ملفات')}`,
  cmd: (n) => `شغّل ${arN(n, 'أمر', 'أمرين', 'أوامر')}`,
  search: (n) => `بحث ${arN(n, 'مرة', 'مرتين', 'مرات')}`,
  web: (n) => `من الإنترنت ${n}`,
  skill: (n) => `${arN(n, 'سكل', 'سكلين', 'سكلز')}`,
  other: (n) => arN(n, 'أداة', 'أداتين', 'أدوات'),
};
const ccSecs = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s}ث` : `${Math.floor(s / 60)}د ${String(s % 60).padStart(2, '0')}ث`;
};
const ccWin = (w) => (w >= 1e6 ? `${+(w / 1e6).toFixed(1)}M` : fmtK(w));

// ---------- الرسائل ----------
function ccNear(feed) {
  return feed.scrollHeight - feed.scrollTop - feed.clientHeight < 160;
}
function ccToolGroup(feed) {
  const last = feed.lastElementChild;
  if (last && last.classList.contains('cc-tools')) return last;
  const g = document.createElement('div');
  g.className = 'cc-tools';
  g.innerHTML = `<button type="button" class="cc-tools-sum"><span class="cc-dot"></span><span class="t"></span><span class="chev">‹</span></button><div class="cc-tools-list"></div>`;
  feed.appendChild(g);
  return g;
}
function ccGroupSummary(g) {
  const rows = [...g.querySelectorAll('.cc-tool')];
  const counts = {};
  for (const r of rows) counts[r.dataset.kind] = (counts[r.dataset.kind] || 0) + 1;
  g.querySelector('.cc-tools-sum .t').textContent = Object.entries(counts)
    .map(([k, n]) => (CC_KIND_AR[k] || CC_KIND_AR.other)(n))
    .join('، ');
  g.classList.toggle('multi', rows.length > 1);
  const st = rows.some((r) => r.classList.contains('run')) ? 'run' : rows.some((r) => r.classList.contains('err')) ? 'err' : 'ok';
  g.dataset.st = st;
}
function ccToolRow(e) {
  const row = document.createElement('div');
  row.className = `cc-tool ${CC.replay ? 'ok' : 'run'}`;
  row.dataset.kind = CC_KIND[e.name] || 'other';
  if (e.id) row.dataset.id = e.id;
  row.innerHTML = `<div class="cc-tool-line"><span class="cc-dot"></span>${icon(CC_IC[e.name] || 'tool')}<span class="lbl"></span></div><div class="cc-tool-more"><pre class="cmd"></pre><pre class="out"></pre></div>`;
  row.querySelector('.lbl').textContent = e.label || e.name || '';
  if (e.detail && e.detail !== e.label) row.querySelector('.cmd').textContent = e.detail;
  return row;
}
function ccAdd(e) {
  const feed = $('#feed');
  const empty = feed.querySelector('.feed-empty');
  if (empty) empty.remove();
  const near = ccNear(feed);
  const last = feed.lastElementChild;
  switch (e.type) {
    case 'user': {
      const d = document.createElement('div');
      d.className = 'cc-user';
      d.innerHTML = `${e.kind ? `<span class="kind">${esc(e.kind)}</span>` : ''}${e.image ? `<button type="button" class="cc-u-img" title="الصورة الي وصلت Claude"><img alt="" /></button>` : ''}<div class="t"></div>`;
      d.querySelector('.t').textContent = e.display || e.text || '';
      // 1.3: صورة الفريم الي انرسلت ويه الرسالة، ودبوسها بالتايملاين
      if (e.image) {
        const img = d.querySelector('.cc-u-img img');
        img.src = fileUrl(e.image);
        img.onerror = () => d.querySelector('.cc-u-img').remove();
      }
      if (e.pin) d.dataset.pin = e.pin;
      feed.appendChild(d);
      CC.last = 'user';
      break;
    }
    case 'thinking': {
      let d = last && last.classList.contains('cc-think') ? last : null;
      if (!d) {
        d = document.createElement('details');
        d.className = 'cc-think';
        d.innerHTML = `<summary><span class="ic">✻</span><b>تفكير</b><span class="prev"></span></summary><div class="body cc-md"></div>`;
        feed.appendChild(d);
      }
      const body = d.querySelector('.body');
      body.insertAdjacentHTML('beforeend', `<div>${md(e.text)}</div>`);
      d.querySelector('.prev').textContent = e.text.replace(/\s+/g, ' ').slice(0, 110);
      CC.activity = 'يفكّر…';
      CC.last = 'thinking';
      break;
    }
    case 'text': {
      const d = document.createElement('div');
      d.className = 'cc-text';
      d.innerHTML = `<span class="cc-dot"></span><div class="cc-md">${md(e.text)}</div>`;
      feed.appendChild(d);
      CC.activity = 'يكتب…';
      CC.last = 'text';
      if (S.sideTab !== 'claude') show($('#claude-new'), true);
      break;
    }
    case 'tool': {
      const g = ccToolGroup(feed);
      const row = ccToolRow(e);
      g.querySelector('.cc-tools-list').appendChild(row);
      if (e.id) CC.tools.set(e.id, row);
      ccGroupSummary(g);
      CC.activity = e.label || e.name;
      CC.last = 'tool';
      break;
    }
    case 'toolResult': {
      const row = CC.tools.get(e.id);
      if (!row) break;
      row.classList.remove('run');
      row.classList.add(e.isError ? 'err' : 'ok');
      if (e.text) row.querySelector('.out').textContent = e.text;
      CC.tools.delete(e.id);
      ccGroupSummary(row.closest('.cc-tools'));
      break;
    }
    case 'toolError': {
      // سجل نسخة قديمة
      const g = ccToolGroup(feed);
      const row = ccToolRow({ name: 'error', label: `خطأ: ${String(e.text).slice(0, 160)}` });
      row.classList.remove('run', 'ok');
      row.classList.add('err');
      g.querySelector('.cc-tools-list').appendChild(row);
      ccGroupSummary(g);
      break;
    }
    case 'plan':
      ccPlan(e.items || []);
      break;
    case 'ctx':
      CC.ctx = e.ctx || 0;
      ccPaintCtx();
      return;
    case 'init':
      if (e.model) $('#claude-new').title = e.model;
      return;
    case 'compacting':
      feed.insertAdjacentHTML('beforeend', `<div class="cc-sys">نلخّص المحادثة أول (كانت ${fmtK(e.ctx)})…</div>`);
      break;
    case 'compact':
      feed.insertAdjacentHTML('beforeend', `<div class="cc-sys">انلخصت المحادثة: من ${fmtK(e.pre)} إلى ${fmtK(e.post)} توكن. الشغل نفسه محفوظ بالملفات.</div>`);
      CC.ctx = e.post || 0;
      ccPaintCtx();
      break;
    case 'result': {
      if (e.usage) {
        if (e.usage.ctx) CC.ctx = e.usage.ctx;
        if (e.usage.window) CC.window = e.usage.window;
        ccPaintCtx();
      }
      // الأدوات الي ما وصلت نتيجتها (وگفه المستخدم مثلاً)
      for (const row of CC.tools.values()) row.classList.remove('run'), row.classList.add('ok');
      CC.tools.clear();
      feed.querySelectorAll('.cc-tools').forEach((g) => g.dataset.st === 'run' && ccGroupSummary(g));
      if (e.isError) {
        ccError(feed, e);
        break;
      }
      const t = e.turnUsage || {};
      const parts = [e.ms ? ccSecs(e.ms) : '', t.tout ? `↓ ${fmtK(t.tout)}` : '', t.tin || t.cr ? `↑ ${fmtK((t.tin || 0) + (t.cr || 0) + (t.cw || 0))}` : ''].filter(Boolean);
      feed.insertAdjacentHTML('beforeend', `<div class="cc-turn"><span>خلص الدور${parts.length ? ' · ' + parts.join(' · ') : ''}</span></div>`);
      break;
    }
    case 'error':
      ccError(feed, e);
      break;
    default:
      // 1.2: بطاقات الموافقة وسطور النظام (chat2.js)
      if (typeof ccExtra === 'function' && ccExtra(e, feed)) break;
      return;
  }
  if (near || e.type === 'user') feed.scrollTop = feed.scrollHeight;
  ccStatus();
}
// 1.3: الخطأ ينشرح بالعربي، والنص الأصلي (إنگليزي) يبقى مطوي للدعم
function ccError(feed, e) {
  const d = document.createElement('div');
  d.className = 'cc-err';
  if (e.needsLogin) {
    d.innerHTML = 'حساب Claude يحتاج تسجيل دخول.<br><button class="login-btn">تسجيل الدخول</button>';
  } else if (e.friendly) {
    d.innerHTML = `<div class="cc-err-t"></div>${e.text && e.text !== e.friendly ? '<details class="cc-err-raw"><summary>تفاصيل الخطأ</summary><pre></pre></details>' : ''}`;
    d.querySelector('.cc-err-t').textContent = e.friendly;
    const pre = d.querySelector('pre');
    if (pre) pre.textContent = e.text;
  } else d.textContent = e.text || 'صار خطأ';
  feed.appendChild(d);
}
// app.js يستدعي addFeed: نخليه يرسم بالواجهة الجديدة
addFeed = ccAdd;

$('#feed').addEventListener('click', (e) => {
  const sum = e.target.closest('.cc-tools-sum');
  if (sum) return sum.parentElement.classList.toggle('open');
  const line = e.target.closest('.cc-tool-line');
  if (line) {
    const row = line.parentElement;
    if (row.querySelector('.cmd').textContent || row.querySelector('.out').textContent) row.classList.toggle('open');
  }
});

// ---------- خطة العمل ----------
function ccPlan(items) {
  CC.plan = items;
  const box = $('#cc-plan');
  if (!items.length) return show(box, false);
  const done = items.filter((t) => t.status === 'completed').length;
  const cur = items.find((t) => t.status === 'in_progress');
  $('#cc-plan-n').textContent = `${done}/${items.length}`;
  $('#cc-plan-cur').textContent = cur ? cur.activeForm || cur.content : done === items.length ? 'خلصت كلها' : '';
  $('#cc-plan-list').innerHTML = items.map((t) => `<li class="${t.status}"><span class="box">${t.status === 'completed' ? '✓' : t.status === 'in_progress' ? '' : ''}</span><span class="t">${esc(t.content)}</span></li>`).join('');
  // مفتوحة إذا أكو مكان بالشريط، وإلا سطر واحد بالخطوة الحالية (تفتحها بكلك)
  const open = CC.planOpen != null ? CC.planOpen : $('#side-claude').clientHeight > 560;
  box.classList.toggle('open', open);
  box.classList.toggle('all-done', done === items.length);
  show(box, true);
}
$('#cc-plan-head').onclick = () => {
  CC.planOpen = !$('#cc-plan').classList.contains('open');
  $('#cc-plan').classList.toggle('open', CC.planOpen);
};

// ---------- حجم السياق ----------
function ccPaintCtx() {
  const pct = Math.min(100, (CC.ctx / CC.window) * 100);
  $('#cc-ctx-txt').textContent = CC.ctx ? `السياق ${fmtK(CC.ctx)} / ${ccWin(CC.window)}` : `السياق ${ccWin(CC.window)}`;
  $('#cc-ctx-fill').style.width = `${pct}%`;
  const box = $('#cc-ctx');
  box.classList.toggle('warn', pct >= 80);
  box.title = `حجم المحادثة الي يقراها Claude بكل دور: ${fmtK(CC.ctx)} من ${ccWin(CC.window)} توكن (${pct.toFixed(0)}%).\n${CC.window >= 1e6 ? 'Claude يلخّص المحادثة بس لما تقرب تمتلي.' : 'وضع التوفير: Claude يلخّص المحادثة عند 140 ألف.'}\nتغيّرها من الإعدادات ← حساب Claude.`;
}

// ---------- سطر الحالة (مثل Claude Code) ----------
function ccStatus() {
  const running = S.claudeState === 'running';
  show($('#cc-status'), running);
  if (!running) {
    clearInterval(CC.timer);
    CC.timer = null;
    CC.turnAt = 0;
    return;
  }
  if (!CC.turnAt) CC.turnAt = Date.now();
  if (!CC.timer) CC.timer = setInterval(ccTick, 130);
  ccTick();
}
function ccTick() {
  CC.spinI = (CC.spinI + 1) % CC_SPIN.length;
  $('#cc-spin').textContent = CC_SPIN[CC.spinI];
  const cur = CC.plan.find((t) => t.status === 'in_progress');
  $('#cc-st-txt').textContent = (cur && (cur.activeForm || cur.content)) || CC.activity || 'يشتغل…';
  $('#cc-st-meta').textContent = `${ccSecs(Date.now() - CC.turnAt)}${CC.ctx ? ` · السياق ${fmtK(CC.ctx)}` : ''}`;
}
ts.on('claude:state', (s) => {
  if (s === 'running' && !CC.turnAt) CC.activity = 'يفكّر…';
  setTimeout(ccStatus, 0);
});
$('#cc-stop').onclick = () => ts.interrupt();
// Esc وأنت بشريط Claude يوگّف Claude (مثل Claude Code)
document.addEventListener(
  'keydown',
  (e) => {
    if (e.key !== 'Escape' || S.claudeState !== 'running' || document.querySelector('dialog[open]')) return;
    if (!document.activeElement || !document.activeElement.closest('#side-claude')) return;
    e.preventDefault();
    e.stopPropagation();
    ts.interrupt();
    toast('وقّفت Claude. اكتب ملاحظتك أو اضغط كمّل.');
  },
  true,
);

// ---------- الموديل والتفكير من شريط الكتابة ----------
const CC_MODELS = [['claude-opus-5-6', 'Opus 5.6'], ['claude-sonnet-5-6', 'Sonnet 5.6'], ['claude-opus-5-5', 'Opus 5.5'], ['claude-sonnet-5-5', 'Sonnet 5.5'], ['claude-haiku-5-5', 'Haiku 5.5'], ['claude-fable-5-2', 'Fable 5.2']];
const CC_EFFORT = [['low', 'تفكير منخفض'], ['medium', 'تفكير متوسط'], ['high', 'تفكير عالي'], ['xhigh', 'تفكير عالي جداً'], ['max', 'تفكير أقصى']];
$('#cc-model').innerHTML = CC_MODELS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
$('#cc-effort').innerHTML = CC_EFFORT.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
async function ccLoadPrefs() {
  const s = await ts.getSettings().catch(() => null);
  if (!s) return;
  if (s.model) $('#cc-model').value = s.model;
  if (s.effort) $('#cc-effort').value = s.effort;
  CC.window = s.ctxMode === 'saver' ? 140000 : 1000000;
  ccPaintCtx();
}
$('#cc-model').onchange = async () => {
  await ts.setClaudeModel({ model: $('#cc-model').value });
  toast(`الموديل: ${$('#cc-model').selectedOptions[0].textContent}${S.claudeState === 'running' ? ' (من الدور الجاي)' : ''}`);
};
$('#cc-effort').onchange = async () => {
  await ts.setClaudeModel({ effort: $('#cc-effort').value });
  toast(`${$('#cc-effort').selectedOptions[0].textContent}: ينطبق من الجلسة الجاية`);
};

// ---------- فتح حلقة ----------
function chatReset(data) {
  CC.tools.clear();
  CC.plan = [];
  CC.activity = '';
  CC.turnAt = 0;
  CC.ctx = (data && data.usage && data.usage.ctx) || 0;
  CC.replay = true;
  show($('#cc-plan'), false);
  ccLoadPrefs();
}
function chatAfterReplay() {
  CC.replay = false;
  $$('#feed .cc-tool.run').forEach((r) => (r.classList.remove('run'), r.classList.add('ok')));
  $$('#feed .cc-tools').forEach(ccGroupSummary);
  CC.tools.clear();
  ccPaintCtx();
  ccStatus();
}
ccLoadPrefs();
// الإعدادات تسكّرت: الموديل ونافذة السياق يمكن تغيّرن
new MutationObserver(() => !$('#dlg-settings').open && ccLoadPrefs()).observe($('#dlg-settings'), { attributes: true, attributeFilter: ['open'] });
