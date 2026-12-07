// TinyStudio 0.6: معالج البداية، قناة جديدة، البيئة، التحديثات، وتبويبات الإعدادات
// يخلي البرنامج جاهز لأي شخص: حسابه بـ Claude، مجلد قناته وستايلها، والبرامج الي يحتاجها

// ================= البيئة (مشتركة بين المعالج والإعدادات) =================
const ENV = { data: null, busy: null, boxes: new Set() };
async function renderEnv(box, opts = {}) {
  ENV.boxes.add(box);
  if (!ENV.data || opts.refresh) {
    box.innerHTML = '<div class="env-loading"><span class="mini-spin"></span> فحص البرامج بالجهاز…</div>';
    ENV.data = await ts.envCheck();
  }
  paintEnv(box);
}
function paintEnv(box) {
  const d = ENV.data;
  if (!d) return;
  const missing = d.items.filter((i) => !i.ok && i.required);
  const rows = d.items
    .map((i) => {
      const needOk = !i.needs || d.items.find((x) => x.id === i.needs).ok;
      const st = i.ok ? `<span class="env-st ok">${icon('check')}${esc(i.version || 'جاهز')}</span>` : `<span class="env-st ${i.required ? 'bad' : 'opt'}">${i.required ? 'ناقص' : 'اختياري'}</span>`;
      const btn = i.ok ? '' : `<button class="small-btn ${i.required ? 'primary' : ''}" data-env="${i.id}" ${ENV.busy || !needOk ? 'disabled' : ''}>${ENV.busy === i.id ? '<span class="mini-spin"></span> يثبت…' : needOk ? 'تثبيت' : `ثبّت ${esc(d.items.find((x) => x.id === i.needs).name)} أول`}</button>`;
      return `<div class="env-row ${i.ok ? 'ok' : ''}"><div class="env-name"><b>${esc(i.name)}</b><span>${esc(i.need)}</span></div>${st}${btn}</div>`;
    })
    .join('');
  box.innerHTML = `<div class="env-list">${rows}</div>
    <div class="env-actions">${missing.length ? `<button class="primary" data-env="__all" ${ENV.busy ? 'disabled' : ''}>${icon('download')}ثبّت كل الضروري (${missing.length})</button>` : `<span class="env-allok">${icon('check')}كل الضروري موجود</span>`}
      <button class="ghost small-btn" data-env="__refresh" ${ENV.busy ? 'disabled' : ''}>${icon('refresh')}إعادة الفحص</button>${d.winget ? '' : '<span class="muted small">ما لگيت winget: نزّل «App Installer» من متجر مايكروسوفت حتى التثبيت التلقائي يشتغل.</span>'}</div>
    <pre class="env-log ${box.dataset.log ? '' : 'hidden'}">${esc(box.dataset.log || '')}</pre>`;
  paintIcons(box);
}
async function envInstall(id) {
  ENV.busy = id;
  ENV.boxes.forEach((b) => ((b.dataset.log = ''), paintEnv(b)));
  const ok = await ts.envInstall(id);
  ENV.busy = null;
  ENV.data = await ts.envCheck();
  ENV.boxes.forEach((b) => paintEnv(b));
  if (id === 'engine' && ok) S.engineInstalled = true;
  return ok;
}
async function envInstallAll() {
  const order = ['node', 'ffmpeg', 'python', 'engine'];
  for (const id of order) {
    const it = ENV.data.items.find((x) => x.id === id);
    if (it && !it.ok && (it.required || id === 'engine' || id === 'python')) {
      const ok = await envInstall(id);
      if (!ok && it.required) return toast(`ما اكتمل تثبيت ${it.name}. شوف السجل`, true);
    }
  }
  toast('خلص تجهيز البيئة');
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-env]');
  if (!b || b.disabled) return;
  const id = b.dataset.env;
  if (id === '__refresh') return ENV.boxes.forEach((x) => renderEnv(x, { refresh: true }));
  if (id === '__all') return envInstallAll();
  envInstall(id);
});
ts.on('env:log', ({ line }) => {
  ENV.boxes.forEach((b) => {
    b.dataset.log = ((b.dataset.log || '') + line + '\n').slice(-6000);
    const pre = b.querySelector('.env-log');
    if (pre) {
      pre.textContent = b.dataset.log;
      show(pre, true);
      pre.scrollTop = pre.scrollHeight;
    }
  });
});

// ================= التحديثات =================
let UPD = { state: 'idle' };
function updText(u) {
  return {
    checking: 'يفحص التحديثات…',
    none: 'عندك آخر نسخة.',
    available: `أكو نسخة جديدة ${u.next || ''}، تنزل الحين…`,
    downloading: `ينزّل النسخة ${u.next || ''}: ${u.percent || 0}%`,
    ready: `النسخة ${u.next || ''} جاهزة. أعد التشغيل حتى تتثبت.`,
    error: `ما گدر يفحص التحديثات: ${u.message || ''}`,
    unconfigured: 'هاي النسخة مبنية بدون مكان تحديثات.',
    dev: 'التحديث التلقائي يشتغل بالنسخة المثبتة (exe) بس، مو من الكود.',
    idle: 'التحديث التلقائي شغال.',
  }[u.state] || '';
}
function paintUpdates() {
  const u = UPD;
  const pill = $('#upd-pill');
  const showPill = ['available', 'downloading', 'ready'].includes(u.state);
  show(pill, showPill);
  pill.classList.toggle('ready', u.state === 'ready');
  $('#upd-text').textContent = u.state === 'ready' ? `تحديث ${u.next} جاهز: أعد التشغيل` : u.state === 'downloading' ? `تحديث ${u.next}: ${u.percent || 0}%` : `تحديث ${u.next || ''}`;
  show($('#st-upd-dot'), u.state === 'ready');
  const box = $('#st-upd');
  if (!box) return;
  box.innerHTML = `<div class="upd-card"><img src="assets/icon-64.png" alt="" /><div><b>TinyStudio ${esc(u.version || S.version || '')}</b><span>${esc(updText(u))}</span>
      ${u.state === 'downloading' ? `<div class="upd-bar"><i style="width:${u.percent || 0}%"></i></div>` : ''}</div></div>
    ${u.notes ? `<div class="upd-notes"><b>الجديد بـ ${esc(u.next || '')}</b><div class="md">${md(u.notes)}</div></div>` : ''}
    <div class="ins-actions">${u.state === 'ready' ? `<button class="primary" id="upd-install">${icon('refresh')}أعد التشغيل وثبّت ${esc(u.next)}</button>` : ''}
      ${['idle', 'none', 'error'].includes(u.state) ? `<button id="upd-check">${icon('refresh')}افحص الحين</button>` : ''}</div>
    <p class="muted small">التحديثات تنزل بالخلفية من صفحة إصدارات TinyStudio، وتتثبت أول ما تعيد تشغيل البرنامج. إعداداتك وقنواتك وحلقاتك تبقى مثل ما هي.</p>`;
  paintIcons(box);
  const ins = $('#upd-install');
  if (ins) ins.onclick = () => ts.installUpdate();
  const chk = $('#upd-check');
  if (chk) chk.onclick = () => ts.checkUpdate();
}
ts.on('update:status', (u) => {
  const was = UPD.state;
  UPD = u;
  paintUpdates();
  if (u.state === 'ready' && was !== 'ready') toast(`النسخة ${u.next} نزلت. أعد تشغيل TinyStudio حتى تتثبت.`);
});
$('#upd-pill').onclick = () => (UPD.state === 'ready' ? ts.installUpdate() : openSettings('updates'));
ts.updateState().then((u) => ((UPD = u), paintUpdates()));

// ================= قناة جديدة =================
let ncParent = '';
function openNewChannel() {
  if (S.settings && S.settings.channelDir && !needPro('channels')) return;
  ['#nc-name', '#nc-desc', '#nc-look', '#nc-colors', '#nc-pacing'].forEach((s) => ($(s).value = ''));
  $('#nc-format').value = 'horizontal';
  $('#nc-fps').value = '30';
  ncParent = (S.settings && S.settings.projectsRoot) || '';
  $('#nc-parent').textContent = ncParent ? `${ncParent}\\Channels` : 'اختار مجلد';
  show($('#nc-error'), false);
  $('#dlg-newch').showModal();
  $('#nc-name').focus();
}
$('#nc-pick').onclick = async () => {
  const p = await ts.pickFolder('وين أحفظ مجلد القناة');
  if (p) (ncParent = p), ($('#nc-parent').textContent = p);
};
$('#nc-cancel').onclick = () => $('#dlg-newch').close();
$('#nc-create').onclick = async () => {
  const name = $('#nc-name').value.trim();
  const err = $('#nc-error');
  if (!name) return (err.textContent = 'اكتب اسم القناة'), show(err, true);
  if (!ncParent) return (err.textContent = 'اختار وين ينحفظ المجلد'), show(err, true);
  const parent = $('#nc-parent').textContent.endsWith('\\Channels') ? `${ncParent}\\Channels` : ncParent;
  try {
    const info = { name, description: $('#nc-desc').value, look: $('#nc-look').value, colors: $('#nc-colors').value, pacing: $('#nc-pacing').value, format: $('#nc-format').value, fps: +$('#nc-fps').value };
    const r = await ts.createChannel(parent, info);
    $('#dlg-newch').close();
    await loadAppState();
    toast(`انسوت قناة «${name}». حط خطوطها بمجلد fonts وصورها بـ assets، وعدّل CLAUDE.md براحتك.`);
    if ($('#dlg-welcome').open) renderWelcome();
    else if (S.view === 'home') renderHome();
    else if (S.view === 'channel') renderChannel();
    return r;
  } catch (e) {
    err.textContent = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    show(err, true);
  }
};

// ================= تبديل القناة =================
async function switchChannel(dir) {
  if (!needPro('channels')) return;
  await ts.setSettings({ channelDir: dir });
  await loadAppState();
  S.ep = null;
  updateTabs();
  toast(`القناة: ${S.channel ? S.channel.title : 'بدون قناة'}`);
  if (S.view === 'channel') renderChannel();
  else showView('home');
}
function openChannelSwitcher(e) {
  const list = (S.settings.recentChannels || []).filter((d) => !S.channel || d.toLowerCase() !== S.channel.dir.toLowerCase());
  openMenu(e.clientX, e.clientY, [
    ...list.map((d) => ({ label: d.split(/[\\/]/).pop(), icon: 'building', key: '', fn: () => switchChannel(d) })),
    '-',
    { label: 'مجلد قناة ثاني…', icon: 'folder', fn: pickChannel },
    { label: 'قناة جديدة…', icon: 'plus', fn: openNewChannel },
    { label: 'بدون قناة', fn: () => switchChannel('') },
  ]);
}

// ================= الإعدادات بتبويبات =================
function selectSettingsTab(name) {
  $$('#st-tabs [data-st]').forEach((b) => b.classList.toggle('on', b.dataset.st === name));
  $$('#dlg-settings .st-page').forEach((p) => show(p, p.dataset.page === name));
  if (name === 'env') renderEnv($('#st-env'));
  if (name === 'updates') ts.updateState().then((u) => ((UPD = u), paintUpdates()));
  if (name === 'license') ts.licenseStatus().then((l) => ((LIC = l), paintLicense()));
  if (name === 'claude') loadLimits(false);
}
$('#st-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-st]');
  if (b) selectSettingsTab(b.dataset.st);
});
function fillChannelTab() {
  const c = S.channel;
  $('#st-ch-type').innerHTML = c
    ? `<span class="chip gold">${MODE_NAME[S.mode] || ''}</span><span class="chip">${c.skills.length} سكلز</span>${S.mode === 'style' ? `<span class="chip">${(c.styleFonts || []).length} خطوط</span><span class="chip">${esc((c.docs || []).join('، ') || 'بدون CLAUDE.md')}</span>` : ''}`
    : '<span class="chip">بدون قناة</span>';
  show($('#st-ch-config'), S.mode === 'style');
  if (S.mode === 'style') {
    const cfg = c.config || {};
    $('#st-ch-name').value = cfg.name || c.title || '';
    $('#st-ch-format').value = cfg.format || 'horizontal';
    $('#st-ch-fps').value = String(cfg.fps || 30);
    $('#st-ch-desc').value = cfg.description || '';
  }
  const rec = (S.settings.recentChannels || []).filter((d) => !c || d.toLowerCase() !== c.dir.toLowerCase());
  $('#st-recent').innerHTML = rec.length ? rec.map((d) => `<div class="recent-row"><span class="mono ltr">${esc(d)}</span><button class="small-btn" data-recent="${esc(d)}">فتح</button></div>`).join('') : '<span class="muted small">ما في.</span>';
}
$('#st-recent').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-recent]');
  if (!b) return;
  await switchChannel(b.dataset.recent);
  fillChannelTab();
  $('#st-channel').textContent = (S.settings && S.settings.channelDir) || 'ما محدد';
  draft.channelDir = S.settings.channelDir || '';
});
$('#st-ch-guide').onclick = () => ts.openChannelGuide();
$('#st-ch-new').onclick = () => openNewChannel();
const _openSettings = openSettings;
openSettings = async function (tab) {
  await _openSettings();
  $('#st-ver').textContent = `النسخة ${S.version || ''}`;
  $('#st-autoupdate').checked = S.settings.autoUpdate !== false;
  $('#st-reports').value = S.settings.reportErrors || 'ask';
  $('#st-stats').checked = S.settings.shareStats !== false;
  fillChannelTab();
  selectSettingsTab(typeof tab === 'string' ? tab : 'general');
};
$('#st-save').addEventListener('click', async () => {
  await ts.setSettings({ autoUpdate: $('#st-autoupdate').checked, reportErrors: $('#st-reports').value, shareStats: $('#st-stats').checked });
  if (S.mode === 'style' && S.channel) {
    const cfg = S.channel.config || {};
    const next = { name: $('#st-ch-name').value.trim() || S.channel.title, format: $('#st-ch-format').value, fps: +$('#st-ch-fps').value, description: $('#st-ch-desc').value.trim() };
    if (next.name !== (cfg.name || S.channel.title) || next.format !== (cfg.format || 'horizontal') || next.fps !== (cfg.fps || 30) || next.description !== (cfg.description || '')) {
      const r = await ts.setChannelConfig(next);
      if (r) (S.channel = r.channel), (S.mode = r.mode);
      if (S.view === 'home') renderHome();
    }
  }
});

// ================= معالج البداية =================
const WL = { step: 0, poll: null };
const WL_STEPS = 5;
function openWelcome(step = 0) {
  WL.step = step;
  $('#wl-ver').textContent = S.version ? `النسخة ${S.version}` : '';
  renderWelcome();
  if (!$('#dlg-welcome').open) $('#dlg-welcome').showModal();
}
function stopPoll() {
  clearInterval(WL.poll);
  WL.poll = null;
}
async function renderWelcome() {
  const body = $('#wl-body');
  $$('#wl-steps li').forEach((li) => {
    const i = +li.dataset.s;
    li.classList.toggle('on', i === WL.step);
    li.classList.toggle('done', i < WL.step);
  });
  show($('#wl-back'), WL.step > 0 && WL.step < WL_STEPS - 1);
  show($('#wl-skip'), WL.step > 0 && WL.step < WL_STEPS - 1);
  $('#wl-next').textContent = WL.step === 0 ? 'يلا نبدي' : WL.step === WL_STEPS - 1 ? 'افتح TinyStudio' : 'التالي';
  stopPoll();
  if (WL.step === 0) {
    body.innerHTML = `<div class="wl-hero"><img src="assets/icon.png" alt="" /><h1>أهلاً بيك بـ TinyStudio</h1>
      <p>استوديو مونتاج يشتغل وية Claude: تنطيه السكربت والصوت، وClaude يبني الحلقة بالكود قدامك، وإنت تعدّل كل شي بالتايملاين مثل بريمير.</p>
      <div class="wl-points"><div>${icon('sparkle')}<b>حسابك بـ Claude</b><span>كل شخص يدخل بحسابه</span></div><div>${icon('building')}<b>ستايل قناتك</b><span>تعليماتها وخطوطها وسكلزها</span></div><div>${icon('tool')}<b>تجهيز تلقائي</b><span>البرامج الي يحتاجها تنثبت بضغطة</span></div></div></div>`;
  } else if (WL.step === 1) {
    const a = await refreshAuth();
    body.innerHTML = `<h2>حساب Claude</h2><p class="muted">TinyStudio يستخدم Claude Code الموجود داخله. سجّل دخول بحسابك (اشتراك Claude)، أو حط مفتاح API إذا عندك.</p>
      <div class="wl-card ${a.loggedIn ? 'ok' : ''}"><div class="wl-card-st">${a.loggedIn ? `${icon('check')}<b>متصل${a.email ? ': ' + esc(a.email) : ''}</b><span>${a.method === 'apiKey' ? 'بمفتاح API' : 'بحساب Claude'}</span>` : '<b>مو مسجّل دخول</b><span>اضغط الزر، يفتح المتصفح، تدخل بحسابك، وترجع هنا.</span>'}</div>
        ${a.loggedIn ? '' : `<button class="primary" id="wl-login">${icon('sparkle')}تسجيل الدخول بحسابي</button>`}</div>
      <details class="wl-more"><summary>عندي مفتاح API بدل الحساب</summary><div class="path-row"><input id="wl-key" type="password" placeholder="sk-ant-…" /><button id="wl-key-save">حفظ</button></div><small class="muted">المفتاح ينحفظ مشفّر بجهازك بس.</small></details>`;
    paintIcons(body);
    const lb = $('#wl-login');
    if (lb)
      lb.onclick = async () => {
        await login();
        // نراقب لحد ما يكمل الدخول بالمتصفح
        WL.poll = setInterval(async () => {
          const s = await ts.authStatus();
          if (s.loggedIn) stopPoll(), renderWelcome();
        }, 3000);
      };
    $('#wl-key-save').onclick = async () => {
      const k = $('#wl-key').value.trim();
      if (!k) return;
      await ts.setSettings({ apiKey: k });
      renderWelcome();
    };
  } else if (WL.step === 2) {
    const c = S.channel;
    body.innerHTML = `<h2>قناتك</h2><p class="muted">TinyStudio يشتغل بستايل قناتك. اختار مجلدها، أو سوّي قناة جديدة بستايلك، أو كمّل بدون قناة.</p>
      ${c ? `<div class="wl-card ok"><div class="wl-card-st">${icon('check')}<b>${esc(c.title)}</b><span class="mono ltr">${esc(c.dir)}</span><span>${MODE_NAME[S.mode]}: ${S.mode === 'studio' ? 'TinyStudio يشتغل داخل الاستوديو بخط إنتاجه' : `${(c.docs || []).length ? 'التعليمات ' + esc(c.docs.join('، ')) : 'ما بيه CLAUDE.md بعد'}، ${c.skills.length} سكلز، ${(c.styleFonts || []).length} خطوط`}</span></div></div>` : ''}
      <div class="wl-choices"><button id="wl-pick">${icon('folder')}<b>${c ? 'مجلد قناة ثاني' : 'عندي مجلد قناة'}</b><span>استوديو Remotion كامل، أو مجلد بيه تعليمات القناة وخطوطها وصورها</span></button>
        <button id="wl-newch">${icon('plus')}<b>قناة جديدة</b><span>تكتب اسمها وستايلها، وTinyStudio يجهز المجلد</span></button>
        ${c ? '' : `<button id="wl-nochan">${icon('film')}<b>بدون قناة الحين</b><span>حلقات بستايل وثائقي نظيف، وتختار قناة بعدين</span></button>`}</div>`;
    paintIcons(body);
    $('#wl-pick').onclick = async () => (await pickChannel(), renderWelcome());
    $('#wl-newch').onclick = () => openNewChannel();
    const nc = $('#wl-nochan');
    if (nc) nc.onclick = () => ((WL.step = 3), renderWelcome());
  } else if (WL.step === 3) {
    body.innerHTML = `<h2>البيئة</h2><p class="muted">البرامج الي يحتاجها TinyStudio وClaude على هذا الجهاز. اضغط «ثبّت كل الضروري» والباقي عليه. ممكن ويندوز يطلب موافقة لكل برنامج.</p><div class="env-box" id="wl-env"></div>`;
    renderEnv($('#wl-env'));
  } else {
    const c = S.channel;
    const items = ENV.data ? ENV.data.items.filter((i) => i.required && !i.ok) : [];
    body.innerHTML = `<div class="wl-hero"><img src="assets/icon.png" alt="" /><h1>جاهز</h1>
      <div class="wl-summary"><div class="${S.auth && S.auth.loggedIn ? 'ok' : 'warn'}">${icon(S.auth && S.auth.loggedIn ? 'check' : 'alert')}حساب Claude: ${S.auth && S.auth.loggedIn ? 'متصل' : 'مو مسجّل (تگدر من الإعدادات)'}</div>
        <div class="ok">${icon('building')}القناة: ${c ? esc(c.title) + ' (' + MODE_NAME[S.mode] + ')' : 'بدون قناة'}</div>
        <div class="${items.length ? 'warn' : 'ok'}">${icon(items.length ? 'alert' : 'check')}البيئة: ${items.length ? 'ناقص ' + items.map((i) => esc(i.name)).join('، ') : 'جاهزة'}</div></div>
      <p class="muted">اضغط «حلقة جديدة» وحط السكربت والصوت. كل الإعدادات تلگاها بزر الترس فوق.</p></div>`;
    paintIcons(body);
  }
}
$('#wl-next').onclick = async () => {
  if (WL.step >= WL_STEPS - 1) {
    stopPoll();
    await ts.setSettings({ onboarded: true });
    await loadAppState();
    $('#dlg-welcome').close();
    showView('home');
    return;
  }
  WL.step++;
  renderWelcome();
};
$('#wl-back').onclick = () => ((WL.step = Math.max(0, WL.step - 1)), renderWelcome());
$('#wl-skip').onclick = () => ((WL.step = Math.min(WL_STEPS - 1, WL.step + 1)), renderWelcome());
$('#dlg-welcome').addEventListener('cancel', (e) => e.preventDefault());

// النسخة بالشريط العلوي
(async () => {
  const st = await ts.appState();
  S.version = st.version;
  $('#app-ver').textContent = st.version ? st.version.replace(/\.0$/, '') : '';
  // أول تشغيل بجهاز جديد: معالج البداية
  if (st.settings && !st.settings.onboarded) openWelcome(0);
})();

// ---------- الاشتراك ----------
let LIC = null;
const licDate = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
};
function licAgo(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 90) return 'هسه';
  if (s < 3600) return `قبل ${Math.round(s / 60)} دقيقة`;
  if (s < 86400) return `قبل ${Math.round(s / 3600)} ساعة`;
  return `قبل ${Math.round(s / 86400)} يوم`;
}
function paintLicense() {
  const box = $('#st-lic');
  if (!box || !LIC) return;
  const l = LIC;
  if (!l.enforced) {
    box.innerHTML = `<div class="upd-card"><img src="assets/icon-64.png" alt="" /><div><b>نسخة التطوير</b><span>هذي النسخة تشتغل من الكود مباشرة، وما تحتاج اشتراك.</span></div></div>`;
    return;
  }
  const until = l.expires ? `ينتهي ${licDate(l.expires)} · باقي ${daysAr(l.daysLeft)}` : 'مدى الحياة';
  const pro = (l.tier || 'pro') === 'pro';
  const feats = Object.keys(FEATURE_LABEL)
    .map((f) => `<span class="feat-chip ${feat(f) ? 'on' : 'off'}">${icon(feat(f) ? 'check' : 'lock')}${esc(FEATURE_LABEL[f])}</span>`)
    .join('');
  box.innerHTML = `<div class="upd-card${l.daysLeft != null && l.daysLeft <= 3 ? ' warn' : ''}"><img src="assets/icon-64.png" alt="" /><div><b>الباقة ${pro ? 'الاحترافية' : 'العادية'} · ${esc(l.plan || '')}</b><span>${until}</span></div><span class="tier-tag ${pro ? 'pro' : ''}">${pro ? 'PRO' : 'BASIC'}</span></div>
    <div class="feat-list">${feats}</div>
    ${l.ref && l.ref.code ? `<div class="ref-card"><div class="ref-top"><span class="ref-ic">${icon('sparkle')}</span><div><b>ادعُ أصدقائك وخذ أيام مجانية</b><span>كل صديق يشترك بكود دعوتك تاخذ ${daysAr(l.ref.get || 0)}، وهو ياخذ ${daysAr(l.ref.give || 0)} هدية.</span></div></div>
      <div class="ref-row"><code class="ref-code">${esc(l.ref.code)}</code><button type="button" class="small-btn" id="ref-copy">نسخ الكود</button><button type="button" class="small-btn primary" id="ref-link">نسخ رابط الدعوة</button></div>
      <div class="muted small">${l.ref.count ? `دعيت ${l.ref.count} ${l.ref.count === 1 ? 'صديق' : 'أصدقاء'} وأخذت ${daysAr(l.ref.days || 0)} لحد هسه.` : 'لحد هسه محد اشترك بدعوتك.'}</div></div>` : ''}
    <div class="lic-grid">
      <div><span>الكود</span><code>${esc(l.masked)}</code></div>
      <div><span>هذا الجهاز</span>${esc(l.device)} · <code>${esc(l.machine)}</code></div>
      <div><span>آخر تحقق</span>${l.lastCheck ? licAgo(l.lastCheck) : '—'}</div>
    </div>
    <div class="ins-actions"><button id="lic-check">${icon('refresh')}تحقق هسه</button><button class="ghost" id="lic-off">${icon('unlock')}شيل الاشتراك من هذا الجهاز</button></div>
    <p class="muted small">الاشتراك مربوط بهذا الجهاز. إذا راح تغيّر حاسبتك أو تنصّب ويندوز من جديد، شيله من هنا أول حتى تگدر تفعّله على الجديدة.</p>`;
  paintIcons(box);
  const rc = $('#ref-copy');
  if (rc) rc.onclick = () => navigator.clipboard.writeText(l.ref.code).then(() => toast('تم نسخ كود الدعوة'));
  const rl = $('#ref-link');
  if (rl)
    rl.onclick = () =>
      navigator.clipboard
        .writeText(`جرّب TinyStudio، استوديو مونتاج يبني الحلقات بالذكاء الاصطناعي. اشترك بكود دعوتي ${l.ref.code} وتاخذ ${daysAr(l.ref.give || 0)} هدية:\n${l.inviteBase}${l.ref.code}`)
        .then(() => toast('تم نسخ رسالة الدعوة ويه الرابط'));
  $('#lic-check').onclick = async (e) => {
    e.currentTarget.disabled = true;
    LIC = await ts.licenseCheck();
    paintLicense();
    toast('تم التحقق من الاشتراك');
  };
  $('#lic-off').onclick = async () => {
    if (!window.confirm('تشيل الاشتراك من هذا الجهاز؟ البرنامج يرجع لصفحة التفعيل، وتگدر تفعّل نفس الكود على جهاز ثاني.')) return;
    const r = await ts.licenseDeactivate();
    if (r.result === 'error') toast(r.error === 'network' ? 'لازم نت حتى تشيل الاشتراك' : 'ما گدرت أشيل الاشتراك', true);
  };
}
// ---------- حدود استخدام Claude ----------
const AR_MONTHS = { jan: 'كانون الثاني', feb: 'شباط', mar: 'آذار', apr: 'نيسان', may: 'أيار', jun: 'حزيران', jul: 'تموز', aug: 'آب', sep: 'أيلول', oct: 'تشرين الأول', nov: 'تشرين الثاني', dec: 'كانون الأول' };
// «Dec 7, 5:09am» ← «7 كانون الأول، 5:09 ص»
function arReset(s) {
  const m = /^(?:([A-Za-z]{3})\w*\s+(\d+),?\s*)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i.exec(String(s || '').trim());
  if (!m) return s || '';
  const time = `${m[3]}${m[4] ? ':' + m[4] : ''} ${m[5].toLowerCase() === 'am' ? 'ص' : 'م'}`;
  return m[1] ? `${m[2]} ${AR_MONTHS[m[1].toLowerCase()] || m[1]}، ${time}` : `اليوم ${time}`;
}
let LIMITS = null;
const limColor = (p) => (p >= 90 ? 'var(--red)' : p >= 70 ? '#ff9f0a' : 'var(--green)');
function limitRow(label, it) {
  if (!it) return '';
  return `<div class="lim-row"><div class="lim-top"><b>${label}</b><span>${it.pct}% مستخدم${it.resets ? ` · يتجدد ${esc(arReset(it.resets))}` : ''}</span></div><div class="lim-bar"><i style="width:${Math.min(100, it.pct)}%;background:${limColor(it.pct)}"></i></div></div>`;
}
function paintLimits() {
  const box = $('#st-limits');
  const mini = $('#limits-mini');
  const l = LIMITS;
  if (box) {
    if (!l) box.innerHTML = '<div class="muted small">نجيب حدود الاستخدام…</div>';
    else if (l.error) box.innerHTML = `<div class="muted small">ما گدرت أجيب حدود الاستخدام: ${esc(l.error)}</div>`;
    else if (l.api || (!l.session && !l.week)) box.innerHTML = '<div class="muted small">تستخدم مفتاح API: ما بيه حدود اشتراك، الدفع حسب الاستهلاك من console.anthropic.com.</div>';
    else
      box.innerHTML = `<div class="lim-head"><b>حدود استخدام حسابك بـ Claude</b><button type="button" class="small-btn ghost" id="lim-refresh">${icon('refresh')}تحديث</button></div>
        ${limitRow('الجلسة الحالية (كل 5 ساعات)', l.session)}${limitRow('الأسبوع (كل الموديلات)', l.week)}${(l.models || []).map((m) => limitRow(`الأسبوع (${esc(m.name)})`, m)).join('')}
        <div class="muted small">الحدود من حسابك بـ Claude نفسه، وتتحدث بعد كل رد. إذا قربت تخلص، خفف مستوى التفكير أو استخدم Sonnet.</div>`;
    const b = $('#lim-refresh');
    if (b) b.onclick = () => loadLimits(true);
  }
  if (mini) {
    const ok = l && !l.error && !l.api && (l.session || l.week);
    show(mini, !!ok);
    if (ok) {
      const worst = Math.max((l.session && l.session.pct) || 0, (l.week && l.week.pct) || 0);
      mini.innerHTML = `<span class="dot" style="background:${limColor(worst)}"></span>${l.session ? `الجلسة ${l.session.pct}%` : ''}${l.session && l.week ? ' · ' : ''}${l.week ? `الأسبوع ${l.week.pct}%` : ''}`;
    }
  }
}
async function loadLimits(force) {
  if (force && $('#st-limits')) $('#st-limits').innerHTML = '<div class="muted small">نجيب حدود الاستخدام…</div>';
  try {
    LIMITS = await ts.claudeLimits(force);
  } catch (e) {
    LIMITS = { error: String(e.message || e) };
  }
  paintLimits();
}
ts.on('claude:limits', (l) => ((LIMITS = l), paintLimits()));
$('#limits-mini').onclick = () => openSettings('claude');
setInterval(() => document.visibilityState === 'visible' && loadLimits(false), 10 * 60e3);
setTimeout(() => loadLimits(false), 6000);

// ---------- تقارير الأخطاء ----------
ts.on('report:ask', (r) => {
  $('#report-msg').textContent = r.count > 1 ? `${r.count} أخطاء، آخرها: ${r.message}` : r.message;
  show($('#report-card'), true);
});
const answerReport = (a, msg) => {
  ts.answerReport(a);
  show($('#report-card'), false);
  if (msg) toast(msg);
};
$('#rep-yes').onclick = () => answerReport({ yes: true }, 'انرسل التقرير. شكراً!');
$('#rep-always').onclick = () => answerReport({ always: true }, 'التقارير راح تنرسل تلقائياً. تگدر تغيّرها من الإعدادات.');
$('#rep-no').onclick = () => answerReport({}, '');

// ---------- استرجاع بعد الطفي ----------
// نحفظ آخر حلقة ومكان المؤشر كل كم ثانية؛ إذا البرنامج انطفى نرجّعك لنفس المكان
let lastMark = '';
setInterval(() => {
  const ep = S.ep && S.ep.id ? { id: S.ep.id, title: S.ep.title, frame: P.frame || 0 } : null;
  const k = JSON.stringify(ep);
  if (k !== lastMark) (lastMark = k), ts.markSession(ep);
}, 3000);
(async () => {
  let rec;
  try {
    rec = await ts.appRecovery();
  } catch {
    return;
  }
  if (!rec || (!rec.crashed && !rec.renderer)) return;
  const last = rec.last;
  if (!last || !last.id) return;
  const back = async () => {
    await openEpisode(last.id, { title: last.title });
    // نرجع المؤشر لمكانه أول ما المعاينة تجهز (كان ينتظر وقت ثابت، وإذا المعاينة تأخرت يضيع)
    const t0 = Date.now();
    const tick = () => {
      if (!S.ep || S.ep.id !== last.id) return;
      if (P.ready && E.edl) return setTimeout(() => seek(last.frame || 0), 300);
      if (Date.now() - t0 < 90e3) setTimeout(tick, 250);
    };
    tick();
  };
  // الواجهة طفت وهي شغالة: نرجع مباشرة؛ البرنامج كله انطفى: نسأل
  if (rec.renderer) return back();
  const bar = $('#ann-bar');
  $('#ann-text').textContent = `البرنامج انطفى آخر مرة وأنت شغال على «${last.title || 'حلقة'}». شغلك محفوظ.`;
  const link = $('#ann-link');
  link.textContent = 'رجّعني لها';
  show(link, true);
  link.onclick = () => (show(bar, false), back());
  $('#ann-close').onclick = () => show(bar, false);
  paintIcons(bar);
  window.__recoveryBar = true;
  show(bar, true);
})();

// الباقة: نحدّث الميزات المفتوحة ونعلّم الأزرار المقفولة
function applyPlan(l) {
  PLAN.enforced = !!(l && l.enforced);
  PLAN.tier = (l && l.tier) || 'pro';
  PLAN.features = l && Array.isArray(l.features) ? l.features : null;
  $$('[data-feat]').forEach((el) => el.toggleAttribute('data-locked', !feat(el.dataset.feat)));
  if (S.sideTab === 'mixer' && typeof renderMixer === 'function') renderMixer();
  if (typeof renderEffectsLibrary === 'function') renderEffectsLibrary();
}
$('#pro-close').onclick = () => $('#dlg-pro').close();
$('#pro-details').onclick = () => ($('#dlg-pro').close(), openSettings('license'));

// شريحة الأيام الباقية بالشريط العلوي (تنخفي إذا الاشتراك مدى الحياة أو بنسخة التطوير)
function paintLicPill() {
  const pill = $('#lic-pill');
  const l = LIC;
  const on = !!(l && l.enforced && l.ok && l.daysLeft != null);
  show(pill, on);
  if (!on) return;
  pill.classList.toggle('warn', l.daysLeft <= 3);
  $('#lic-pill-text').textContent = l.daysLeft > 0 ? `باقي ${daysAr(l.daysLeft)}` : 'ينتهي اليوم';
}
$('#lic-pill').onclick = () => openSettings('license');
ts.on('license:status', (l) => {
  LIC = l;
  applyPlan(l);
  paintLicense();
  paintLicPill();
});

// ---------- إعلانات من لوحة الاشتراكات ----------
// صاحب البرنامج يكتب إعلان باللوحة، ويطلع شريط بأعلى البرنامج لحد ما المشترك يسكّره
async function checkAnnouncement() {
  let info;
  try {
    info = await ts.licenseInfo();
  } catch {
    return;
  }
  const a = info && info.announce;
  const bar = $('#ann-bar');
  if (window.__recoveryBar) return;
  if (!a || !a.text || localStorage.getItem('ts5-ann-seen') === a.id) return show(bar, false);
  $('#ann-text').textContent = a.text;
  const link = $('#ann-link');
  show(link, !!a.link);
  link.onclick = () => ts.openExternal(a.link);
  $('#ann-close').onclick = () => {
    localStorage.setItem('ts5-ann-seen', a.id);
    show(bar, false);
  };
  paintIcons(bar);
  show(bar, true);
}
checkAnnouncement();
setInterval(checkAnnouncement, 3 * 3600 * 1000);
(async () => {
  LIC = await ts.licenseStatus();
  applyPlan(LIC);
  paintLicPill();
  if (LIC.enforced && LIC.daysLeft != null && LIC.daysLeft <= 3) toast(LIC.daysLeft ? `اشتراكك ينتهي بعد ${daysAr(LIC.daysLeft)}. جدده حتى ما ينقفل البرنامج.` : 'اشتراكك ينتهي اليوم. جدده حتى ما ينقفل البرنامج.');
})();
