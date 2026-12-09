// TinyStudio 0.5: الصفحات، المحادثة، المشغّل، التصدير، والاختصارات

// ================= حساب Claude =================
async function refreshAuth() {
  S.auth = await ts.authStatus();
  const pill = $('#auth-pill');
  pill.classList.toggle('ok', !!S.auth.loggedIn);
  pill.classList.toggle('bad', !S.auth.loggedIn);
  $('#auth-text').textContent = S.auth.loggedIn ? (S.auth.method === 'apiKey' ? 'Claude متصل (API)' : 'Claude متصل') : 'سجّل دخول Claude';
  $('#st-auth').textContent = S.auth.loggedIn ? `متصل${S.auth.email ? ': ' + S.auth.email : ''}` : 'غير مسجّل دخول';
  return S.auth;
}
async function login() {
  if (await ts.login()) toast('انفتحت نافذة تسجيل الدخول. كمّل بالمتصفح وارجع هنا.');
  else toast('ما گدرت أفتح تسجيل الدخول', true);
}
async function ensureAuth() {
  if (S.auth && S.auth.loggedIn) return true;
  await refreshAuth();
  if (S.auth.loggedIn) return true;
  toast('لازم تسجّل دخول Claude أول', true);
  login();
  return false;
}
$('#auth-pill').onclick = () => (S.auth && S.auth.loggedIn ? openSettings() : login());
window.addEventListener('focus', () => S.auth && !S.auth.loggedIn && refreshAuth());

// ================= التنقل =================
function showView(name) {
  if (name === 'studio' && !S.ep) return;
  S.view = name;
  ['home', 'channel', 'studio'].forEach((v) => show($(`#view-${v}`), v === name));
  $$('.page-tab').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  $('#crumb').textContent = name === 'studio' && S.ep ? S.ep.title : '';
  if (name === 'home') renderHome();
  if (name === 'channel') renderChannel();
  if (name === 'studio') requestAnimationFrame(() => (E.fitted ? renderTimeline() : fitTimeline()));
}
$$('.page-tab').forEach((b) => (b.onclick = () => showView(b.dataset.view)));
$('#btn-settings').onclick = () => openSettings();
const updateTabs = () => ($('#tab-studio').disabled = !S.ep);
async function loadAppState() {
  const st = await ts.appState();
  S.settings = st.settings;
  S.channel = st.channel;
  S.mode = st.mode;
  S.version = st.version;
}

// ================= الحلقات =================
const MODE_NAME = { studio: 'استوديو كامل', style: 'قناة ستايل', standalone: 'بدون قناة' };
const FORMAT_NAME = { horizontal: 'أفقي 16:9', vertical: 'عمودي 9:16', square: 'مربع 1:1' };
function heroHtml() {
  const c = S.channel;
  if (!c)
    return `<div class="hero-icon">${icon('building')}</div><div class="hero-main"><h1>اختار قناتك</h1><p>TinyStudio يشتغل بستايل قناتك: تعليماتها وخطوطها وصورها وسكلزها. تگدر تختار مجلد قناة موجود، أو تسوي قناة جديدة، أو تشتغل بدون قناة.</p>
      <div class="hero-cards"><button id="hero-pick">${icon('folder')}<b>عندي مجلد قناة</b><span>استوديو كامل أو مجلد ستايل</span></button><button id="hero-newch">${icon('plus')}<b>قناة جديدة</b><span>أكتب الستايل وTinyStudio يجهز المجلد</span></button></div></div>`;
  const chips =
    S.mode === 'studio'
      ? [
          '<span class="chip gold">استوديو كامل</span>',
          c.remotionVersion ? `<span class="chip">Remotion ${esc(c.remotionVersion)}</span>` : '',
          c.fps ? `<span class="chip">${c.fps}fps · ${c.width}×${c.height}</span>` : '',
          `<span class="chip">${c.skills.length} سكلز</span>`,
          c.fonts && c.fonts.length ? `<span class="chip">${c.fonts.length} خطوط</span>` : '',
        ].join('')
      : [
          '<span class="chip gold">قناة ستايل</span>',
          `<span class="chip">${esc(FORMAT_NAME[(c.config && c.config.format) || 'horizontal'])} · ${c.fps || 30}fps</span>`,
          `<span class="chip">${c.skills.length} سكلز</span>`,
          `<span class="chip">${(c.styleFonts || []).length} خطوط</span>`,
          c.docs && c.docs.length ? `<span class="chip">${esc(c.docs.join('، '))}</span>` : '<span class="chip warn">ما بيه ملف تعليمات</span>',
        ].join('');
  const recent = (S.settings && S.settings.recentChannels ? S.settings.recentChannels : []).filter((d) => d.toLowerCase() !== c.dir.toLowerCase());
  return `<div class="hero-icon">${icon('building')}</div><div class="hero-main"><h1>${esc(c.title)}</h1><p class="mono ltr">${esc(c.dir)}</p><div class="chips-row">${chips}</div></div>
    <div class="hero-actions">${S.mode === 'style' ? `<button id="hero-guide">${icon('file')}تعليمات القناة</button>` : ''}<button id="hero-channel">${icon('building')}صفحة القناة</button>${recent.length ? `<button class="ghost" id="hero-switch">${icon('chevron')}تبديل القناة</button>` : ''}</div>`;
}
async function renderHome() {
  $('#channel-hero').innerHTML = heroHtml();
  const pick = $('#hero-pick');
  if (pick) pick.onclick = pickChannel;
  const hc = $('#hero-channel');
  if (hc) hc.onclick = () => showView('channel');
  const hn = $('#hero-newch');
  if (hn) hn.onclick = () => openNewChannel();
  const hg = $('#hero-guide');
  if (hg) hg.onclick = () => ts.openChannelGuide();
  const hs = $('#hero-switch');
  if (hs) hs.onclick = (e) => openChannelSwitcher(e);
  if (S.mode !== 'studio') {
    const eng = await ts.engineStatus();
    S.engineInstalled = eng.installed;
    show($('#engine-banner'), !eng.installed);
  } else show($('#engine-banner'), false);
  show($('#helpers-toggle'), S.mode === 'studio');
  const list = await ts.listEpisodes();
  const items = list.filter((e) => e.isMain || $('#show-helpers').checked);
  const box = $('#episodes');
  if (!items.length) return (box.innerHTML = `<div class="empty"><strong>ابدأ أول حلقة</strong>اضغط «حلقة جديدة»، حط العنوان والسكربت والفويس أوفر، وClaude يبنيها قدامك.</div>`);
  box.innerHTML = items
    .map((e) => {
      const st = e.status === 'delivered' || e.status === 'done' ? ['done', 'مسلّمة'] : e.status ? ['active', 'قيد الإنتاج'] : ['', ''];
      const date = e.updatedAt ? new Date(e.updatedAt).toLocaleDateString('ar-IQ', { day: 'numeric', month: 'short' }) : '';
      const meta = [e.shotsTotal ? `${e.shotsDone}/${e.shotsTotal} لقطة` : '', e.durationSec ? fmtSec(e.durationSec) : '', date].filter(Boolean);
      return `<div class="ep ${e.isMain ? '' : 'helper'}" data-id="${esc(e.id)}">
        <div class="thumb">${e.thumb ? `<img src="${fileUrl(e.thumb)}" alt="" loading="lazy" />` : `<span>${esc((e.title || '?').trim().charAt(0))}</span>`}${st[1] ? `<span class="badge ${st[0]}">${st[1]}</span>` : ''}</div>
        <div class="info"><div class="title">${esc(e.title)}</div>${e.phase ? `<div class="phase">${esc(e.phase)}</div>` : ''}<div class="meta">${meta.map((m) => `<span>${esc(m)}</span>`).join('<span>·</span>')}</div></div></div>`;
    })
    .join('');
}
$('#episodes').onclick = (e) => {
  const c = e.target.closest('.ep');
  if (c) openEpisode(c.dataset.id);
};
$('#show-helpers').onchange = renderHome;
$('#btn-install').onclick = async () => {
  const btn = $('#btn-install');
  const box = $('#engine-log');
  btn.disabled = true;
  box.textContent = '';
  show(box, true);
  const ok = await ts.installEngine();
  btn.disabled = false;
  toast(ok ? 'المحرك جاهز' : 'ما اكتمل التثبيت، شوف السجل', !ok);
  renderHome();
};
ts.on('engine:log', (l) => {
  const box = $('#engine-log');
  box.textContent += l + '\n';
  box.scrollTop = box.scrollHeight;
});
async function pickChannel() {
  if (S.settings && S.settings.channelDir && !needPro('channels')) return;
  const p = await ts.pickFolder('اختار مجلد القناة');
  if (!p) return;
  await ts.setSettings({ channelDir: p });
  await loadAppState();
  toast(S.mode === 'studio' ? 'لگيت استوديو كامل بالقناة. TinyStudio راح يشتغل داخله.' : `قناة ستايل: ${S.channel.docs.length ? 'تعليماتها ' + S.channel.docs.join('، ') : 'ما بيها ملف تعليمات بعد (CLAUDE.md)'}، و${S.channel.skills.length} سكلز، و${(S.channel.styleFonts || []).length} خطوط.`);
  renderHome();
}

// ================= صفحة القناة =================
function renderChannel() {
  const c = S.channel;
  const page = $('#channel-page');
  if (!c) {
    page.innerHTML = `<div class="hero">${heroHtml()}</div>`;
    const pick = $('#hero-pick');
    if (pick) pick.onclick = pickChannel;
    return;
  }
  const studio = S.mode === 'studio';
  const name = (p) => (p ? p.split(/[\\/]/).pop() : '—');
  page.innerHTML = `
    <div class="hero"><div class="hero-icon">${icon('building')}</div><div class="hero-main"><h1>${esc(c.title)}</h1><p class="mono ltr">${esc(c.dir)}</p>
      <div class="chips-row">${studio ? '<span class="chip gold">استوديو كامل: TinyStudio يشتغل داخلها</span>' : '<span class="chip gold">قناة ستايل: الحلقات تنبني بمحرك TinyStudio وبستايل القناة</span>'}</div></div>
      <button id="ch-open">${icon('folder')}فتح المجلد</button><button id="ch-rescan">${icon('refresh')}إعادة الفحص</button><button class="ghost" id="ch-change">تغيير</button></div>
    <div class="cards">
      ${studio ? '' : `<div class="card"><h3>${icon('sparkle')}ستايل القناة</h3><dl class="kv"><dt>الصيغة</dt><dd>${esc(FORMAT_NAME[(c.config && c.config.format) || 'horizontal'])} · ${c.fps || 30}fps</dd><dt>التعليمات</dt><dd>${esc((c.docs || []).join('، ') || 'ما في (سوّي CLAUDE.md)')}</dd><dt>الخطوط</dt><dd>${(c.styleFonts || []).map((f) => esc(f.family.replace(/^TS /, ''))).join('، ') || 'ما في (حطها بمجلد fonts)'}</dd><dt>الملفات</dt><dd>${esc((c.assetDirs || []).join('، ') || '—')}</dd><dt>الحلقات</dt><dd class="mono">TinyStudio/</dd></dl><div class="ins-actions"><button id="ch-guide">${icon('file')}فتح التعليمات</button><button class="ghost" id="ch-settings">${icon('settings')}إعدادات القناة</button></div></div>`}
      <div class="card ${studio ? '' : 'hidden'}"><h3>${icon('studio')}المحرك</h3><dl class="kv"><dt>المسار</dt><dd class="mono">${esc(c.engineDir || '—')}</dd><dt>Remotion</dt><dd>${esc(c.remotionVersion || '—')}</dd><dt>الصورة</dt><dd>${c.fps ? `${c.fps}fps · ${c.width}×${c.height}` : '—'}</dd><dt>المعاينة</dt><dd>${c.canPreview ? 'تشتغل' : 'ما تشتغل'}</dd><dt>الخطوط</dt><dd>${(c.fonts || []).map((f) => esc(f.family.replace(/^TS /, ''))).join('، ') || '—'}</dd></dl></div>
      <div class="card ${studio ? '' : 'hidden'}"><h3>${icon('sparkle')}خط الإنتاج</h3><dl class="kv"><dt>البرومت</dt><dd class="mono">${esc(name(c.promptFile))}</dd><dt>إعداد حلقة</dt><dd class="mono">${c.newEpisodeTool ? 'tools/studio/new_episode.py' : '—'}</dd><dt>الرندر</dt><dd class="mono">${c.renderTool ? 'engine/tools/render.mjs' : '—'}</dd></dl></div>
      <div class="card"><h3>${icon('note')}شلون يشتغل TinyStudio وية قناتك</h3><ul class="how">${
        studio
          ? `<li><b>Claude يشتغل داخل مجلد القناة</b> بقواعدها وأدواتها ومكتبتها.</li><li><b>الحلقة الجديدة</b> تنرسل كـ «${esc(name(c.promptFile))}» مع بطاقة الحلقة.</li><li><b>سكلز القناة</b> تنفعّل تلقائياً.</li><li><b>المونتاج</b>: كل حلقة إلها edit.json بـ films/&lt;slug&gt;/tinystudio، تعدّله بالتايملاين وClaude يگدر يعدّله هم.</li>`
          : '<li><b>Claude يقرا تعليمات القناة</b> (CLAUDE.md وSTYLE.md) بكل حلقة ويلتزم بيها.</li><li><b>سكلز القناة</b> بـ .claude/skills تنفعّل تلقائياً، و<b>خطوطها</b> بمجلد fonts تنحمل بالمعاينة والتصدير.</li><li><b>الحلقات</b> تنحفظ داخل مجلد القناة بـ TinyStudio/.</li>'
      }</ul></div>
      <div class="card"><h3>${icon('tool')}سكلز القناة</h3>${c.skills.map((s) => `<div class="skill"><b>${esc(s.name)}</b><div>${esc(s.description)}</div></div>`).join('') || '<div class="muted small">ما في</div>'}</div>
      <div class="card"><h3>${icon('file')}ملفات الشرح</h3>${(c.docs || []).map((d) => `<div class="doc-link" data-path="${esc(c.dir + '/' + d)}">${icon('file')}<span class="mono">${esc(d)}</span></div>`).join('')}</div>
    </div>`;
  $('#ch-open').onclick = () => ts.openFile(c.dir);
  $('#ch-rescan').onclick = async () => {
    const r = await ts.scanChannel();
    S.channel = r.channel;
    S.mode = r.mode;
    renderChannel();
    toast('انفحصت القناة من جديد');
  };
  $('#ch-change').onclick = async () => (await pickChannel(), renderChannel());
  const cg = $('#ch-guide');
  if (cg) cg.onclick = () => ts.openChannelGuide();
  const cs = $('#ch-settings');
  if (cs) cs.onclick = () => openSettings('channel');
  $$('.doc-link').forEach((d) => (d.onclick = () => ts.openFile(d.dataset.path)));
}

// ================= حلقة جديدة =================
const np = { vo: [], assets: [] };
function renderFileLists() {
  const nm = (p) => p.split(/[\\/]/).pop();
  $('#np-vo-list').innerHTML = np.vo.map((f, i) => `<li><span class="name">${esc(nm(f.path))}</span><span class="dur">${f.durationSec ? fmtSec(f.durationSec) : '…'}</span><button type="button" data-i="${i}">×</button></li>`).join('');
  $('#np-assets-list').innerHTML = np.assets.map((p, i) => `<li><span class="name">${esc(nm(p))}</span><button type="button" data-i="${i}">×</button></li>`).join('');
}
async function addVo(paths) {
  for (const p of paths) {
    if (np.vo.some((f) => f.path === p)) continue;
    const item = { path: p, durationSec: 0 };
    np.vo.push(item);
    renderFileLists();
    item.durationSec = await ts.duration(p);
    renderFileLists();
  }
}
function openNew() {
  const studio = S.mode === 'studio';
  if (!studio && !S.engineInstalled) return toast('جهّز محرك Remotion أول (الإعدادات ← البيئة)', true), openSettings('env');
  np.vo = [];
  np.assets = [];
  ['#np-title', '#np-slug', '#np-idea', '#np-script', '#np-notes'].forEach((s) => ($(s).value = ''));
  show($('#np-error'), false);
  show($('#np-slug-field'), studio);
  show($('#np-idea-field'), studio);
  show($('#np-assets-field'), !studio);
  show($('#np-format-field'), !studio);
  $('#np-hint').textContent = studio ? `TinyStudio يرسل «${S.channel.promptFile ? S.channel.promptFile.split(/[\\/]/).pop() : 'برومت القناة'}» مع هاي البطاقة لـ Claude، وClaude يشتغل داخل مجلد القناة.` : S.mode === 'style' ? `الحلقة تنبني بستايل «${S.channel.title}»: تعليماتها وخطوطها وسكلزها، وتنحفظ داخل مجلد القناة.` : 'حلقة بدون قناة: Claude يستخدم ستايل وثائقي نظيف.';
  if (!studio) {
    const cfg = (S.channel && S.channel.config) || {};
    const fmt = document.querySelector(`input[name="np-format"][value="${cfg.format || 'horizontal'}"]`);
    if (fmt) fmt.checked = true;
    const fps = document.querySelector(`input[name="np-fps"][value="${cfg.fps === 60 || (S.channel && S.channel.fps === 60) ? 60 : 30}"]`);
    if (fps) fps.checked = true;
  }
  renderFileLists();
  $('#dlg-new').showModal();
  $('#np-title').focus();
}
$('#btn-new').onclick = openNew;
$('#np-cancel').onclick = () => $('#dlg-new').close();
$('#np-load-script').onclick = async () => {
  const [p] = await ts.pickFiles('اختار ملف السكربت', 'text');
  if (p) $('#np-script').value = await ts.readText(p);
};
$('#np-add-vo').onclick = async () => addVo(await ts.pickFiles('اختار ملفات الفويس أوفر', 'audio'));
$('#np-add-assets').onclick = async () => {
  (await ts.pickFiles('اختار صور أو ملفات', 'assets')).forEach((p) => !np.assets.includes(p) && np.assets.push(p));
  renderFileLists();
};
$('#np-vo-list').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) np.vo.splice(+b.dataset.i, 1), renderFileLists();
};
$('#np-assets-list').onclick = (e) => {
  const b = e.target.closest('button');
  if (b) np.assets.splice(+b.dataset.i, 1), renderFileLists();
};
const dropZone = $('#np-vo-drop');
dropZone.ondragover = (e) => (e.preventDefault(), dropZone.classList.add('over'));
dropZone.ondragleave = () => dropZone.classList.remove('over');
dropZone.ondrop = (e) => {
  e.preventDefault();
  dropZone.classList.remove('over');
  addVo([...e.dataTransfer.files].filter((f) => /\.(mp3|wav|m4a|aac|ogg|flac)$/i.test(f.name)).map((f) => ts.filePath(f)));
};
$('#np-create').onclick = async () => {
  const studio = S.mode === 'studio';
  const title = $('#np-title').value.trim();
  const script = $('#np-script').value.trim();
  const slug = $('#np-slug').value.trim().toLowerCase();
  const err = $('#np-error');
  const fail = (m) => ((err.textContent = m), show(err, true));
  if (!title) return fail('اكتب العنوان أو الفكرة');
  if (!script) return fail('حط السكربت');
  if (studio && slug && !/^[a-z][a-z0-9_]*$/.test(slug)) return fail('الـ slug لازم يكون حروف إنكليزية صغيرة وأرقام وشرطة سفلية بس');
  if (studio && !np.vo.length) return fail('خط إنتاج القناة يحتاج ملف فويس أوفر واحد على الأقل');
  if (studio && !(await ensureAuth())) return;
  $('#np-create').disabled = true;
  try {
    if (studio) {
      const input = { title, idea: $('#np-idea').value.trim(), slug, notes: $('#np-notes').value.trim(), script, vo: np.vo.map((f) => f.path) };
      const res = await ts.createEpisode(input);
      $('#dlg-new').close();
      await openEpisode(res.id, { title });
      await ts.startStudio(input);
    } else {
      let brief = $('#np-notes').value.trim();
      if (!np.vo.length) brief = (brief ? brief + '\n\n' : '') + 'ما في فويس أوفر لهاي الحلقة: قدّر مدة كل لقطة من طول النص (تقريباً 130 كلمة بالدقيقة).';
      const format = document.querySelector('input[name="np-format"]:checked').value;
      const fps = +document.querySelector('input[name="np-fps"]:checked').value;
      const res = await ts.createEpisode({ title, script, brief, voFiles: np.vo, assetFiles: np.assets, format, fps });
      T('episode_new');
      $('#dlg-new').close();
      await openEpisode(res.id);
    }
  } catch (e) {
    fail('ما گدرت أبدي الحلقة: ' + e.message);
  } finally {
    $('#np-create').disabled = false;
  }
};

// ================= فتح الحلقة =================
async function openEpisode(id, extra = {}) {
  let data;
  try {
    data = await ts.openEpisode(id);
  } catch (e) {
    return toast('ما گدرت أفتح الحلقة', true);
  }
  S.ep = { ...data, title: extra.title || data.title };
  S.manifest = data.manifest || null;
  S.usage = data.usage;
  S.claudeState = data.state;
  S.progress = data.progress || '';
  S.awaitingApply = false;
  Object.assign(P, { ready: false, fps: data.fps || 30, duration: 0, frame: 0, playing: false, lastFrame: 0, url: null });
  Object.assign(E, { edl: null, base: null, sel: new Set(), undo: [], redo: [], fitted: false, peaks: new Map(), baseChanged: false });
  FONTS = await ts.fonts();
  $('#player').src = 'about:blank';
  setOverlay(data.mode === 'studio' && id.startsWith('new-') ? 'المعاينة تظهر أول ما Claude يجهّز كود الحلقة ويسجّله بالمحرك.' : 'تجهيز المعاينة…', !id.startsWith('new-'));
  $('#feed').innerHTML = '';
  if (typeof chatReset === 'function') chatReset(data);
  if (data.log.length) data.log.forEach(addFeed);
  if (typeof chatAfterReplay === 'function') chatAfterReplay();
  else $('#feed').innerHTML = `<div class="feed-empty">${data.mode === 'studio' ? 'هنا تشوف شغل Claude داخل استوديو القناة. اضغط «كمّل» حتى يكمّل الحلقة، أو اكتب ملاحظة على أي مقطع.' : 'اضغط «ابدأ الإنتاج» حتى يقرأ Claude التعليمات والسكربت ويكتب خطة اللقطات.'}</div>`;
  $('#feed').scrollTop = $('#feed').scrollHeight;
  show($('#ptab-progress'), data.mode === 'studio');
  $('#progress').innerHTML = S.progress ? md(S.progress) : '<div class="muted">ما في PROGRESS.md بعد.</div>';
  if (ADV.on) exitAdvanced();
  selectLibTab('media');
  setTarget(null);
  setSaveState('');
  renderHeader();
  updateBar();
  updateUsage();
  renderTimeline();
  renderInspector();
  renderLibrary();
  updateTabs();
  showView('studio');
  setWorkspace(curWS, true);
  if (!data.log.length && curWS === 'edit') selectSideTab('inspector');
  else if (data.log.length || data.state !== 'idle') selectSideTab(curWS === 'edit' ? 'claude' : WS[curWS].tab);
}
$('#btn-back').onclick = () => showView('home');
function renderHeader() {
  const ep = S.ep;
  if (!ep) return;
  $('#studio-title').textContent = ep.title;
  $('#crumb').textContent = ep.title;
  let sub = 'مشروع مستقل';
  if (ep.mode === 'studio') {
    const e = ep.episode;
    sub = ep.id.startsWith('new-') ? 'حلقة جديدة · بانتظار الـ slug من Claude' : `${ep.id}${e && e.status ? ' · ' + (e.status === 'delivered' ? 'مسلّمة' : 'قيد الإنتاج') : ''}${e && e.phase ? ' · ' + e.phase : ''}`;
  }
  $('#studio-sub').textContent = sub;
}
ts.on('episode:progress', ({ progress, episode }) => {
  if (!S.ep || S.ep.mode !== 'studio') return;
  S.progress = progress;
  S.ep.episode = episode;
  $('#progress').innerHTML = md(progress);
  renderHeader();
});
ts.on('episode:bound', ({ id, episode }) => {
  if (!S.ep) return;
  S.ep.id = id;
  S.ep.episode = episode;
  if (episode && episode.title && episode.title !== id) S.ep.title = episode.title;
  renderHeader();
  updateBar();
  setOverlay('تجهيز المعاينة…', true);
  toast(`انربطت الجلسة بالحلقة ${id}`);
});

// ================= الأزرار العلوية =================
const STATE_TEXT = { idle: 'Claude جاهز', running: 'Claude يشتغل…', waiting: 'Claude ينتظرك', paused: 'متوقف مؤقتاً' };
function updateBar() {
  if (!S.ep) return;
  const st = S.claudeState;
  const running = st === 'running';
  const chip = $('#claude-chip');
  chip.textContent = STATE_TEXT[st] || st;
  chip.className = 'badge ' + st;
  const studio = S.ep.mode === 'studio';
  const shots = (S.manifest && S.manifest.shots) || [];
  const built = shots.some((s) => s.status === 'working' || s.status === 'done');
  const allDone = shots.length && shots.every((s) => s.status === 'done');
  const approve = S.settings.approvePlan !== false;
  if (studio) {
    show($('#btn-start'), false);
    show($('#btn-approve'), false);
    show($('#btn-continue'), !running && !S.ep.id.startsWith('new-'));
  } else {
    show($('#btn-start'), !shots.length && !running && st !== 'paused');
    show($('#btn-approve'), shots.length && !built && !running && approve);
    show($('#btn-continue'), !running && (st === 'paused' || (shots.length && built && !allDone) || (shots.length && !built && !approve)));
  }
  show($('#btn-pause'), running);
  $('#btn-export').disabled = S.rendering || !E.edl;
  renderChips();
}
function updateUsage() {
  const u = S.usage;
  if (!u || !(u.input || u.output || u.cacheRead)) return ($('#usage').textContent = '');
  $('#usage').textContent = `${fmtK((u.input || 0) + (u.cacheRead || 0) + (u.cacheWrite || 0))} إدخال · ${fmtK(u.output)} إخراج${u.ctx ? ` · المحادثة ${fmtK(u.ctx)}` : ''}`;
}
async function sendToClaude(text, kind, display) {
  if (!(await ensureAuth())) return false;
  await ts.sendToClaude({ text, kind, display });
  return true;
}
$('#btn-start').onclick = () => sendToClaude(`ابدأ إنتاج الحلقة «${S.ep.title}». اتبع سير العمل: اقرأ تعليمات القناة والسكربت، واكتب خطة اللقطات في tinystudio.json.`, 'بدء الإنتاج', 'ابدأ الإنتاج');
$('#btn-approve').onclick = () => sendToClaude('الخطة معتمدة. ابدأ بناء اللقطات بالترتيب.', 'اعتماد الخطة', 'الخطة معتمدة، ابدأ البناء');
$('#btn-continue').onclick = () => {
  if (S.claudeState === 'paused') return sendToClaude('كمّل من وين ما وقفت.', 'متابعة', 'كمّل');
  if (S.ep.mode === 'studio') return sendToClaude(`كمّل حلقة «${S.ep.id}» حسب خط إنتاج القناة: اقرأ films/${S.ep.id}/PROJECT_STATE.json إذا موجود ثم PROGRESS.md، وكمّل من الخطوة التالية.`, 'متابعة', 'كمّل الحلقة من وين ما وصلت');
  return sendToClaude('كمّل الإنتاج من وين ما وقفت.', 'متابعة', 'كمّل الإنتاج');
};
$('#btn-pause').onclick = async () => (await ts.interrupt(), toast('وقّفت Claude. اكتب ملاحظتك أو اضغط كمّل.'));
$('#btn-folder').onclick = () => ts.revealEpisode();
function renderChips() {
  const chips = [];
  if (S.ep && S.claudeState !== 'running') {
    chips.push(['كمّل', () => $('#btn-continue').click()]);
    chips.push(['وين وصلت؟', () => sendToClaude('لخّص بسطرين وين وصلت وشنو الخطوة الجاية.', '', 'وين وصلت؟')]);
    if (E.edl && E.edl.edited && S.ep.mode === 'studio') chips.push(['ثبّت المونتاج بالكود', bakeEdit]);
  }
  const box = $('#chips');
  box.innerHTML = chips.map((c, i) => `<button data-i="${i}">${esc(c[0])}</button>`).join('');
  box.querySelectorAll('button').forEach((b) => (b.onclick = chips[+b.dataset.i][1]));
}
function bakeEdit() {
  const path = S.ep.mode === 'studio' ? `films/${S.ep.id}/tinystudio/edit.json` : 'edit.json';
  sendToClaude(
    `ثبّت المونتاج الحالي بالكود: اقرأ ${path} (طبقة مونتاج TinyStudio) وطبّق كل شي بيه على كود الحلقة (التوقيت، والقص، والسرعة، والترتيب، والتحويل، والألوان، والنصوص، والصور، والصوت، والانتقالات، والكيفريمات)، بحيث أداة رندر القناة تطلّع نفس النتيجة. بعدها رجّع الملف لقطات عادية بدون تعديلات.`,
    'تثبيت المونتاج',
    'ثبّت المونتاج بالكود',
  );
}

// ================= التصدير =================
$('#btn-export').onclick = () => openExportDialog();
function oldExportMenu(e) {
  const r = e.currentTarget.getBoundingClientRect();
  const studio = S.ep && S.ep.mode === 'studio';
  const items = [
    { label: 'تصدير المونتاج (نهائي)', icon: 'download', fn: () => doExport(false) },
    { label: 'مسودة سريعة (نص الدقة)', icon: 'download', fn: () => doExport(true) },
  ];
  if (studio)
    items.push('-', { label: 'رندر القناة (الكود بدون المونتاج)', icon: 'studio', fn: () => doChannelRender(false) }, { label: 'ثبّت المونتاج بالكود (Claude)', icon: 'sparkle', fn: bakeEdit });
  openMenu(r.left, r.bottom + 4, items);
}
function renderStart() {
  S.rendering = true;
  updateBar();
  show($('#render-progress'), true);
  $('#render-text').textContent = 'تجهيز…';
  $('#render-bar').style.width = '0%';
}
function renderEnd(r) {
  S.rendering = false;
  show($('#render-progress'), false);
  updateBar();
  if (r.ok) toast('خلص التصدير، وانفتح مجلد الملف');
  else {
    toast('ما اكتمل التصدير', true);
    if (r.log) addFeed({ type: 'error', text: 'خطأ بالتصدير:\n' + String(r.log).slice(-800) });
  }
}
async function doExport(draft) {
  if (!needEdl()) return;
  clearTimeout(saveTimer);
  await ts.saveEdl(E.edl);
  renderStart();
  renderEnd(await ts.exportEdit({ edl: E.edl, draft }));
}
async function doChannelRender(draft) {
  renderStart();
  renderEnd(await ts.render({ draft }));
}
ts.on('render:progress', (p) => {
  const bar = $('#render-bar');
  const txt = $('#render-text');
  if (p.stage === 'edit') {
    if (p.progress != null) bar.style.width = `${Math.round(p.progress * 100)}%`;
    txt.textContent = p.stage === 'edit' && p.renderedFrames != null ? `رندر ${p.renderedFrames}/${p.total || '?'}` : 'تجهيز المشروع…';
  } else if (p.stage === 'render') (txt.textContent = `رندر ${p.done}/${p.total}`), (bar.style.width = `${(p.done / p.total) * 85}%`);
  else if (p.stage === 'encode') (txt.textContent = `ترميز ${p.done}/${p.total}`), (bar.style.width = `${85 + (p.done / p.total) * 15}%`);
  else if (p.stage === 'channel') {
    txt.textContent = p.text;
    if (p.total) bar.style.width = `${clamp((p.done / p.total) * 100, 0, 100)}%`;
  }
});
$('#btn-cancel-render').onclick = () => ts.cancelRender();

// ================= المحادثة =================
function addFeed(e) {
  const feed = $('#feed');
  const empty = feed.querySelector('.feed-empty');
  if (empty) empty.remove();
  const near = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 160;
  const last = feed.lastElementChild;
  if (e.type === 'tool' || e.type === 'toolError') {
    let group = last && last.classList.contains('tools') ? last : null;
    if (!group) {
      group = document.createElement('details');
      group.className = 'tools';
      group.innerHTML = `<summary>${icon('tool')}<span class="last"></span><span class="n">0</span></summary><div class="items"></div>`;
      feed.appendChild(group);
    }
    const div = document.createElement('div');
    if (e.type === 'toolError') (div.className = 'err'), (div.textContent = 'خطأ: ' + String(e.text).slice(0, 200));
    else (div.textContent = e.label), (group.querySelector('.last').textContent = e.label);
    group.querySelector('.items').appendChild(div);
    group.querySelector('.n').textContent = group.querySelector('.items').children.length;
  } else {
    let html = '';
    if (e.type === 'user') html = `<div class="msg user">${e.kind ? `<span class="kind">${esc(e.kind)}</span>` : ''}${esc(e.display || e.text || '')}</div>`;
    else if (e.type === 'text') html = `<div class="msg claude">${md(e.text)}</div>`;
    else if (e.type === 'init') return e.model && ($('#claude-new').title = e.model);
    else if (e.type === 'compacting') html = `<div class="turn-end">نلخّص المحادثة أول حتى نوفر توكنز (كانت ${fmtK(e.ctx)})…</div>`;
    else if (e.type === 'compact') html = `<div class="turn-end">انلخصت المحادثة: من ${fmtK(e.pre)} إلى ${fmtK(e.post)} توكن. الشغل نفسه محفوظ بالملفات.</div>`;
    else if (e.type === 'result' && !e.isError) html = `<div class="turn-end">خلص Claude هالدور</div>`;
    else if (e.type === 'error' || e.type === 'result') html = `<div class="msg error">${e.needsLogin ? 'حساب Claude مو مسجّل دخول.<br><button class="login-btn">تسجيل الدخول</button>' : esc(e.text || 'صار خطأ')}</div>`;
    if (!html) return;
    feed.insertAdjacentHTML('beforeend', html);
    if (e.type === 'text' && S.sideTab !== 'claude') show($('#claude-new'), true);
  }
  if (near || e.type === 'user') feed.scrollTop = feed.scrollHeight;
}
$('#feed').addEventListener('click', (e) => {
  if (e.target.closest('.login-btn')) login();
});
ts.on('claude:event', (e) => {
  if (!S.ep) return;
  addFeed(e);
  if (e.type === 'result') (S.usage = e.usage), updateUsage();
  if (e.needsLogin) refreshAuth();
});
ts.on('claude:state', (s) => {
  S.claudeState = s;
  if (S.ep) updateBar();
});
function setTarget(t) {
  S.target = t;
  $('#target').classList.toggle('on', !!t);
  let txt = 'رسالة لـ Claude';
  if (t && t.kind === 'clip') {
    const c = clipById(t.id);
    txt = c ? `ملاحظة على المقطع ${clipLabel(c)} (${fmtTC(c.start, P.fps)})` : txt;
  } else if (t && t.kind === 'range') txt = `ملاحظة على المقطع ${fmtTC(t.from, P.fps)} – ${fmtTC(t.to, P.fps)}`;
  $('#target-text').textContent = txt;
  show($('#target-clear'), !!t);
  if (!t || t.kind !== 'range') show($('#range'), false);
}
$('#target-clear').onclick = () => setTarget(null);
async function sendNote() {
  const note = $('#note').value.trim();
  if (!note || !S.ep) return;
  let kind = '';
  let text = note;
  const t = S.target;
  if (t && t.kind === 'clip') {
    const c = clipById(t.id);
    if (c) {
      kind = `ملاحظة على ${c.type === 'shot' ? 'اللقطة ' + c.ref : 'المقطع ' + clipLabel(c)}`;
      text = `${kind} (من ${fmtTC(c.start, P.fps)} إلى ${fmtTC(c.start + c.dur, P.fps)} بالتايملاين، المقطع id=${c.id} بـ edit.json):\n${note}`;
    }
  } else if (t && t.kind === 'range') {
    const ids = E.edl ? E.edl.clips.filter((c) => c.start < t.to && c.start + c.dur > t.from && c.type === 'shot').map((c) => c.ref) : [];
    kind = `ملاحظة على المقطع ${fmtTC(t.from, P.fps)} – ${fmtTC(t.to, P.fps)}`;
    text = `${kind}${ids.length ? ` (اللقطات: ${ids.join('، ')})` : ''}:\n${note}`;
  }
  if (typeof expandMentions === 'function') text = expandMentions(text);
  // 1.3: صورة الفريم (ويه الرسم)، ودبوس على التايملاين، و«3 نسخ» (notes13.js)
  const x = typeof noteExtras === 'function' ? await noteExtras(note, t) : null;
  if (x === false) return;
  if (x && x.suffix) text += x.suffix;
  if (x && x.kindAdd) kind = (kind || 'ملاحظة') + x.kindAdd;
  if (E.edl) text += `\n\n[سياق من TinyStudio]\n${selectionContext()}`;
  if (await sendToClaude(text, kind, note, false, x ? { image: x.image || undefined, pin: x.pin || undefined } : {})) {
    $('#note').value = '';
    if (typeof noteSent === 'function') noteSent();
  }
}
// 1.3: تحديث إجباري وصل وأنت شغال: نحفظ المونتاج فوراً قبل ما تطلع شاشة التحديث
ts.on('app:flush', async () => {
  try {
    clearTimeout(saveTimer);
    if (E.edl) await ts.saveEdl(E.edl);
  } catch {}
  setOverlay('نزلت نسخة جديدة من TinyStudio لازم تتثبت. شغلك محفوظ…', true);
});
$('#btn-send').onclick = sendNote;
$('#note').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.preventDefault(), sendNote();
});

// ================= المشغّل =================
const iframe = $('#player');
function setOverlay(msg, spinner, isErr = false, extra = '') {
  const o = $('#player-overlay');
  o.classList.toggle('err', isErr);
  o.innerHTML = `${spinner ? '<div class="spinner"></div>' : ''}<div>${esc(msg)}</div>${extra}`;
  show(o, true);
}
const hideOverlay = () => show($('#player-overlay'), false);
function post(c, extra = {}) {
  if (iframe.contentWindow) iframe.contentWindow.postMessage({ src: 'ts-host', cmd: c, ...extra }, '*');
}
// طلبات القفز تتجمع: نرسل آخر فريم مرة وحدة بكل تحديث للشاشة (وأي أمر ثاني يرسل القفز المعلّق قبله حتى يبقى الترتيب صحيح)
let seekPending = false;
function flushSeek() {
  if (!seekPending) return;
  seekPending = false;
  post('seek', { frame: P.frame });
}
function cmd(c, extra = {}) {
  if (seekPending) flushSeek();
  post(c, extra);
}
function seek(frame) {
  frame = clamp(Math.round(frame), 0, Math.max(0, (P.duration || edlEnd()) - 1));
  P.frame = frame;
  if (!seekPending) (seekPending = true), requestAnimationFrame(flushSeek);
  scheduleUi();
}
ts.on('preview:status', (s) => {
  if (!S.ep) return;
  if (s.state === 'building') return P.url && show($('#build-badge'), true);
  show($('#build-badge'), false);
  if (s.state === 'error') {
    setOverlay('الكود بيه خطأ، والمعاينة توقفت لحد ما ينصلح:', false, true, `<pre>${esc((s.errors || []).join('\n'))}</pre><button class="small-btn" id="ov-hide">عرض آخر نسخة شغالة</button>`);
    const b = $('#ov-hide');
    if (b) b.onclick = hideOverlay;
    return;
  }
  if (s.state === 'ok') {
    P.lastFrame = P.frame;
    P.ready = false;
    if (!P.url) setOverlay('تحميل المعاينة…', true);
    P.url = s.url;
    iframe.src = `${s.url}?r=${Date.now()}`;
  }
});
async function onPreviewReady(d) {
  P.ready = true;
  P.fps = d.fps;
  P.width = d.width;
  P.height = d.height;
  hideOverlay();
  if (P.muted) cmd('mute', { muted: true });
  applyQuality();
  const rate = +$('#tp-rate').value;
  if (rate !== 1) cmd('rate', { rate });
  const r = await ts.loadEdl({ base: d.base || [], fps: d.fps, width: d.width, height: d.height });
  if (r && r.edl) {
    const first = !E.edl;
    E.edl = r.edl;
    E.file = r.file;
    E.baseChanged = !!r.baseChanged;
    E.base = d.base;
    renderBanner();
    cmd('edl', { edl: E.edl });
    if (first || !E.fitted) fitTimeline();
    else renderTimeline();
    renderLibrary();
    onSelectionChanged();
    updateBar();
  }
  if (P.lastFrame) cmd('seek', { frame: P.lastFrame });
}
function renderBanner() {
  const b = $('#tl-banner');
  if (!E.baseChanged) return show(b, false);
  b.innerHTML = `<span>كود الحلقة تغيّر (لقطات أو مدد جديدة).</span><button class="small-btn primary" id="bn-rebase">حدّث مسار اللقطات</button><button class="small-btn ghost" id="bn-keep">خلّي مونتاجي</button>`;
  show(b, true);
  $('#bn-rebase').onclick = async () => {
    pushUndo();
    E.edl = await ts.rebaseEdl({ base: E.base });
    E.baseChanged = false;
    renderBanner();
    commit();
    toast('انحدّث مسار اللقطات، والنصوص والطبقات والصوت باقية');
  };
  $('#bn-keep').onclick = () => ((E.baseChanged = false), renderBanner());
}
ts.on('manifest', (m) => {
  if (!S.ep || S.ep.mode !== 'standalone') return;
  S.manifest = m;
  updateBar();
});
ts.on('edl:changed', (e) => {
  if (!S.ep || E.drag) return;
  pushUndo();
  E.edl = e;
  renderTimeline();
  renderLibrary();
  syncPlayer();
  onSelectionChanged();
  toast('Claude عدّل المونتاج');
});
window.addEventListener('message', (e) => {
  const d = e.data;
  if (!d || d.src !== 'ts-preview' || !S.ep) return;
  if (d.type === 'ready') onPreviewReady(d);
  else if (d.type === 'duration') {
    P.duration = d.durationInFrames;
    $('#tc-total').textContent = fmtTC(P.duration, P.fps);
  } else if (d.type === 'frame') {
    P.frame = d.frame;
    scheduleUi();
  } else if (d.type === 'play' || d.type === 'pause') {
    P.playing = d.type === 'play';
    $('#tp-play').innerHTML = icon(P.playing ? 'pause' : 'play');
  } else if (d.type === 'missing') setOverlay(d.message, false);
  else if (d.type === 'error') {
    setOverlay('خطأ أثناء عرض المعاينة:', false, true, `<pre>${esc(d.message)}</pre><button class="small-btn" id="ov-hide">إخفاء</button>`);
    const b = $('#ov-hide');
    if (b) b.onclick = hideOverlay;
  }
});
$('#tp-play').onclick = () => (SH.rate ? shuttleStop() : cmd('toggle'));
ts.on('win:state', (w) => {
  if (w.minimized && P.playing) (typeof shuttleStop === 'function' && SH.rate ? shuttleStop() : cmd('pause'));
});
$('#tp-back').onclick = () => seek(P.frame - 1);
$('#tp-fwd').onclick = () => seek(P.frame + 1);
$('#tp-in').onclick = () => setIn();
$('#tp-out').onclick = () => setOut();
$('#tp-goin').onclick = () => (io().i != null ? seek(io().i) : seek(0));
$('#tp-goout').onclick = () => (io().o != null ? seek(io().o - 1) : seek(edlEnd() - 1));
$('#tp-lift').onclick = () => liftExtract(false);
$('#tp-extract').onclick = () => liftExtract(true);
$('#tp-frame').onclick = () => openExportDialog('png');
$('#tp-rate').onchange = () => cmd('rate', { rate: +$('#tp-rate').value });
$('#tp-mute').onclick = () => {
  P.muted = !P.muted;
  cmd('mute', { muted: P.muted });
  $('#tp-mute').innerHTML = icon(P.muted ? 'volume-off' : 'volume');
};
let uiQueued = false;
function scheduleUi() {
  if (uiQueued) return;
  uiQueued = true;
  requestAnimationFrame(() => {
    uiQueued = false;
    $('#tc-cur').textContent = fmtTC(P.frame, P.fps);
    updatePlayhead(true);
    markCurrent();
    updateXform();
    refreshInspectorValues();
    if (E.elSel) requestElRectSoon(), refreshElementValues();
    if (S.sideTab === 'layers' && ADV.ref) {
      const dur = shotDur(ADV.ref) || 1;
      const f = shotFrame(ADV.ref);
      $$('#layers .ly-ph').forEach((el) => (el.style.left = `${(f / dur) * 100}%`));
    }
    if (typeof drawMeters === 'function') drawMeters();
  });
}

// ================= الأدوات =================
$('#tl-tools').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tool]');
  if (b) setTool(b.dataset.tool);
});
$('#tg-ripple').onclick = () => ((E.ripple = !E.ripple), $('#tg-ripple').classList.toggle('on', E.ripple), toast(E.ripple ? 'المسار الرئيسي بدون فراغات: الحذف والقص يسحب الي بعده' : 'تحريك حر: الحذف يخلي فراغ'));
$('#tg-snap').onclick = () => ((E.snap = !E.snap), $('#tg-snap').classList.toggle('on', E.snap), toast(E.snap ? 'المغناطيس شغال' : 'المغناطيس طافي'));
$('#tl-marker').onclick = addMarker;
$('#tl-text').onclick = () => addText();
$('#tl-undo').onclick = undo;
$('#tl-redo').onclick = redo;

// ================= الإعدادات =================
const draft = { channelDir: '', projectsRoot: '', skills: [], allSkills: [], clearKey: false };
function renderSkills() {
  const q = $('#st-skills-search').value.trim().toLowerCase();
  const sel = new Set(draft.skills);
  const items = draft.allSkills.filter((s) => !q || s.toLowerCase().includes(q)).sort((a, b) => sel.has(b) - sel.has(a) || a.localeCompare(b));
  $('#st-skills').innerHTML = items.map((s) => `<label><span>${esc(s)}</span><input type="checkbox" value="${esc(s)}" ${sel.has(s) ? 'checked' : ''} /></label>`).join('');
  $('#st-skills-count').textContent = `(مفعّل: ${draft.skills.length})`;
}
$('#st-skills').onchange = (e) => {
  const v = e.target.value;
  draft.skills = e.target.checked ? [...draft.skills, v] : draft.skills.filter((s) => s !== v);
  $('#st-skills-count').textContent = `(مفعّل: ${draft.skills.length})`;
};
$('#st-skills-search').oninput = renderSkills;
$('#st-useskills').onchange = () => ($('#st-skills-box').style.opacity = $('#st-useskills').checked ? '1' : '0.45');
async function openSettings() {
  const s = (S.settings = await ts.getSettings());
  Object.assign(draft, { channelDir: s.channelDir || '', projectsRoot: s.projectsRoot, skills: [...(s.skills || [])], allSkills: await ts.listSkills(), clearKey: false });
  $('#st-channel').textContent = draft.channelDir || 'ما محدد';
  $('#st-mode').textContent = !S.channel ? 'بدون قناة: الحلقات بمجلد TinyStudio.' : S.mode === 'studio' ? `استوديو كامل: Claude يشتغل داخل المجلد بخط إنتاجه و${S.channel.skills.length} سكلز.` : `قناة ستايل: ${S.channel.skills.length} سكلز، ${(S.channel.styleFonts || []).length} خطوط، والحلقات داخل المجلد.`;
  $('#st-root').textContent = draft.projectsRoot;
  $('#st-model').value = s.model;
  $('#st-effort').value = s.effort;
  $('#st-approve').checked = s.approvePlan !== false;
  $('#st-ctxmode').value = s.ctxMode === 'saver' ? 'saver' : '1m';
  $('#st-useskills').checked = !!s.useUserSkills;
  $('#st-skills-box').style.opacity = s.useUserSkills ? '1' : '0.45';
  $('#st-apikey').value = '';
  $('#st-apikey').placeholder = s.hasApiKey ? 'المفتاح محفوظ ••••••' : 'اتركه فارغ إذا تستخدم حسابك';
  show($('#st-apikey-clear'), !!s.hasApiKey);
  $('#st-skills-search').value = '';
  renderSkills();
  markThemePick();
  $('#st-keys').textContent = KM.preset === 'legacy' ? 'TinyStudio 0.4' : 'أدوبي بريمير' + (Object.keys(KM.custom).length ? ' (معدّلة)' : '');
  $('#dlg-settings').showModal();
  refreshAuth();
}
$('#st-pick-channel').onclick = async () => {
  const p = await ts.pickFolder('اختار مجلد القناة');
  if (p) $('#st-channel').textContent = draft.channelDir = p;
};
$('#st-pick-root').onclick = async () => {
  const p = await ts.pickFolder('اختار مجلد TinyStudio');
  if (p) $('#st-root').textContent = draft.projectsRoot = p;
};
$('#st-login').onclick = login;
$('#st-auth-refresh').onclick = refreshAuth;
$('#st-apikey-clear').onclick = () => {
  draft.clearKey = true;
  $('#st-apikey').placeholder = 'راح ينحذف المفتاح عند الحفظ';
  show($('#st-apikey-clear'), false);
};
$('#st-cancel').onclick = () => $('#dlg-settings').close();
function markThemePick() {
  const r = document.documentElement;
  $$('#st-theme [data-theme]').forEach((b) => b.classList.toggle('on', b.dataset.theme === r.dataset.theme));
  $$('#st-ui [data-ui]').forEach((b) => b.classList.toggle('on', b.dataset.ui === r.dataset.ui));
  $$('#st-accent [data-accent]').forEach((b) => b.classList.toggle('on', b.dataset.accent === r.dataset.accent));
  $('#st-eco').checked = r.dataset.eco === '1';
  $('#st-ui-note').textContent = 'الحديث: رمادي هادي وحواف ناعمة، تبويبات مثل ماك، ونوافذ وقوائم أخف على العين.';
}
$('#st-accent').onclick = (e) => {
  const b = e.target.closest('[data-accent]');
  if (!b) return;
  setAccent(b.dataset.accent);
  markThemePick();
};
$('#st-ui').onclick = (e) => {
  const b = e.target.closest('[data-ui]');
  if (!b) return;
  setUiStyle(b.dataset.ui);
  markThemePick();
};
$('#st-eco').onchange = () => setEco($('#st-eco').checked);
$('#st-theme').onclick = (e) => {
  const b = e.target.closest('[data-theme]');
  if (!b) return;
  setTheme(b.dataset.theme);
  markThemePick();
};
$('#st-keys-edit').onclick = () => ($('#dlg-settings').close(), openKeyEditor());
$('#st-save').onclick = async () => {
  const prev = { root: S.settings.projectsRoot, channel: S.settings.channelDir };
  const patch = { channelDir: draft.channelDir, projectsRoot: draft.projectsRoot, model: $('#st-model').value, effort: $('#st-effort').value, approvePlan: $('#st-approve').checked, ctxMode: $('#st-ctxmode').value, useUserSkills: $('#st-useskills').checked, skills: draft.skills };
  const key = $('#st-apikey').value.trim();
  if (key) patch.apiKey = key;
  else if (draft.clearKey) patch.apiKey = '';
  await ts.setSettings(patch);
  await loadAppState();
  $('#dlg-settings').close();
  toast('انحفظت الإعدادات. تنطبق على جلسة Claude الجاية.');
  refreshAuth();
  if (prev.root !== S.settings.projectsRoot || prev.channel !== S.settings.channelDir) {
    S.ep = null;
    updateTabs();
    showView('home');
  } else if (S.view === 'home') renderHome();
};

// ================= البداية =================
(async function init() {
  await loadAppState();
  refreshAuth();
  updateTabs();
  showView('home');
})();
