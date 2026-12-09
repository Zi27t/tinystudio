// TinyStudio 0.2: العملية الرئيسية
// وضعين: «استوديو القناة» (القناة بيها محرك وأفلام وخط إنتاج: نشتغل داخلها) و«مستقل» (مشاريع TinyStudio)
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, safeStorage, Notification, net, powerSaveBlocker } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const engine = require('./lib/engine');
const projects = require('./lib/projects');
const channel = require('./lib/channel');
const media = require('./lib/media');
const { Preview } = require('./lib/preview');
const edl = require('./lib/edl');
const exporter = require('./lib/exporter');
const { ClaudeSession, authStatus, openLogin } = require('./lib/claude');
const envsetup = require('./lib/envsetup');
const updater = require('./lib/updater');
const { extFile } = require('./lib/env');
const license = require('./license');
const queue = require('./lib/queue');
const aiquick = require('./lib/aiquick');
const shorts = require('./lib/shorts');
const transfer = require('./lib/transfer');
const { writeJsonSafe, readJsonSafe } = require('./lib/safefile');
const thumbs = require('./lib/thumbs');

let win = null;
// للتجربة: مجلد إعدادات منفصل (يشتغل مثل جهاز صديق جديد بدون ما يلمس إعداداتك)
if (process.env.TS_USER_DATA) app.setPath('userData', process.env.TS_USER_DATA);

// نسخة وحدة من البرنامج: فتح ملف .tinystudio والبرنامج شغال يوصل للنسخة المفتوحة
const episodeFileArg = (argv) => (argv || []).find((a) => /\.tinystudio$/i.test(String(a)) && fs.existsSync(a)) || null;
let pendingImport = episodeFileArg(process.argv);
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', (_e, argv) => {
  const f = episodeFileArg(argv);
  if (f) (pendingImport = f), send('transfer:request');
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

// ---------- الإعدادات ----------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

function defaultSettings() {
  const skills = projects.listSkills();
  return {
    channelDir: '',
    // مو داخل Documents لأن غالباً مربوط بـ OneDrive، والمحرك بيه آلاف الملفات
    projectsRoot: process.env.TINYSTUDIO_PROJECTS_ROOT || path.join(os.homedir(), 'TinyStudio'),
    model: 'claude-opus-5-5',
    effort: 'high',
    approvePlan: true,
    useUserSkills: true,
    // سكلز عامة تفيد حلقة Remotion عربية (سكلز القناة نفسها تنضاف تلقائياً بوضع الاستوديو)
    skills: [
      'remotion-best-practices',
      'arabic-motion-graphics',
      'remotion-maps',
      'map-animation',
      'kinetic-typography',
      'animation-principles',
      'shot-composition',
      'timing-mastery',
      'remotion-captions',
    ].filter((s) => skills.includes(s)),
    apiKeyEnc: '',
    autoUpdate: true,
    onboarded: false,
    recentChannels: [],
    // شكل النافذة (ينحفظ هنا حتى أول رسم يطلع صحيح بدون وميض)
    theme: 'gray',
    ui: 'classic',
    // نافذة سياق Claude: 1m (التلخيص بس لما تمتلي) | saver (يلخّص عند 140 ألف)
    ctxMode: '1m',
    // «اسألني قبل» الأوامر الحساسة، والأنواع الي وافق عليها دائماً
    askBefore: false,
    alwaysAllow: [],
    // تقارير الأخطاء لصاحب البرنامج: ask (اسألني) | always | never
    reportErrors: 'ask',
    // إحصائيات الاستخدام (التوكنز والميزات) لصاحب البرنامج، ويه التحقق الدوري
    shareStats: true,
  };
}

let settings = null;
function loadSettings() {
  // 1.3: إذا الملف خربان (انطفت الحاسبة وقت الحفظ) نرجع لآخر نسخة سليمة بدل ما تروح كل الإعدادات
  const saved = readJsonSafe(settingsFile(), null);
  settings = saved && typeof saved === 'object' ? { ...defaultSettings(), ...saved } : defaultSettings();
  return settings;
}
function saveSettings() {
  try {
    writeJsonSafe(settingsFile(), settings);
  } catch (e) {
    console.error('settings save failed', e);
  }
}
function apiKey() {
  if (!settings.apiKeyEnc) return '';
  try {
    return safeStorage.decryptString(Buffer.from(settings.apiKeyEnc, 'base64'));
  } catch {
    return '';
  }
}
const runtimeSettings = () => ({ ...settings, apiKey: apiKey() });
function publicSettings() {
  const { apiKeyEnc, ...rest } = settings;
  return { ...rest, hasApiKey: !!apiKeyEnc };
}

// ---------- القناة ----------
let profile = null;
function scanChannel() {
  profile = settings.channelDir ? channel.detect(settings.channelDir) : null;
  return profile;
}
const studioMode = () => !!(profile && profile.mode === 'studio');
const styleMode = () => !!(profile && profile.mode === 'style');
const modeName = () => (studioMode() ? 'studio' : styleMode() ? 'style' : 'standalone');
// حلقات قناة الستايل تنحفظ داخل مجلد القناة نفسه، وبدون قناة بمجلد TinyStudio
const episodesRoot = () => (styleMode() ? profile.episodesDir : settings.projectsRoot);
function rememberChannel(dir) {
  if (!dir) return;
  const list = (settings.recentChannels || []).filter((d) => d.toLowerCase() !== dir.toLowerCase());
  settings.recentChannels = [dir, ...list].slice(0, 8);
}
// سكلز قناة الستايل تنسخ لمشروع الحلقة حتى Claude Code يحملها كسكلز مشروع
function syncChannelSkills(projectDir) {
  if (!styleMode()) return [];
  const src = path.join(profile.dir, '.claude', 'skills');
  const names = [];
  try {
    for (const n of fs.readdirSync(src)) {
      const from = path.join(src, n);
      if (!fs.existsSync(path.join(from, 'SKILL.md'))) continue;
      fs.cpSync(from, path.join(projectDir, '.claude', 'skills', n), { recursive: true, force: true });
      names.push(n);
    }
  } catch {}
  return names;
}
function projectFonts(dir) {
  try {
    return fs
      .readdirSync(path.join(dir, 'public', 'fonts'))
      .filter((n) => /\.(ttf|otf|woff2?)$/i.test(n))
      .map((n) => ({ path: path.join(dir, 'public', 'fonts', n), family: 'TS ' + n.replace(/\.[^.]+$/, '').replace(/[-_](VF|Regular|Bold|SemiBold|Medium|Light|Black)$/i, '') }));
  } catch {
    return [];
  }
}
function channelKey() {
  const h = crypto.createHash('sha1').update(String(profile.dir).toLowerCase()).digest('hex').slice(0, 8);
  return `${path.basename(profile.dir).replace(/[^\w-]/g, '_')}-${h}`;
}
const sessionsRoot = () => path.join(settings.projectsRoot, 'sessions', channelKey());

function publicProfile() {
  if (!profile) return null;
  return { ...profile, skills: profile.skills };
}

// ---------- الحلقة المفتوحة ----------
let current = null; // { mode, id, title, session, watchers[], logFile, slugBound }
const preview = new Preview((s) => send('preview:status', s));

function send(ch, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(ch, payload);
}

function appendLog(entry) {
  if (!current) return;
  try {
    fs.mkdirSync(path.dirname(current.logFile), { recursive: true });
    fs.appendFileSync(current.logFile, JSON.stringify({ t: Date.now(), ...entry }) + '\n');
  } catch {}
}
// 1.3: سطر خربان واحد (البرنامج انطفى وهو يكتب) كان يخلي كل سجل المحادثة يختفي. هسه نتجاوزه بس
function readLog(file, max = 400) {
  let lines;
  try {
    lines = fs.readFileSync(file, 'utf8').split('\n');
  } catch {
    return [];
  }
  const out = [];
  for (let i = lines.length - 1; i >= 0 && out.length < max; i--) {
    const l = lines[i].trim();
    if (!l) continue;
    try {
      out.push(JSON.parse(l));
    } catch {}
  }
  return out.reverse();
}

function watchFile(dir, names, cb) {
  let timer = null;
  try {
    return fs.watch(dir, (ev, file) => {
      if (!names.includes(file)) return;
      clearTimeout(timer);
      timer = setTimeout(cb, 200);
    });
  } catch {
    return null;
  }
}

function closeEpisode() {
  if (!current) return;
  cancelRetry();
  thumbs.close();
  for (const id of [...PERM.keys()]) answerPermission(id, 'deny');
  (current.watchers || []).forEach((w) => {
    try {
      w && w.close();
    } catch {}
  });
  // جلسة طابور الإنتاج تكمّل بالخلفية حتى لو سكّرت الحلقة
  if (current.session && !(AP.cur && AP.cur.session === current.session)) current.session.close();
  preview.close();
  engine.cancelRender();
  exporter.cancel();
  current = null;
}

function makeSession(opts) {
  // للتجربة بنسخة التطوير: TS_FAKE_CLAUDE=chat|perm يخلي جلسة الواجهة وهمية (بدون توكنز)
  const Cls = !app.isPackaged && /^(chat|perm)$/.test(process.env.TS_FAKE_CLAUDE || '') ? require('./lib/fake-claude').FakeSession : ClaudeSession;
  const s = new Cls({
    getSettings: runtimeSettings,
    engineRoot: settings.projectsRoot,
    channel: profile,
    onEvent: (e) => {
      if (e.type === 'slug') return bindSlug(e.slug);
      if (e.type === 'result' && e.turnUsage) {
        addUsage({ ...e.turnUsage, msgs: 1 });
        license.flushUsageSoon();
        setTimeout(() => claudeLimits(true).catch(() => {}), 1500);
      }
      if (!e.transient) appendLog(e);
      send('claude:event', e);
      apObserve(s, e);
      // 1.3: دبابيس الملاحظات، وإعادة المحاولة، ونسخ اللقطة الجاهزة
      if (current && current.session === s) {
        const failed = e.type === 'error' || (e.type === 'result' && e.isError);
        if (e.type === 'result' || e.type === 'error') pinsTurnEnd(!failed);
        if (failed) maybeRetry(s, e);
        else if (e.type === 'result' && current.retry) current.retry.n = 0;
        if (e.type === 'result') setTimeout(() => variantsCheck(), 300);
      }
    },
    onState: (st) => {
      send('claude:state', st);
      apObserveState(s, st);
      if (st === 'waiting') setTimeout(() => flushMsgQueue(s), 60);
    },
    canUseTool: (tool, input, o) => askPermission(s, tool, input, o),
    ...opts,
  });
  return s;
}

// ---------- طابور الرسائل (1.2): Claude شغال، الرسائل تنتظر دورها ----------
let msgSeq = 0;
function queueOf() {
  if (!current) return [];
  return (current.msgQueue = current.msgQueue || []);
}
function pushQueue() {
  send('claude:queue', queueOf().map(({ id, display, kind }) => ({ id, display, kind })));
}
function deliver(m) {
  cancelRetry();
  const entry = { type: 'user', kind: m.kind || '', display: m.display || m.text };
  if (m.image) entry.image = m.image;
  if (m.pin) entry.pin = m.pin;
  appendLog(entry);
  send('claude:event', entry);
  if (m.pin) pinSet(m.pin, 'working');
  // 1.3: سطور سياق تنتظر أول رسالة (مثلاً المستخدم اعتمد نسخة من «3 نسخ»): توصل ويّاها بدون دور إضافي
  let text = m.text;
  if (current.pendingCtx && current.pendingCtx.length) {
    text = `${current.pendingCtx.join('\n')}\n\n${text}`;
    current.pendingCtx = [];
  }
  current.turnPins = [...(current.turnPins || []), ...(m.pin ? [m.pin] : [])];
  return current.session.send(text, { images: m.image ? [m.image] : [] });
}

// ---------- 1.3: دبابيس الملاحظات على التايملاين ----------
// كل ملاحظة على لقطة أو مقطع أو ويه صورة تصير دبوس: برتقالي ينتظر، أصفر Claude يشتغل عليه، أخضر خلص
function pinsFile() {
  return current && current.session && current.session.metaDir ? path.join(current.session.metaDir, 'notes.json') : null;
}
function pinsList() {
  if (!current) return [];
  if (!current.pins) {
    const f = pinsFile();
    const list = f ? readJsonSafe(f, []) : [];
    current.pins = Array.isArray(list) ? list.filter((p) => p && p.id) : [];
  }
  return current.pins;
}
function pinsSave() {
  if (!current) return;
  const f = pinsFile();
  if (f) {
    try {
      writeJsonSafe(f, pinsList().slice(-300), { backup: false });
    } catch {}
  }
  send('notes:pins', pinsList());
}
function pinSet(id, status) {
  const p = pinsList().find((x) => x.id === id);
  if (!p || p.status === status) return;
  p.status = status;
  p.at2 = Date.now();
  pinsSave();
}
function pinsTurnEnd(ok) {
  if (!current || !current.turnPins || !current.turnPins.length) return;
  for (const id of current.turnPins) pinSet(id, ok ? 'done' : 'failed');
  current.turnPins = [];
}

// ---------- 1.3: إعادة المحاولة التلقائية للأخطاء المؤقتة (انقطاع النت، سيرفر Claude مزدحم) ----------
const RETRY_SECS = [15, 45, 90];
function cancelRetry() {
  if (!current || !current.retry) return;
  clearTimeout(current.retry.timer);
  if (current.retry.timer) send('claude:event', { type: 'retry', cancel: true, transient: true });
  current.retry.timer = null;
}
function maybeRetry(s, e) {
  if (!current || current.session !== s || (AP.cur && AP.cur.session === s)) return;
  const r = (current.retry = current.retry || { n: 0, timer: null });
  if (!e.transient) return;
  if (r.n >= RETRY_SECS.length) return send('claude:event', { type: 'retry', giveUp: true, transient: true });
  const secs = RETRY_SECS[r.n++];
  clearTimeout(r.timer);
  send('claude:event', { type: 'retry', in: secs, n: r.n, of: RETRY_SECS.length, transient: true });
  r.timer = setTimeout(() => {
    r.timer = null;
    if (!current || current.session !== s || s.state === 'running') return;
    deliver({ text: 'كمّل من وين ما وقفت (الدور السابق انقطع بسبب خطأ مؤقت بالاتصال).', kind: 'محاولة تلقائية', display: `كمّل (محاولة تلقائية ${r.n} من ${RETRY_SECS.length})` });
  }, secs * 1000);
}

// ---------- 1.3: نسخ بديلة للقطة («3 نسخ») ----------
// Claude يكتب كل نسخة كملف كامل جنب ملف اللقطة (Shot03.v1.tsx…) ويكتب variants.json بمجلد الجلسة.
// TinyStudio يبدّل محتوى ملف اللقطة بين الأصلية والنسخ (المعاينة تتحدث وحدها، بدون توكنز)،
// وبعدين «اعتمد هذي» أو «رجّع الأصلية»، وClaude يعرف بالاختيار ويه رسالتك الجاية
function variantsFile() {
  return current && current.session && current.session.metaDir ? path.join(current.session.metaDir, 'variants.json') : null;
}
function variantRoots() {
  if (!current) return [];
  return (current.mode === 'studio' ? [profile && profile.dir] : [current.dir, settings.channelDir]).filter(Boolean);
}
function variantBase() {
  return current.mode === 'studio' ? profile.dir : current.dir;
}
function insideRoots(p, roots) {
  const r = path.resolve(p).toLowerCase();
  return roots.some((d) => {
    const base = path.resolve(d).toLowerCase();
    return r !== base && r.startsWith(base + path.sep);
  });
}
const CODE_FILE = /\.(tsx|ts|jsx|js)$/i;
function variantsRead() {
  const f = variantsFile();
  if (!f || !fs.existsSync(f)) return null;
  const v = readJsonSafe(f, null);
  if (!v || typeof v !== 'object') return { error: 'variants.json مو مكتوب صح' };
  const roots = variantRoots();
  const abs = (p) => (p ? path.resolve(variantBase(), String(p)) : '');
  const file = abs(v.file);
  const versions = (Array.isArray(v.versions) ? v.versions : []).slice(0, 6).map(abs);
  const bad = (p) => !p || !CODE_FILE.test(p) || !insideRoots(p, roots) || !fs.existsSync(p);
  if (bad(file)) return { error: 'ملف اللقطة المكتوب بـ variants.json مو موجود', shot: String(v.shot || '') };
  const ok = versions.filter((p) => !bad(p) && path.resolve(p).toLowerCase() !== path.resolve(file).toLowerCase());
  if (!ok.length) return { error: 'ما لگيت ملفات النسخ', shot: String(v.shot || '') };
  const labels = Array.isArray(v.labels) ? v.labels : [];
  return {
    shot: String(v.shot || '').slice(0, 60),
    file,
    versions: ok,
    labels: ok.map((p) => String(labels[versions.indexOf(p)] || '').slice(0, 90)),
    shown: Number.isInteger(v.shown) ? v.shown : -1,
    mtime: fs.statSync(f).mtimeMs,
  };
}
function variantsPublic(v) {
  if (!v || v.error) return v;
  return { shot: v.shot, file: path.basename(v.file), count: v.versions.length, labels: v.labels, shown: v.shown };
}
function variantsCheck(force) {
  if (!current) return null;
  const v = variantsRead();
  if (!v) return null;
  if (!force) {
    if (current.variantsSeen === v.mtime) return null;
    current.variantsSeen = v.mtime;
    send('variants:ready', variantsPublic(v));
  }
  return variantsPublic(v);
}
const variantsBackup = () => path.join(current.session.metaDir, 'variants-original.txt');
function variantsShow(i) {
  if (!current) return null;
  const v = variantsRead();
  if (!v || v.error) return v;
  const bk = variantsBackup();
  if (!fs.existsSync(bk)) fs.writeFileSync(bk, fs.readFileSync(v.file));
  const src = i < 0 ? bk : v.versions[i];
  if (!src) return variantsPublic(v);
  fs.writeFileSync(v.file, fs.readFileSync(src));
  try {
    const raw = readJsonSafe(variantsFile(), {});
    raw.shown = i;
    writeJsonSafe(variantsFile(), raw, { backup: false });
    current.variantsSeen = fs.statSync(variantsFile()).mtimeMs;
  } catch {}
  return { ...variantsPublic(v), shown: i };
}
function variantsFinish(keep) {
  if (!current) return null;
  const v = variantsRead();
  if (!v) return null;
  const bk = variantsBackup();
  const chosen = keep && !v.error && v.shown >= 0 ? v.shown : -1;
  if (!v.error) {
    if (chosen < 0 && fs.existsSync(bk)) fs.writeFileSync(v.file, fs.readFileSync(bk));
    for (const p of v.versions) fs.rmSync(p, { force: true });
  }
  fs.rmSync(bk, { force: true });
  fs.rmSync(variantsFile(), { force: true });
  current.variantsSeen = null;
  if (!v.error) {
    const relf = path.relative(variantBase(), v.file).replace(/\\/g, '/');
    const label = chosen >= 0 && v.labels[chosen] ? ` («${v.labels[chosen]}»)` : '';
    (current.pendingCtx = current.pendingCtx || []).push(
      chosen >= 0
        ? `[TinyStudio] اللقطة ${v.shot}: المستخدم اعتمد النسخة ${chosen + 1}${label}، وصارت هي محتوى ${relf}. ملفات النسخ الثانية انحذفت.`
        : `[TinyStudio] اللقطة ${v.shot}: المستخدم رجّع النسخة الأصلية من ${relf} وما اعتمد أي نسخة جديدة. ملفات النسخ انحذفت.`,
    );
    const entry = { type: 'sys', text: chosen >= 0 ? `اعتمدت النسخة ${chosen + 1} للّقطة ${v.shot}${label}` : `رجعت النسخة الأصلية للّقطة ${v.shot}` };
    appendLog(entry);
    send('claude:event', entry);
  }
  return { ok: true, chosen };
}
function flushMsgQueue(session) {
  if (!current || current.session !== session) return;
  const q = queueOf();
  if (!q.length || session.state === 'running' || session.state === 'paused') return;
  const m = q.shift();
  pushQueue();
  deliver(m);
}

// ---------- ميزانية التوكنز لكل حلقة (اختيارية) ----------
function budgetOf(session) {
  let limit = 0;
  try {
    limit = +JSON.parse(fs.readFileSync(path.join(session.metaDir, 'budget.json'), 'utf8')).limit || 0;
  } catch {}
  const u = (session.meta && session.meta.usage) || {};
  return { limit, spent: (u.input || 0) + (u.output || 0) + (u.cacheRead || 0) + (u.cacheWrite || 0) };
}

// ---------- «اسألني قبل» (1.2): الأوامر الحساسة تنتظر موافقة المستخدم ----------
const PERM = new Map();
let permSeq = 0;
function sensitiveKind(tool, input) {
  if (tool !== 'Bash' && tool !== 'PowerShell') return null;
  const c = String((input && input.command) || '');
  if (/(^|[\s;&|(])(rm|rmdir|del|erase|rd|unlink|shred|Remove-Item|ri)(\s|$)|shutil\.rmtree|os\.remove|fs\.rm/i.test(c)) return 'delete';
  if (/\bgit\s+(push|reset|clean|rebase|restore|checkout\s+--)/i.test(c)) return 'git';
  if (/\b(npm|pnpm|yarn)\s+(i|install|add|uninstall|remove)\b|\bpip3?\s+(install|uninstall)\b|\b(winget|choco)\b/i.test(c)) return 'install';
  if (/\b(shutdown|format|reg\s+delete|taskkill|Stop-Process|Set-ExecutionPolicy)\b/i.test(c)) return 'system';
  if (/\b(curl|wget|Invoke-WebRequest|iwr|Invoke-RestMethod|irm)\b/i.test(c)) return 'network';
  if (input.run_in_background || (+input.timeout || 0) > 300000 || /remotion-cli\.js[^\n]*\srender\s|render\.mjs/i.test(c)) return 'long';
  return null;
}
function askPermission(session, tool, input, { signal } = {}) {
  const kind = sensitiveKind(tool, input);
  if (!kind || (settings.alwaysAllow || []).includes(kind) || !current || current.session !== session) return Promise.resolve({ behavior: 'allow', updatedInput: input });
  const id = ++permSeq;
  send('claude:event', { type: 'permission', id, kind, tool, detail: String(input.command || '').slice(0, 1200), transient: true });
  if (win && !win.isFocused()) notify('Claude ينتظر موافقتك', `أمر ${PERM_KIND[kind] || ''} بحلقة «${current.title || ''}»`);
  return new Promise((resolve) => {
    PERM.set(id, { resolve, input, kind });
    if (signal)
      signal.addEventListener('abort', () => {
        if (!PERM.delete(id)) return;
        send('claude:event', { type: 'permissionDone', id, aborted: true, transient: true });
        resolve({ behavior: 'deny', message: 'انلغى' });
      });
  });
}
const PERM_KIND = { delete: 'حذف ملفات', git: 'Git', install: 'تثبيت برامج', system: 'نظام', network: 'إنترنت', long: 'طويل' };
function answerPermission(id, decision) {
  const p = PERM.get(id);
  if (!p) return false;
  PERM.delete(id);
  if (decision === 'always') (settings.alwaysAllow = [...new Set([...(settings.alwaysAllow || []), p.kind])]), saveSettings();
  const allow = decision !== 'deny';
  const done = { type: 'permissionDone', id, kind: p.kind, allow, always: decision === 'always', detail: String(p.input.command || '').slice(0, 300) };
  appendLog(done);
  send('claude:event', done);
  p.resolve(allow ? { behavior: 'allow', updatedInput: p.input } : { behavior: 'deny', message: 'المستخدم رفض هذا الأمر. لا تعيده بنفس الشكل؛ إذا تحتاجه اشرحله ليش واسأله.' });
  return true;
}

// ---------- ملاحظة بالصوت (1.2): عامل Python يبقى شغال حتى الموديل يتحمّل مرة وحدة ----------
let dict = null;
let dictSeq = 0;
async function dictateWorker() {
  if (dict && dict.p.exitCode === null && !dict.p.killed) return dict;
  const py = await envsetup.pythonCmd();
  if (!py) throw new Error('python');
  const p = require('child_process').spawn(py.cmd, [...py.pre, extFile('dictate.py')], { env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }, windowsHide: true });
  const w = { p, waits: new Map(), buf: '', err: '' };
  p.stdout.on('data', (b) => {
    w.buf += b.toString();
    const lines = w.buf.split(/\r?\n/);
    w.buf = lines.pop();
    for (const l of lines) {
      let j;
      try {
        j = JSON.parse(l);
      } catch {
        continue;
      }
      const wt = j.id != null && w.waits.get(j.id);
      if (!wt) continue;
      if (j.msg) send('dictate:msg', j.msg);
      if (j.done) w.waits.delete(j.id), wt.resolve({ text: j.text || '', device: j.device });
      if (j.error) w.waits.delete(j.id), wt.reject(new Error(j.error));
    }
  });
  p.stderr.on('data', (b) => (w.err = (w.err + b.toString()).slice(-2000)));
  p.on('exit', () => {
    for (const wt of w.waits.values()) wt.reject(new Error(/faster_whisper|No module/i.test(w.err) ? 'whisper' : 'stopped'));
    if (dict === w) dict = null;
  });
  dict = w;
  return w;
}
async function dictate(file) {
  const w = await dictateWorker();
  clearTimeout(w.idle);
  const id = ++dictSeq;
  try {
    return await new Promise((resolve, reject) => {
      w.waits.set(id, { resolve, reject });
      w.p.stdin.write(JSON.stringify(file ? { id, src: file } : { id, warm: true }) + '\n');
    });
  } finally {
    // 10 دقايق بدون استخدام: نطفي العامل حتى ما ياخذ ذاكرة
    w.idle = setTimeout(() => {
      try {
        w.p.kill();
      } catch {}
    }, 10 * 60e3);
  }
}

// ---------- طابور الإنتاج: Claude يبني كذا حلقة ورا بعض (بالليل) ----------
// كل حلقة بجلسة Claude خاصة بالخلفية، بدون توقف للموافقة على الخطة. إذا فتحت الحلقة أثناء الشغل، الواجهة تاخذ نفس الجلسة
const AP = { jobs: [], running: false, cur: null, blocker: null, doneThisRun: 0, retryTimer: null };
// للتجربة بنسخة التطوير بس: جلسة وهمية بدون توكنز
const APSession = !app.isPackaged && process.env.TS_FAKE_CLAUDE ? require('./lib/fake-claude').FakeSession : ClaudeSession;
const apFile = () => path.join(app.getPath('userData'), 'autoprod.json');
const AP_MAX_TURNS = 40;
function apLoad() {
  try {
    AP.jobs = JSON.parse(fs.readFileSync(apFile(), 'utf8')).jobs || [];
  } catch {
    AP.jobs = [];
  }
  for (const j of AP.jobs) if (j.state === 'running' || j.state === 'waiting') j.state = 'pending';
}
function apSave() {
  try {
    fs.writeFileSync(apFile(), JSON.stringify({ jobs: AP.jobs }, null, 1));
  } catch {}
}
function apState() {
  return { running: AP.running, cur: AP.cur ? AP.cur.id : null, jobs: AP.jobs.map((j) => ({ ...j })) };
}
function apPush() {
  apSave();
  send('autoprod:status', apState());
}
const apDir = (id) => path.join(episodesRoot(), 'projects', path.basename(String(id)));
// مجلد الحلقة ينحفظ وقت الإضافة (لو بدلت القناة والطابور شغال)
const jobDir = (job) => job.dir || apDir(job.id);
function apProgress(job) {
  const m = projects.readManifest(jobDir(job)) || {};
  const shots = Array.isArray(m.shots) ? m.shots : [];
  job.total = shots.length;
  job.done = shots.filter((s) => s.status === 'done').length;
  if (m.title) job.title = m.title;
}
function apLog(job, e) {
  try {
    const f = path.join(jobDir(job), '.tinystudio', 'log.jsonl');
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.appendFileSync(f, JSON.stringify({ t: Date.now(), ...e }) + '\n');
  } catch {}
}
function apSay(job, text, display) {
  const entry = { type: 'user', kind: 'طابور الإنتاج', display: display || text };
  const ui = current && current.session === AP.cur.session;
  if (ui) appendLog(entry), send('claude:event', entry);
  else apLog(job, entry);
  AP.cur.session.send(text).catch(() => {});
}
const AP_RULES = 'هذا إنتاج تلقائي من «طابور الإنتاج» والمستخدم مو موجود: لا توقف تسأل ولا تنتظر موافقة على الخطة. إذا شي ناقص أو مو واضح، اختار الحل الأنسب وكمّل، واكتب ملاحظة قصيرة بالـ PROGRESS أو بآخر رسالة.';
function apStart(job) {
  const dir = jobDir(job);
  if (!projects.readManifest(dir)) return apFinish(job, 'failed', 'ما لگيت الحلقة');
  apProgress(job);
  job.state = 'running';
  job.started = job.started || Date.now();
  job.turns = 0;
  job.stall = 0;
  job.errors = 0;
  job.note = '';
  job.lastDone = job.done;
  job.lastTotal = job.total;
  let session;
  if (current && current.mode === 'standalone' && current.dir === dir) session = current.session;
  else {
    const title = (projects.readManifest(dir) || {}).title || job.id;
    session = new APSession({
      getSettings: () => ({ ...runtimeSettings(), approvePlan: false }),
      engineRoot: settings.projectsRoot,
      channel: profile,
      mode: 'standalone',
      projectDir: dir,
      metaDir: path.join(dir, '.tinystudio'),
      title,
      channelSkills: syncChannelSkills(dir),
      fonts: projectFonts(dir).map((f) => f.family),
      onEvent: (e) => {
        if (e.type === 'result' && e.turnUsage) addUsage({ ...e.turnUsage, msgs: 1 }), license.flushUsageSoon();
        const ui = current && current.session === session;
        if (ui) !e.transient && appendLog(e), send('claude:event', e);
        else if (!e.transient) apLog(job, e);
        apObserve(session, e);
      },
      onState: (st) => {
        if (current && current.session === session) send('claude:state', st);
        apObserveState(session, st);
        if (st === 'waiting') setTimeout(() => flushMsgQueue(session), 60);
      },
    });
  }
  AP.cur = { id: job.id, job, session, owned: !(current && current.session === session) };
  track('autoprod');
  apPush();
  const first = job.total
    ? `كمّل إنتاج الحلقة «${job.title}» من وين ما وقفت لحد ما تخلص كل اللقطات (خلص ${job.done} من ${job.total}). ${AP_RULES}`
    : `ابدأ إنتاج الحلقة «${job.title}»: اقرأ تعليمات القناة والسكربت، واكتب خطة اللقطات في tinystudio.json، وبعدين ابنِ كل اللقطات وحدة وحدة لحد ما تخلص الحلقة كلها. ${AP_RULES}`;
  apSay(job, first, job.total ? 'كمّل الحلقة (طابور الإنتاج)' : 'ابدأ الإنتاج (طابور الإنتاج)');
}
function apObserve(session, e) {
  if (!AP.cur || AP.cur.session !== session) return;
  const job = AP.cur.job;
  if (e.type === 'error' || (e.type === 'result' && e.isError)) {
    const text = String(e.text || '');
    if (e.needsLogin) return apFinish(job, 'failed', 'Claude يحتاج تسجيل دخول (الإعدادات ← حساب Claude)');
    // خلص حد الاستخدام: ننتظر لحد ما يتجدد ونكمّل
    if (/limit|usage|rate|quota|overloaded|529/i.test(text)) return apWaitLimit(job, text);
    job.errors = (job.errors || 0) + 1;
    if (job.errors >= 3) return apFinish(job, 'failed', text.slice(0, 160) || 'خطأ من Claude');
    clearTimeout(AP.retryTimer);
    AP.retryTimer = setTimeout(() => AP.cur && AP.cur.job === job && apSay(job, `كمّل إنتاج الحلقة. ${AP_RULES}`, 'كمّل (بعد خطأ)'), 30e3);
    return;
  }
  if (e.type !== 'result') return;
  apProgress(job);
  const bud = budgetOf(session);
  if (bud.limit && bud.spent >= bud.limit) return apFinish(job, 'failed', 'وصلت ميزانية التوكنز مال الحلقة. زيدها من شريط Claude وأعد الحلقة.');
  if (job.total > 0 && job.done >= job.total) return apFinish(job, 'done');
  const progressed = job.total > (job.lastTotal || 0) || job.done > (job.lastDone || 0);
  job.lastTotal = job.total;
  job.lastDone = job.done;
  job.stall = progressed ? 0 : (job.stall || 0) + 1;
  job.turns = (job.turns || 0) + 1;
  if (job.stall >= 3) return apFinish(job, 'failed', `Claude وقف بدون تقدّم (خلص ${job.done} من ${job.total || '؟'} لقطة). افتح الحلقة وشوف آخر رسالة.`);
  if (job.turns >= AP_MAX_TURNS) return apFinish(job, 'failed', 'طالت هواية بدون ما تخلص');
  apPush();
  const left = job.total - job.done;
  apSay(job, job.total ? `كمّل: باقي ${left} لقطة من ${job.total}. ابنِ الي بعدها وكمّل لحد الأخير. ${AP_RULES}` : `اكتب خطة اللقطات وكمّل البناء. ${AP_RULES}`, job.total ? `كمّل (باقي ${left} لقطة)` : 'كمّل');
}
function apObserveState(session, st) {
  if (!AP.cur || AP.cur.session !== session) return;
  // المستخدم وگّف Claude بنفسه من الحلقة
  if (st === 'paused') apFinish(AP.cur.job, 'stopped', 'وگّفته من الحلقة');
}
function apWaitLimit(job, text) {
  job.state = 'waiting';
  job.note = 'خلص حد استخدام Claude. ينتظر لحد ما يتجدد ويكمّل وحده.';
  job.waitSince = job.waitSince || Date.now();
  apPush();
  clearTimeout(AP.retryTimer);
  if (Date.now() - job.waitSince > 12 * 3600e3) return apFinish(job, 'failed', 'حد استخدام Claude ما تجدد خلال 12 ساعة');
  AP.retryTimer = setTimeout(async () => {
    if (!AP.cur || AP.cur.job !== job) return;
    let lim = null;
    try {
      lim = await claudeLimits(true);
    } catch {}
    const full = lim && ((lim.session && lim.session.pct >= 100) || (lim.week && lim.week.pct >= 100));
    if (full) return apWaitLimit(job, text);
    job.state = 'running';
    job.note = '';
    job.waitSince = null;
    apPush();
    apSay(job, `كمّل إنتاج الحلقة من وين ما وقفت. ${AP_RULES}`, 'كمّل (تجدد الحد)');
  }, !app.isPackaged && process.env.TS_FAKE_RETRY ? +process.env.TS_FAKE_RETRY : 20 * 60e3);
}
function apFinish(job, state, note = '') {
  clearTimeout(AP.retryTimer);
  job.state = state;
  job.note = note;
  job.finished = Date.now();
  if (AP.cur && AP.cur.job === job) {
    const { session, owned } = AP.cur;
    AP.cur = null;
    // الجلسة مالت الخلفية تتسكر، إلا إذا الحلقة مفتوحة بالواجهة (تكمل وياها)
    if (owned && !(current && current.session === session)) session.close();
  }
  if (state === 'done') {
    AP.doneThisRun++;
    track('autoprod_done');
    const left = AP.jobs.filter((j) => j.state === 'pending').length;
    notify(`خلصت حلقة «${job.title}»`, left ? `باقي ${left} بطابور الإنتاج` : 'افتحها وراجعها وصدّرها', null);
  } else if (state === 'failed') notify(`ما كملت حلقة «${job.title}»`, note.slice(0, 120));
  apPush();
  if (AP.running && state !== 'stopped') setTimeout(apNext, 1500);
  else if (state === 'stopped') apStop();
}
function apNext() {
  if (!AP.running || AP.cur) return;
  const job = AP.jobs.find((j) => j.state === 'pending');
  if (!job) {
    const n = AP.doneThisRun;
    apStop();
    if (n) notify('طابور الإنتاج خلص', `${n === 1 ? 'حلقة وحدة جاهزة' : n === 2 ? 'حلقتين جاهزات' : `${n} حلقات جاهزة`} للمراجعة`);
    return;
  }
  apStart(job);
}
function apRun() {
  if (AP.running) return apState();
  if (studioMode()) throw new Error('studio');
  if (!AP.jobs.some((j) => j.state === 'pending')) throw new Error('empty');
  AP.running = true;
  AP.doneThisRun = 0;
  // الحاسبة ما تنام والطابور شغال
  if (AP.blocker == null) AP.blocker = powerSaveBlocker.start('prevent-app-suspension');
  apNext();
  apPush();
  return apState();
}
function apStop() {
  AP.running = false;
  clearTimeout(AP.retryTimer);
  if (AP.cur) {
    const { job, session, owned } = AP.cur;
    AP.cur = null;
    if (job.state === 'running' || job.state === 'waiting') (job.state = 'pending'), (job.note = 'انوگف قبل ما يخلص');
    if (owned && !(current && current.session === session)) session.close();
    else session.interrupt().catch(() => {});
  }
  if (AP.blocker != null) {
    try {
      powerSaveBlocker.stop(AP.blocker);
    } catch {}
    AP.blocker = null;
  }
  apPush();
}

// حلقة جديدة بوضع الاستوديو: أول ما Claude يختار الـ slug نربط الجلسة بالفيلم
function bindSlug(slug) {
  if (!current || current.mode !== 'studio' || current.slugBound) return;
  current.slugBound = true;
  const target = path.join(sessionsRoot(), slug);
  current.session.moveMeta(target);
  current.logFile = path.join(current.session.metaDir, 'log.jsonl');
  current.id = slug;
  attachStudioWatchers(slug);
  openFilmPreview(slug);
  send('episode:bound', { id: slug, episode: channel.episode(profile, slug) });
}

function attachStudioWatchers(slug) {
  const dir = path.join(profile.filmsDir, slug);
  const push = () => {
    if (current && current.id === slug) send('episode:progress', { progress: channel.readProgress(profile, slug), episode: channel.episode(profile, slug) });
  };
  if (fs.existsSync(dir)) current.watchers.push(watchFile(dir, ['PROGRESS.md', '.status', 'film.json'], push));
}

async function filmAudio(slug) {
  const files = channel.audioSources(profile, slug);
  const fps = profile.fps || 60;
  const out = [];
  let from = 0;
  for (const f of files) {
    const dur = Math.round((await media.duration(f)) * fps);
    out.push({ file: f, from, dur });
    from += dur;
  }
  return out;
}

const SYSTEM_FONTS = ['Segoe UI', 'Tahoma', 'Arial', 'Sakkal Majalla', 'Traditional Arabic', 'Simplified Arabic'];

// يراقب edit.json: إذا Claude عدّله نبلّغ الواجهة
function watchEdl() {
  if (!current || !current.edlFile) return;
  const dir = path.dirname(current.edlFile);
  fs.mkdirSync(dir, { recursive: true });
  current.watchers.push(
    watchFile(dir, [path.basename(current.edlFile)], () => {
      try {
        const txt = fs.readFileSync(current.edlFile, 'utf8');
        if (txt === current.edlWritten) return;
        const e = JSON.parse(txt);
        preview.allow(edl.mediaOf(e));
        send('edl:changed', e);
      } catch {}
    }),
  );
}

async function openFilmPreview(slug) {
  if (!profile.canPreview) {
    send('preview:status', { state: 'error', errors: ['محرك القناة ما بيه @remotion/player أو esbuild، فالمعاينة ما تشتغل.'] });
    return;
  }
  const audio = await filmAudio(slug);
  await preview.ensureServer();
  preview.allow(audio.map((a) => a.file));
  const fonts = (profile.fonts || []).map((f) => ({ family: f.family, url: `${preview.base}/${f.file}` }));
  const target = { kind: 'film', engineDir: profile.engineDir, slug, fontGate: profile.fontGate };
  if (current && current.id === slug) {
    Object.assign(current, { audio, fonts, target, edlFile: path.join(profile.filmsDir, slug, 'tinystudio', 'edit.json') });
    watchEdl();
  }
  try {
    await preview.open(target, fonts);
  } catch (e) {
    send('preview:status', { state: 'error', errors: [String(e.message || e)] });
  }
}

async function openStudioEpisode(id) {
  const isNew = id.startsWith('new-');
  const metaDir = path.join(sessionsRoot(), id);
  const ep = isNew ? null : channel.episode(profile, id);
  current = {
    mode: 'studio',
    id,
    title: ep ? ep.title : 'حلقة جديدة',
    watchers: [],
    slugBound: !isNew,
    logFile: path.join(metaDir, 'log.jsonl'),
  };
  current.session = makeSession({ mode: 'studio', metaDir, title: current.title });
  if (!isNew) {
    attachStudioWatchers(id);
    openFilmPreview(id);
  }
  return {
    mode: 'studio',
    id,
    title: current.title,
    episode: ep,
    progress: isNew ? '' : channel.readProgress(profile, id),
    log: readLog(current.logFile),
    usage: current.session.usage(),
    state: current.session.state,
    fps: profile.fps || 60,
  };
}

async function openStandalone(id) {
  const dir = path.join(episodesRoot(), 'projects', id);
  const manifest = projects.readManifest(dir);
  if (!manifest) throw new Error('ما لگيت المشروع');
  const pfonts = projectFonts(dir);
  current = { mode: 'standalone', id, dir, title: manifest.title, watchers: [], logFile: path.join(dir, '.tinystudio', 'log.jsonl') };
  if (AP.cur && AP.cur.job.dir === dir) current.session = AP.cur.session;
  else current.session = makeSession({ mode: 'standalone', projectDir: dir, metaDir: path.join(dir, '.tinystudio'), title: manifest.title, channelSkills: syncChannelSkills(dir), fonts: pfonts.map((f) => f.family) });
  current.watchers.push(
    watchFile(dir, ['tinystudio.json'], () => {
      const m = projects.readManifest(dir);
      if (m && current && current.dir === dir) send('manifest', m);
    }),
  );
  const fps = manifest.fps || 30;
  let from = 0;
  current.audio = (manifest.voiceover || []).map((v) => {
    const a = { file: path.join(dir, 'public', v.file), from, dur: Math.ceil((v.durationSec || 0) * fps) };
    from += a.dur;
    return a;
  });
  current.fonts = [];
  current.target = { kind: 'project', engineDir: settings.projectsRoot, projectDir: dir };
  current.edlFile = path.join(dir, 'edit.json');
  watchEdl();
  const cur = current;
  preview.ensureServer().then(() => {
    preview.allow([...cur.audio.map((a) => a.file), ...pfonts.map((f) => f.path)]);
    cur.fonts = pfonts.map((f) => ({ family: f.family, url: `${preview.base}/__f/${encodeURIComponent(f.path)}` }));
    return preview.open(cur.target, cur.fonts);
  }).catch((e) => send('preview:status', { state: 'error', errors: [String(e.message || e)] }));
  return {
    mode: 'standalone',
    id,
    title: manifest.title,
    manifest,
    log: readLog(current.logFile),
    usage: current.session.usage(),
    state: current.session.state,
    fps: manifest.fps || 30,
  };
}

function writeManifest(dir, manifest) {
  const file = path.join(dir, 'tinystudio.json');
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(manifest, null, 2));
  fs.renameSync(tmp, file);
}

function episodeCard(input) {
  const vo = (input.vo || []).map((p) => `"${p}"`).join(' ');
  return [
    '## بطاقة الحلقة',
    '```text',
    `العنوان أو الفكرة: ${input.title}${input.idea ? `\n${input.idea}` : ''}`,
    `الـ slug (اختياري): ${input.slug || ''}`,
    `ملفات الفويس أوفر (بالترتيب): ${vo}`,
    `ملاحظات خاصة (اختياري): ${input.notes || ''}`,
    'السكربت:',
    input.script,
    '```',
  ].join('\n');
}

// ---------- IPC ----------
function registerIpc() {
  ipcMain.handle('settings:get', () => {
    loadSettings();
    return publicSettings();
  });
  ipcMain.handle('settings:set', (_e, patch) => {
    const p = { ...patch };
    if ('apiKey' in p) {
      const k = String(p.apiKey || '').trim();
      settings.apiKeyEnc = k && safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(k).toString('base64') : '';
      delete p.apiKey;
    }
    delete p.apiKeyEnc;
    const channelChanged = p.channelDir !== undefined && p.channelDir !== settings.channelDir;
    // تبديل لقناة ثانية (بعد أول قناة) يحتاج «أكثر من قناة»
    if (channelChanged && settings.channelDir && p.channelDir) requireFeature('channels');
    settings = { ...settings, ...p };
    if (channelChanged) rememberChannel(settings.channelDir);
    saveSettings();
    if (channelChanged) {
      closeEpisode();
      scanChannel();
    }
    return publicSettings();
  });

  // ---------- طابور الإنتاج ----------
  ipcMain.handle('autoprod:state', () => apState());
  ipcMain.handle('autoprod:add', (_e, ids) => {
    requireFeature('autoprod');
    if (studioMode()) throw new Error('studio');
    let n = 0;
    for (const id of [].concat(ids || [])) {
      const dir = apDir(id);
      const m = projects.readManifest(dir);
      if (!m || AP.jobs.some((j) => j.id === id && (j.state === 'pending' || j.state === 'running' || j.state === 'waiting'))) continue;
      AP.jobs = AP.jobs.filter((j) => j.id !== id);
      const job = { id: path.basename(String(id)), dir, title: m.title || id, state: 'pending', added: Date.now() };
      apProgress(job);
      AP.jobs.push(job);
      n++;
    }
    apPush();
    return { ...apState(), added: n };
  });
  ipcMain.handle('autoprod:remove', (_e, id) => {
    if (AP.cur && AP.cur.id === id) apStop();
    AP.jobs = AP.jobs.filter((j) => j.id !== id);
    apPush();
    return apState();
  });
  ipcMain.handle('autoprod:clear', () => {
    AP.jobs = AP.jobs.filter((j) => j.state === 'pending' || j.state === 'running' || j.state === 'waiting');
    apPush();
    return apState();
  });
  ipcMain.handle('autoprod:move', (_e, { id, dir }) => {
    const i = AP.jobs.findIndex((j) => j.id === id);
    const k = i + (dir < 0 ? -1 : 1);
    if (i >= 0 && k >= 0 && k < AP.jobs.length) [AP.jobs[i], AP.jobs[k]] = [AP.jobs[k], AP.jobs[i]];
    apPush();
    return apState();
  });
  ipcMain.handle('autoprod:run', () => {
    requireFeature('autoprod');
    return apRun();
  });
  ipcMain.handle('autoprod:stop', () => {
    apStop();
    return apState();
  });

  // ---------- هوية القناة (شعار، مقدمة وخاتمة، ألوان أشرطة الأسماء): لكل قناة إعداداتها ----------
  const BRAND_DEF = { enabled: false, logo: '', pos: 'tr', size: 10, opacity: 85, intro: '', introKind: '', introSec: 3, outro: '', outroKind: '', outroSec: 4, color: '#e5a84f', text: '#ffffff' };
  const brandKey = () => settings.channelDir || '-';
  const brandOf = () => ({ ...BRAND_DEF, ...((settings.brands || {})[brandKey()] || {}) });
  const brandDir = () => path.join(app.getPath('userData'), 'brand');
  ipcMain.handle('brand:get', () => {
    const b = brandOf();
    for (const k of ['logo', 'intro', 'outro']) {
      if (!b[k]) continue;
      if (fs.existsSync(b[k])) preview.allow([b[k]]);
      else b[`${k}Missing`] = true;
    }
    return b;
  });
  ipcMain.handle('brand:set', (_e, patch = {}) => {
    if (patch.enabled) requireFeature('brand');
    const b = brandOf();
    for (const k of Object.keys(BRAND_DEF)) if (k in patch) b[k] = patch[k];
    b.size = Math.max(4, Math.min(25, +b.size || 10));
    b.opacity = Math.max(10, Math.min(100, +b.opacity || 85));
    if (!['tr', 'tl', 'br', 'bl'].includes(b.pos)) b.pos = 'tr';
    settings.brands = { ...(settings.brands || {}), [brandKey()]: b };
    saveSettings();
    return b;
  });
  // الملف ينسخ لمجلد البرنامج حتى لو انحذف أو تحرك الأصلي يبقى يشتغل
  ipcMain.handle('brand:pick', async (_e, kind) => {
    const logo = kind === 'logo';
    const r = await dialog.showOpenDialog(win, {
      title: logo ? 'اختار شعار القناة' : kind === 'intro' ? 'اختار المقدمة' : 'اختار الخاتمة',
      filters: logo ? [{ name: 'صورة', extensions: ['png', 'webp', 'svg', 'jpg', 'jpeg'] }] : [{ name: 'فيديو أو صورة', extensions: ['mp4', 'mov', 'webm', 'mkv', 'png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile'],
    });
    if (r.canceled || !r.filePaths[0]) return null;
    const src = r.filePaths[0];
    const isVid = /\.(mp4|mov|webm|mkv)$/i.test(src);
    if (fs.statSync(src).size > 400e6) throw new Error('الملف كبير هواية (أكثر من 400MB)');
    fs.mkdirSync(brandDir(), { recursive: true });
    const dest = path.join(brandDir(), `${kind}-${Date.now()}${path.extname(src).toLowerCase()}`);
    fs.copyFileSync(src, dest);
    const sec = isVid ? await media.duration(dest).catch(() => 0) : 0;
    preview.allow([dest]);
    return { path: dest, kind: isVid ? 'video' : 'image', sec, name: path.basename(src) };
  });

  // ---------- مكتبة الصوتيات المجانية (Openverse عن طريق سيرفر الاشتراكات) ----------
  const soundDir = () => path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'TinyStudio', 'sounds');
  const soundFile = (item) => {
    const url = String((item && item.url) || '');
    if (!/^https:\/\//i.test(url)) throw new Error('bad_url');
    const ext = (/\.(mp3|wav|ogg|oga|flac|m4a|aac)(?:$|[?#])/i.exec(url) || [0, 'mp3'])[1].toLowerCase();
    const id = crypto.createHash('sha1').update(url).digest('hex').slice(0, 16);
    return path.join(soundDir(), `${id}.${ext}`);
  };
  // البحث مباشرة من جهاز المستخدم (كل جهاز عنده حد Openverse الخاص بيه)، وإذا ما رد فعن طريق السيرفر
  const soundCache = new Map();
  async function openverse(q, type, page) {
    const p = new URLSearchParams({ page_size: '20', page: String(page), mature: 'false' });
    if (q) p.set('q', q);
    if (type === 'sfx') p.set('source', 'freesound'), p.set('license', 'cc0,by');
    else p.set('category', 'music'), p.set('license', 'cc0,by,by-sa,pdm');
    const r = await net.fetch(`https://api.openverse.org/v1/audio/?${p}`, { headers: { 'user-agent': `TinyStudio/${app.getVersion()} (https://github.com/Zi27t/tinystudio-releases)` } });
    if (!r.ok) throw new Error(r.status === 429 ? 'too_many' : `source ${r.status}`);
    const j = await r.json();
    const cut = (s, n) => String(s == null ? '' : s).slice(0, n);
    return {
      total: j.result_count || 0,
      pages: j.page_count || 0,
      results: (j.results || []).map((x) => ({ id: x.id, title: cut(x.title, 120), creator: cut(x.creator, 80), license: x.license, version: x.license_version, duration: x.duration || 0, url: x.url, page: x.foreign_landing_url, provider: x.provider })).filter((x) => /^https:\/\//.test(x.url || '')),
    };
  }
  ipcMain.handle('sounds:search', async (_e, { q, type, page }) => {
    q = String(q || '').trim().slice(0, 80);
    type = type === 'sfx' ? 'sfx' : 'music';
    page = Math.max(1, Math.min(20, +page || 1));
    const key = `${type}|${q.toLowerCase()}|${page}`;
    const hit = soundCache.get(key);
    if (hit && Date.now() - hit.at < 3600e3) return hit.data;
    let data;
    try {
      data = await openverse(q, type, page);
    } catch (e1) {
      let r;
      try {
        r = await net.fetch(`${license.server()}/api/audio?${new URLSearchParams({ q, type, page: String(page) })}`, { headers: { 'user-agent': `TinyStudio/${app.getVersion()}` } });
      } catch {
        throw new Error(/too_many/.test(e1.message) ? 'too_many' : /source/.test(e1.message) ? 'source' : 'offline');
      }
      if (!r.ok) throw new Error(r.status === 429 || /too_many/.test(e1.message) ? 'too_many' : 'source');
      data = await r.json();
    }
    if (soundCache.size > 200) soundCache.clear();
    soundCache.set(key, { at: Date.now(), data });
    if (page === 1) track('library');
    return data;
  });
  const soundBusy = new Map();
  ipcMain.handle('sounds:get', async (_e, { item, fps }) => {
    const file = soundFile(item);
    if (!fs.existsSync(file)) {
      if (!soundBusy.has(file))
        soundBusy.set(
          file,
          (async () => {
            const r = await net.fetch(String(item.url), { headers: { 'user-agent': `TinyStudio/${app.getVersion()}` } });
            if (!r.ok) throw new Error(`download ${r.status}`);
            const type = String(r.headers.get('content-type') || '');
            if (/text\/html|application\/json/i.test(type)) throw new Error('not_audio');
            if (+r.headers.get('content-length') > 80e6) throw new Error('too_big');
            const buf = Buffer.from(await r.arrayBuffer());
            if (buf.length > 80e6 || buf.length < 1000) throw new Error(buf.length < 1000 ? 'not_audio' : 'too_big');
            fs.mkdirSync(soundDir(), { recursive: true });
            fs.writeFileSync(`${file}.part`, buf);
            fs.renameSync(`${file}.part`, file);
          })().finally(() => soundBusy.delete(file)),
        );
      await soundBusy.get(file);
    }
    preview.allow([file]);
    const sec = await media.duration(file).catch(() => 0);
    const name = `${projects.safeName(item.title || 'sound').slice(0, 60)}${path.extname(file)}`;
    return { path: file, dur: Math.max(1, Math.round((sec || (item.duration || 0) / 1000 || 5) * (fps || 30))), sec, name };
  });

  // ---------- نقل الحلقات (.tinystudio) ----------
  const epDirOf = (id) => {
    if (studioMode() && !String(id).startsWith('ep-')) throw new Error('studio');
    const dir = path.join(episodesRoot(), 'projects', path.basename(String(id)));
    if (!fs.existsSync(path.join(dir, 'tinystudio.json'))) throw new Error('ما لگيت الحلقة');
    return dir;
  };
  const isEpisodeFile = (f) => typeof f === 'string' && /\.(tinystudio|zip)$/i.test(f) && fs.existsSync(f);
  ipcMain.handle('transfer:export', async (_e, id) => {
    const dir = epDirOf(id);
    const m = projects.readManifest(dir) || {};
    const r = await dialog.showSaveDialog(win, {
      title: 'تصدير الحلقة كملف',
      defaultPath: path.join(app.getPath('documents'), `${projects.safeName(m.title || id)}.tinystudio`),
      filters: [{ name: 'حلقة TinyStudio', extensions: ['tinystudio'] }],
    });
    if (r.canceled || !r.filePath) return { canceled: true };
    const out = /\.tinystudio$/i.test(r.filePath) ? r.filePath : `${r.filePath}.tinystudio`;
    const res = await transfer.exportEpisode({ dir, out, version: app.getVersion() });
    track('transfer_out');
    shell.showItemInFolder(out);
    return res;
  });
  ipcMain.handle('transfer:pick', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'استيراد حلقة', filters: [{ name: 'حلقة TinyStudio', extensions: ['tinystudio', 'zip'] }], properties: ['openFile'] });
    return r.canceled ? null : r.filePaths[0] || null;
  });
  ipcMain.handle('transfer:peek', async (_e, file) => {
    if (!isEpisodeFile(file)) throw new Error('هذا مو ملف حلقة TinyStudio');
    return { ...(await transfer.peek(file)), size: fs.statSync(file).size, name: path.basename(file) };
  });
  ipcMain.handle('transfer:import', async (_e, file) => {
    if (!isEpisodeFile(file)) throw new Error('هذا مو ملف حلقة TinyStudio');
    if (studioMode()) throw new Error('studio');
    const r = await transfer.importEpisode({ file, projectsDir: path.join(episodesRoot(), 'projects') });
    track('transfer_in');
    return r;
  });
  ipcMain.handle('transfer:pending', () => {
    const f = pendingImport;
    pendingImport = null;
    return f;
  });

  ipcMain.handle('app:legal', (_e, name) => {
    if (!['terms', 'privacy'].includes(name)) return '';
    try {
      return fs.readFileSync(path.join(__dirname, 'src', 'legal', `${name}.md`), 'utf8');
    } catch {
      return '';
    }
  });
  ipcMain.handle('app:state', () => ({ settings: publicSettings(), channel: publicProfile(), mode: modeName(), version: app.getVersion(), packaged: app.isPackaged }));
  ipcMain.handle('channel:scan', () => {
    scanChannel();
    return { channel: publicProfile(), mode: modeName() };
  });
  // قناة جديدة: مجلد ستايل جاهز (تعليمات، خطوط، ملفات، سكلز)
  ipcMain.handle('channel:create', (_e, { parent, info }) => {
    if (settings.channelDir) requireFeature('channels');
    const dir = channel.scaffold(parent, info);
    settings.channelDir = dir;
    rememberChannel(dir);
    saveSettings();
    closeEpisode();
    scanChannel();
    return { dir, channel: publicProfile(), mode: modeName() };
  });
  ipcMain.handle('channel:config', (_e, cfg) => {
    if (!profile) return null;
    channel.saveConfig(profile.dir, cfg);
    scanChannel();
    return { channel: publicProfile(), mode: modeName() };
  });
  ipcMain.handle('channel:openGuide', () => {
    if (!profile) return false;
    const f = ['CLAUDE.md', 'STYLE.md', 'README.md'].map((n) => path.join(profile.dir, n)).find((p) => fs.existsSync(p));
    if (f) shell.openPath(f);
    return !!f;
  });

  // ---------- البيئة ----------
  ipcMain.handle('env:check', () => envsetup.check(settings.projectsRoot));
  ipcMain.handle('env:install', (_e, id) => envsetup.install(id, settings.projectsRoot, (l) => send('env:log', { id, line: l })));

  // ---------- التحديثات ----------
  ipcMain.handle('update:state', () => updater.getState());
  ipcMain.handle('update:check', () => updater.check());
  ipcMain.handle('update:install', () => updater.install());
  ipcMain.handle('app:openExternal', (_e, url) => /^https:\/\//.test(String(url)) && shell.openExternal(url));

  ipcMain.handle('dialog:folder', async (_e, title) => {
    const r = await dialog.showOpenDialog(win, { title, properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('dialog:files', async (_e, { title, kind }) => {
    const filters =
      kind === 'audio'
        ? [{ name: 'ملفات صوت', extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'] }]
        : kind === 'text'
          ? [{ name: 'نص', extensions: ['txt', 'md'] }]
          : [{ name: 'صور وفيديو وصوت', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'mp4', 'webm', 'mov', 'mp3', 'wav'] }];
    const r = await dialog.showOpenDialog(win, { title, filters, properties: kind === 'text' ? ['openFile'] : ['openFile', 'multiSelections'] });
    return r.canceled ? [] : r.filePaths;
  });
  ipcMain.handle('file:readText', (_e, p) => fs.readFileSync(p, 'utf8'));
  ipcMain.handle('file:open', (_e, p) => shell.openPath(p));
  ipcMain.handle('file:reveal', (_e, p) => shell.showItemInFolder(p));
  ipcMain.handle('media:duration', (_e, p) => media.duration(p));

  ipcMain.handle('engine:status', () => ({ installed: engine.isInstalled(settings.projectsRoot), root: settings.projectsRoot }));
  ipcMain.handle('engine:install', () => engine.install(settings.projectsRoot, (l) => send('engine:log', l)));

  ipcMain.handle('auth:status', () => authStatus(runtimeSettings()));
  ipcMain.handle('auth:login', () => openLogin());
  ipcMain.handle('skills:list', () => projects.listSkills());

  ipcMain.handle('episodes:list', () =>
    studioMode() ? channel.listEpisodes(profile) : projects.list(episodesRoot()).map((p) => ({ ...p, isMain: true, status: p.shotsTotal && p.shotsDone === p.shotsTotal ? 'done' : 'active' })),
  );

  ipcMain.handle('episode:create', (_e, input) => {
    if (studioMode()) return { id: `new-${Date.now()}`, mode: 'studio', input };
    const extra = styleMode() ? { fonts: (profile.styleFonts || []).map((f) => f.path), fps: input.fps || profile.fps, format: input.format || profile.config.format } : {};
    return { ...projects.create(episodesRoot(), { ...input, ...extra }), mode: 'standalone' };
  });
  ipcMain.handle('episode:open', async (_e, id) => {
    closeEpisode();
    return studioMode() && !id.startsWith('ep-') ? openStudioEpisode(id) : openStandalone(id);
  });
  ipcMain.handle('episode:close', () => closeEpisode());
  ipcMain.handle('episode:reveal', () => {
    if (!current) return;
    if (current.mode === 'studio') shell.openPath(current.slugBound ? path.join(profile.filmsDir, current.id) : profile.dir);
    else shell.openPath(current.dir);
  });
  // أول رسالة لحلقة جديدة بوضع الاستوديو: برومت القناة نفسه + بطاقة الحلقة
  ipcMain.handle('episode:startStudio', async (_e, input) => {
    if (!current || current.mode !== 'studio') return false;
    const prompt = profile.promptFile ? fs.readFileSync(profile.promptFile, 'utf8') : '';
    const text = `${prompt}\n\n${episodeCard(input)}`;
    const entry = { type: 'user', kind: 'بدء الإنتاج', display: `ابدأ حلقة «${input.title}» حسب خط إنتاج القناة` };
    appendLog(entry);
    send('claude:event', entry);
    await current.session.send(text);
    return true;
  });

  ipcMain.handle('manifest:write', (_e, manifest) => {
    if (!current || current.mode !== 'standalone') return false;
    writeManifest(current.dir, manifest);
    return true;
  });

  ipcMain.handle('claude:send', async (_e, { text, kind, display, force, image, pin }) => {
    if (!current) return false;
    // ميزانية الحلقة (اختيارية)
    const b = budgetOf(current.session);
    if (b.limit && b.spent >= b.limit && !force) return { over: true, ...b };
    cancelRetry();
    // 1.3: الصورة لازم تكون من فريمات هذي الحلقة (ما نرسل أي ملف ثاني)
    const img = image && current.session.metaDir && path.resolve(String(image)).toLowerCase().startsWith(path.resolve(current.session.metaDir, 'frames').toLowerCase()) && fs.existsSync(image) ? path.resolve(String(image)) : null;
    let pinId = null;
    if (pin && typeof pin === 'object' && Number.isFinite(+pin.frame)) {
      pinId = 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      pinsList().push({
        id: pinId,
        at: Date.now(),
        frame: Math.max(0, Math.round(+pin.frame)),
        to: Number.isFinite(+pin.to) ? Math.round(+pin.to) : null,
        shot: pin.shot ? String(pin.shot).slice(0, 60) : '',
        text: String(pin.text || display || '').slice(0, 400),
        image: img ? path.basename(img) : '',
        status: current.session.state === 'running' ? 'queued' : 'working',
      });
      pinsSave();
    }
    // Claude شغال: الرسالة تنتظر دورها (تتعدل أو تنحذف قبل ما توصله)
    if (current.session.state === 'running') {
      queueOf().push({ id: ++msgSeq, text, kind: kind || '', display: display || text, image: img, pin: pinId });
      pushQueue();
      return { queued: true, pin: pinId };
    }
    await deliver({ text, kind, display, image: img, pin: pinId });
    return { sent: true, pin: pinId };
  });
  ipcMain.handle('claude:queue', (_e, { action, id, text }) => {
    const q = queueOf();
    const i = q.findIndex((m) => m.id === id);
    if (i >= 0 && action === 'remove') {
      const [m] = q.splice(i, 1);
      if (m && m.pin && current) (current.pins = pinsList().filter((p) => p.id !== m.pin)), pinsSave();
    }
    if (i >= 0 && action === 'edit') q[i].text = q[i].display = String(text || '').slice(0, 20000);
    // «أرسلها هسه»: توصل Claude وهو شغال (ياخذها بنص الدور)
    if (i >= 0 && action === 'now') deliver(q.splice(i, 1)[0]);
    pushQueue();
    return queueOf().map(({ id: qid, display, kind }) => ({ id: qid, display, kind }));
  });
  ipcMain.handle('claude:retryCancel', () => cancelRetry());
  // سطر بسجل المحادثة من الواجهة (مثلاً «تغيّر بهذا الدور»): ينحفظ ويرجع يطلع لما تنفتح الحلقة
  ipcMain.handle('claude:log', (_e, entry) => {
    if (!current || !entry || entry.type !== 'changed' || !Array.isArray(entry.shots)) return false;
    appendLog({ type: 'changed', shots: entry.shots.slice(0, 40).map((x) => String(x).slice(0, 60)) });
    return true;
  });

  // ---------- 1.3: «شوف شاشتي»: صورة الفريم الي على الشاشة (ويه الرسم عليها) ----------
  ipcMain.handle('frame:capture', async (_e, rect) => {
    if (!current || !win || !current.session || !current.session.metaDir) return null;
    const r = { x: Math.max(0, Math.round(+rect.x || 0)), y: Math.max(0, Math.round(+rect.y || 0)), width: Math.max(16, Math.round(+rect.width || 0)), height: Math.max(16, Math.round(+rect.height || 0)) };
    let img = await win.webContents.capturePage(r);
    if (img.isEmpty()) return null;
    const sz = img.getSize();
    // 1280 بالعرض يكفي Claude يشوف التفاصيل، وكلفتها حوالي 1200 توكن
    if (sz.width > 1280) img = img.resize({ width: 1280, quality: 'best' });
    const dir = path.join(current.session.metaDir, 'frames');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `frame-${Date.now()}.jpg`);
    fs.writeFileSync(file, img.toJPEG(86));
    // نخلي آخر 60 صورة بس
    try {
      const old = fs.readdirSync(dir).filter((n) => /^frame-\d+\.jpg$/.test(n)).sort();
      for (const n of old.slice(0, Math.max(0, old.length - 60))) fs.rmSync(path.join(dir, n), { force: true });
    } catch {}
    const s2 = img.getSize();
    return { path: file, width: s2.width, height: s2.height };
  });
  ipcMain.handle('notes:pins', () => (current ? pinsList() : []));
  ipcMain.handle('notes:pin', (_e, { id, action } = {}) => {
    if (!current) return [];
    if (action === 'delete') current.pins = pinsList().filter((p) => p.id !== id);
    else if (action === 'done' || action === 'open') {
      const p = pinsList().find((x) => x.id === id);
      if (p) p.status = action === 'done' ? 'done' : 'failed';
    } else if (action === 'clearDone') current.pins = pinsList().filter((p) => p.status !== 'done');
    pinsSave();
    return pinsList();
  });
  ipcMain.handle('notes:frameUrl', (_e, name) => {
    if (!current || !current.session || !/^frame-\d+\.jpg$/.test(String(name))) return '';
    const f = path.join(current.session.metaDir, 'frames', name);
    return fs.existsSync(f) ? f : '';
  });

  // ---------- 1.3: نسخ بديلة للقطة ----------
  ipcMain.handle('variants:paths', () => (current && current.session ? { file: variantsFile(), roots: variantRoots() } : null));
  ipcMain.handle('variants:get', () => variantsCheck(true));
  ipcMain.handle('variants:show', (_e, i) => variantsShow(+i));
  ipcMain.handle('variants:apply', () => variantsFinish(true));
  ipcMain.handle('variants:cancel', () => variantsFinish(false));

  // ---------- 1.3: صور مصغّرة للّقطات بالتايملاين ----------
  ipcMain.handle('thumbs:request', (_e, req) => {
    if (!current || !req || !Array.isArray(req.items)) return false;
    thumbs.request({ ...req, epKey: current.mode === 'studio' ? `film-${current.id}` : `project-${current.id}` }, (r) => send('thumbs:ready', r));
    return true;
  });
  ipcMain.handle('thumbs:cancel', () => thumbs.cancel());

  ipcMain.handle('claude:permit', (_e, { id, decision }) => answerPermission(id, decision));
  ipcMain.handle('claude:askBefore', (_e, on) => {
    settings.askBefore = !!on;
    saveSettings();
    if (current && current.session && current.session.restart) current.session.restart();
    return settings.askBefore;
  });
  ipcMain.handle('claude:budget', (_e, { limit } = {}) => {
    if (!current) return null;
    if (limit !== undefined) {
      const f = path.join(current.session.metaDir, 'budget.json');
      const n = Math.max(0, Math.round(+limit || 0));
      try {
        fs.mkdirSync(current.session.metaDir, { recursive: true });
        fs.writeFileSync(f, JSON.stringify({ limit: n }));
      } catch {}
    }
    return budgetOf(current.session);
  });
  ipcMain.handle('claude:reset', () => {
    if (!current || !current.session.reset) return false;
    current.session.reset();
    const entry = { type: 'sys', text: 'بدت جلسة جديدة: Claude ما يتذكر المحادثة السابقة، بس الشغل نفسه محفوظ بالملفات.' };
    appendLog(entry);
    send('claude:event', entry);
    return true;
  });
  // البحث بكل سجل الحلقة (مو بس الي معروض)
  ipcMain.handle('claude:search', (_e, q) => {
    if (!current) return { total: 0, hits: [] };
    const needle = String(q || '').trim().toLowerCase();
    if (needle.length < 2) return { total: 0, hits: [] };
    const hits = [];
    let total = 0;
    for (const e of readLog(current.logFile, 100000)) {
      const txt = [e.display, e.text, e.label, e.detail].filter(Boolean).join(' ');
      const k = txt.toLowerCase().indexOf(needle);
      if (k < 0) continue;
      total++;
      if (hits.length < 80) hits.push({ t: e.t, type: e.type, text: txt.slice(Math.max(0, k - 50), k + 120) });
    }
    return { total, hits: hits.reverse() };
  });
  // الملفات واللقطات لـ @
  ipcMain.handle('episode:files', () => {
    if (!current) return { files: [], shots: [] };
    const root = current.mode === 'studio' ? path.join(profile.filmsDir, current.id) : current.dir;
    const files = [];
    const walk = (d, depth) => {
      if (depth > 4 || files.length >= 400) return;
      let list = [];
      try {
        list = fs.readdirSync(d, { withFileTypes: true });
      } catch {
        return;
      }
      for (const ent of list) {
        if (/^(node_modules|out|\.git|\.tinystudio|renders|cache)$/i.test(ent.name) || ent.name.startsWith('.')) continue;
        const p = path.join(d, ent.name);
        if (ent.isDirectory()) walk(p, depth + 1);
        else if (/\.(tsx?|jsx?|json|md|txt|py|css|srt|vtt)$/i.test(ent.name)) files.push(path.relative(root, p).split(path.sep).join('/'));
      }
    };
    walk(root, 0);
    const m = current.mode === 'standalone' ? projects.readManifest(current.dir) || {} : {};
    const shots = (m.shots || []).map((s) => ({ id: String(s.id || ''), title: String(s.title || s.label || s.description || '').slice(0, 80) })).filter((s) => s.id);
    return { files, shots };
  });
  // أول ما يبدي التسجيل: نحمّل الموديل بالخلفية
  ipcMain.handle('dictate:warm', () => dictate(null).then(() => true).catch(() => false));
  // ملاحظة بالصوت: faster-whisper على الجهاز
  ipcMain.handle('dictate:run', async (_e, data) => {
    const buf = Buffer.from(data || []);
    if (buf.length < 800) throw new Error('short');
    if (buf.length > 40e6) throw new Error('long');
    const f = path.join(os.tmpdir(), `ts-dictate-${process.pid}-${Date.now()}.webm`);
    fs.writeFileSync(f, buf);
    try {
      const r = await dictate(f);
      track('voice');
      return r;
    } finally {
      fs.rm(f, { force: true }, () => {});
    }
  });
  ipcMain.handle('claude:interrupt', () => current && current.session.interrupt());
  // الموديل والتفكير من شريط الكتابة: ينحفظ، والموديل يتبدل بالجلسة الشغالة فوراً
  ipcMain.handle('claude:model', async (_e, { model, effort }) => {
    if (model) settings.model = String(model);
    if (effort) settings.effort = String(effort);
    saveSettings();
    // مستوى التفكير ينطبق من الرسالة الجاية (بنفس المحادثة)
    if (effort && current && current.session && current.session.restart) current.session.restart();
    if (model && current && current.session && current.session.setModel) await current.session.setModel(settings.model);
    return { model: settings.model, effort: settings.effort };
  });

  // ---------- طبقة المونتاج ----------
  ipcMain.handle('edl:load', (_e, { base, fps, width, height }) => {
    if (!current || !current.edlFile) return { edl: null };
    let e = edl.load(current.edlFile);
    const sig = edl.signature(base);
    let baseChanged = false;
    if (!e) {
      e = edl.generate({ fps, width, height, base, audio: current.audio || [] });
      current.edlWritten = JSON.stringify(e, null, 1);
      edl.save(current.edlFile, e);
    } else if (!e.base || e.base.sig !== sig) {
      if (!e.edited) {
        e = edl.rebase(e, base);
        current.edlWritten = JSON.stringify(e, null, 1);
        edl.save(current.edlFile, e);
      } else baseChanged = true;
    }
    preview.allow(edl.mediaOf(e));
    return { edl: e, baseChanged, file: current.edlFile };
  });
  ipcMain.handle('edl:save', (_e, e) => {
    if (!current || !current.edlFile) return false;
    current.edlWritten = JSON.stringify(e, null, 1);
    edl.save(current.edlFile, e);
    preview.allow(edl.mediaOf(e));
    backupEdl(e);
    return true;
  });
  // نسخ احتياطية: كل دقيقتين أثناء الشغل، آخر 30 نسخة (بمجلد TinyStudio، مو داخل القناة)
  const backupDir = () => {
    const f = current && current.edlFile;
    if (!f) return null;
    const slug = path.basename(path.dirname(path.dirname(f))) || 'project';
    const h = require('crypto').createHash('sha1').update(path.resolve(f)).digest('hex').slice(0, 8);
    return path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'TinyStudio', 'backups', `${slug}-${h}`);
  };
  function backupEdl(e) {
    try {
      const now = Date.now();
      if (current.lastBackup && now - current.lastBackup < 120000) return;
      current.lastBackup = now;
      const dir = backupDir();
      fs.mkdirSync(dir, { recursive: true });
      const stamp = new Date(now).toISOString().replace(/[:.]/g, '-').slice(0, 19);
      fs.writeFileSync(path.join(dir, `edit-${stamp}.json`), JSON.stringify(e));
      const list = fs.readdirSync(dir).filter((x) => /^edit-.*\.json$/.test(x)).sort();
      for (const x of list.slice(0, Math.max(0, list.length - 30))) fs.rmSync(path.join(dir, x), { force: true });
    } catch {}
  }
  ipcMain.handle('edl:backups', () => {
    const dir = backupDir();
    if (!dir || !fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((x) => /^edit-.*\.json$/.test(x))
      .sort()
      .reverse()
      .map((x) => {
        const p = path.join(dir, x);
        const st = fs.statSync(p);
        let clips = 0;
        try {
          clips = (JSON.parse(fs.readFileSync(p, 'utf8')).clips || []).length;
        } catch {}
        return { file: x, t: st.mtimeMs, size: st.size, clips };
      });
  });
  ipcMain.handle('edl:backup:read', (_e, name) => {
    const dir = backupDir();
    if (!dir || !/^edit-[\w-]+\.json$/.test(String(name))) return null;
    try {
      return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    } catch {
      return null;
    }
  });
  // ترجمة تلقائية بـ faster-whisper (Python)
  let capProc = null;
  ipcMain.handle('captions:run', (_e, opts) =>
    new Promise(async (resolve) => {
      if (!license.has('captions')) return resolve({ ok: false, error: 'الترجمة التلقائية متوفرة بالباقة الاحترافية' });
      if (capProc) return resolve({ ok: false, error: 'ترجمة ثانية شغالة' });
      const script = extFile('captions.py');
      const env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' };
      const py = await envsetup.pythonCmd();
      if (!py) return resolve({ ok: false, error: 'ما لگيت Python. ثبّته من الإعدادات ← البيئة.' });
      capProc = require('child_process').spawn(py.cmd, [...py.pre, script, JSON.stringify(opts)], { env, windowsHide: true });
      let buf = '';
      let result = null;
      let err = '';
      capProc.stdout.on('data', (d) => {
        buf += d.toString('utf8');
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line) continue;
          try {
            const m = JSON.parse(line);
            if (m.done) result = m.segments;
            else if (m.error) err = m.error;
            else send('captions:progress', m);
          } catch {}
        }
      });
      capProc.stderr.on('data', (d) => (err += d.toString('utf8')).length > 4000 && (err = err.slice(-4000)));
      capProc.on('close', (code) => {
        capProc = null;
        if (result) resolve({ ok: true, segments: result });
        else resolve({ ok: false, error: (err || `python خرج بكود ${code}`).trim().split('\n').slice(-3).join(' ') });
      });
      capProc.on('error', (e) => {
        capProc = null;
        resolve({ ok: false, error: 'ما لگيت Python: ' + e.message });
      });
    }),
  );
  ipcMain.handle('edl:rebase', (_e, { base }) => {
    if (!current || !current.edlFile) return null;
    const e = edl.rebase(edl.load(current.edlFile), base);
    current.edlWritten = JSON.stringify(e, null, 1);
    edl.save(current.edlFile, e);
    return e;
  });
  ipcMain.handle('media:import', async (_e, { fps }) => {
    const r = await dialog.showOpenDialog(win, {
      title: 'استيراد وسائط',
      filters: [{ name: 'صور وفيديو وصوت', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'mp4', 'webm', 'mov', 'mkv', 'mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'] }],
      properties: ['openFile', 'multiSelections'],
    });
    if (r.canceled) return [];
    const out = [];
    for (const p of r.filePaths) {
      const ext = path.extname(p).toLowerCase();
      const kind = /\.(mp3|wav|m4a|aac|ogg|flac)$/.test(ext) ? 'audio' : /\.(mp4|webm|mov|mkv)$/.test(ext) ? 'video' : 'image';
      const dur = kind === 'image' ? 0 : Math.round((await media.duration(p)) * (fps || 30));
      out.push({ path: p, kind, dur, name: path.basename(p) });
    }
    preview.allow(out.map((o) => o.path));
    return out;
  });
  ipcMain.handle('media:peaks', async (_e, p) => {
    if (!preview.allowed.has(path.resolve(String(p)).toLowerCase())) return null;
    const b = await media.peaks(p);
    return b ? b.toString('base64') : null;
  });
  ipcMain.handle('fonts:list', () => [...(current && current.fonts ? current.fonts.map((f) => f.family) : []), ...SYSTEM_FONTS]);
  ipcMain.handle('export:caps', async () => {
    const gpu = await media.gpuEncoders();
    const dir = !current ? '' : current.mode === 'studio' ? path.join(profile.filmsDir, current.id, 'renders', 'tinystudio') : path.join(current.dir, 'out');
    const name = !current ? 'episode' : current.mode === 'studio' ? current.id : projects.safeName(current.title);
    return { gpu, cores: os.cpus().length, dir, name, ffmpeg: !!(gpu.h264 || gpu.h265) || true };
  });
  ipcMain.handle('export:edit', async (_e, { edl: e, options, dir, name }) => {
    if (!current || !current.target) return { ok: false, log: 'المعاينة لسه ما جاهزة' };
    if ((options.scale || 1) > 1 && !license.has('export4k')) return { ok: false, log: 'تصدير أكبر من 1080p متوفر بالباقة الاحترافية' };
    if (queue.busy()) return { ok: false, log: 'طابور التصدير شغال هسه. انتظره يخلص، أو وگّفه من نافذة الطابور.' };
    const ext = { h264: 'mp4', h265: 'mp4', prores: 'mov', vp9: 'webm', gif: 'gif', mp3: 'mp3', wav: 'wav', png: 'png', jpeg: 'jpg' }[options.format] || 'mp4';
    const out = path.join(dir, `${projects.safeName(name || 'episode')}.${ext}`);
    // ملفات هوية القناة (شعار، مقدمة) تنضاف للتصدير بس، فنسمح بيها هنا
    preview.allow(edl.mediaOf(e));
    const r = await queue.exportOne({ target: current.target, edl: e, fonts: current.fonts || [], mediaBase: preview.base, out, options }, (p) => send('export:progress', p));
    if (r.ok && !win.isFocused()) notify('خلص التصدير', path.basename(out), out);
    if (!r.ok && !r.cancelled) reportError('export', { message: `فشل التصدير (${options.format || 'h264'})`, stack: String(r.log || '').slice(-3000) }, JSON.stringify({ format: options.format, scale: options.scale, encoder: options.encoder, mode: current.target.kind }));
    return { ok: r.ok, file: out, seconds: r.seconds, cached: r.cached, chunks: r.chunks, log: r.ok ? '' : String(r.log || '').slice(-2000) };
  });
  ipcMain.handle('export:cancel', () => exporter.cancel());

  // ---------- حزمة النشر ----------
  // معلومات الحلقة الي يحتاجها Claude: النص، القناة، المدة (اللقطات تجي من الواجهة)
  function episodeScript() {
    try {
      if (current.mode === 'standalone') return fs.readFileSync(path.join(current.dir, 'script.md'), 'utf8');
      const d = path.join(profile.filmsDir, current.id, 'inputs');
      const f = fs.readdirSync(d).find((n) => /script/i.test(n) && /\.(md|txt)$/i.test(n));
      return f ? fs.readFileSync(path.join(d, f), 'utf8') : '';
    } catch {
      return '';
    }
  }
  ipcMain.handle('publish:generate', async (_e, { shots, duration, vertical }) => {
    requireFeature('publish');
    if (!current) throw new Error('افتح حلقة أول');
    const ch = profile ? { name: profile.title || '', description: (profile.config && profile.config.description) || '' } : {};
    const ctx = { channel: ch, title: current.title, durationSec: Math.round(duration || 0), vertical: !!vertical, script: episodeScript().slice(0, 7000), shots: (shots || []).slice(0, 80) };
    const system = 'You write YouTube publishing material in Arabic for a video creator. Output exactly one JSON object and nothing else.';
    const prompt = `Episode data (JSON):\n${JSON.stringify(ctx)}\n\nReturn JSON with these keys:\n- "titles": 3 Arabic titles, each at most 70 characters, curious and honest (no false clickbait), different angles.\n- "description": an Arabic description of 2 to 4 short paragraphs, then one line inviting to subscribe. Do not include chapters or hashtags.\n- "tags": 12 to 18 tags (Arabic and English keywords, no #).\n- "hashtags": 3 Arabic or English hashtags with #.\n- "chapters": [{"t": seconds, "title": Arabic, at most 40 characters}] that follow the episode's parts: the first t is 0, at least 3 chapters, each at least 12 seconds after the previous one, none after ${Math.max(0, Math.round((duration || 0) - 10))}.\n- "thumbs": 3 items [{"t": seconds of a strong visual moment, "text": 2 to 4 punchy Arabic words for a thumbnail, "accent": one word from text to highlight}], at different moments.`;
    const r = await aiquick.askJson({ system, prompt, settings: runtimeSettings(), effort: 'medium' });
    addUsage({ tin: r.usage.input, tout: r.usage.output });
    track('publish');
    return { ...r.data, usage: r.usage };
  });
  // صور لقطات الحلقة بدقة الصورة المصغّرة (تجهيز واحد للمشروع لكل الصور)
  ipcMain.handle('publish:frames', async (_e, { edl: e, frames, scale }) => {
    requireFeature('publish');
    if (!current || !current.target) throw new Error('المعاينة لسه ما جاهزة');
    if (queue.busy() || exporter.busy()) throw new Error('فيه تصدير شغال هسه. انتظره يخلص.');
    const dir = path.join(app.getPath('temp'), 'tinystudio-thumbs');
    fs.mkdirSync(dir, { recursive: true });
    const out = path.join(dir, `frame-${Date.now()}.jpg`);
    const r = await exporter.exportEdit({ target: current.target, edl: e, fonts: current.fonts || [], mediaBase: preview.base, out, options: { format: 'jpeg', frames, scale: scale || 1, audio: false } }, (p) => send('publish:progress', p));
    if (!r.ok) throw new Error('ما گدرت أطلّع صور اللقطات: ' + String(r.log || '').slice(-300));
    return frames.map((_, i) => out.replace(/(\.\w+)$/, `-${i + 1}$1`));
  });
  // خطوط القناة للصور المصغّرة (الواجهة ترسم النص بيها)
  ipcMain.handle('publish:fonts', () => {
    const list = current && current.mode === 'standalone' ? projectFonts(current.dir) : profile && profile.styleFonts ? profile.styleFonts : [];
    return (list || []).slice(0, 6).flatMap((f) => {
      try {
        const st = fs.statSync(f.path);
        if (st.size > 6e6) return [];
        return [{ family: f.family, data: fs.readFileSync(f.path).toString('base64') }];
      } catch {
        return [];
      }
    });
  });
  ipcMain.handle('publish:save', (_e, { dir, name, files }) => {
    const out = path.join(dir, `${projects.safeName(name || 'episode')}-نشر`);
    fs.mkdirSync(out, { recursive: true });
    for (const f of files || []) {
      const p = path.join(out, path.basename(String(f.name)));
      if (f.dataUrl) fs.writeFileSync(p, Buffer.from(String(f.dataUrl).split(',')[1] || '', 'base64'));
      else fs.writeFileSync(p, String(f.text || ''), 'utf8');
    }
    shell.openPath(out);
    return out;
  });

  // ---------- صانع الشورتس ----------
  ipcMain.handle('shorts:analyze', async (_e, { clips, shots, count, length, duration }) => {
    requireFeature('shorts');
    if (!current) throw new Error('افتح حلقة أول');
    const vo = (clips || []).filter((c) => c && c.src && fs.existsSync(c.src));
    let lines = [];
    let words = [];
    let note = '';
    if (vo.length) {
      try {
        ({ lines, words } = await shorts.transcribe(vo, (msg) => send('shorts:progress', { msg })));
      } catch (e) {
        note = String(e.message || e);
      }
    }
    // بدون كلام مكتوب: نختار من نصوص اللقطات بأوقاتها (أقل دقة)
    if (!lines.length) lines = (shots || []).filter((s) => s.text).map((s) => ({ start: s.t, end: s.t + s.dur, text: s.text }));
    if (!lines.length) throw new Error(note || 'ما لگيت كلام بالحلقة: ضيف صوت تعليق بالتايملاين أو نص للقطات');
    send('shorts:progress', { msg: 'Claude يختار أقوى المقاطع…' });
    track('shorts');
    const r = await shorts.pick({ lines, words, shots, title: current.title, count: Math.max(1, Math.min(5, +count || 3)), length: Math.max(15, Math.min(90, +length || 30)), duration: +duration || 0, settings: runtimeSettings() });
    if (r.usage) addUsage({ tin: r.usage.input, tout: r.usage.output });
    return { shorts: r.shorts, words, usage: r.usage, note, transcribed: !!words.length };
  });
  ipcMain.handle('shorts:create', async (_e, { segments, words, clips, captions, fps }) => {
    requireFeature('shorts');
    if (!current) throw new Error('افتح حلقة أول');
    const list = (segments || []).slice(0, 5);
    // وضع الاستوديو: خط إنتاج القناة يسوي الشورتس بنفسه، فنرسل المهمة لجلسة Claude
    if (current.mode === 'studio') {
      const t = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
      const note = `سوّي ${list.length} شورت عمودي (1080×1920) من هذا الفلم، بنفس ستايل القناة وخط إنتاجها، لهاي المقاطع من الصوت الرئيسي:\n${list.map((s, i) => `${i + 1}. ${t(s.start)} – ${t(s.end)}: «${s.title}» (الخطاف: ${s.hook})`).join('\n')}\nكل شورت فلم عمودي جديد مسجّل، بلقطات أسرع من الأصل، وأول ثانية ونص تشد الانتباه${captions ? '، ويه ترجمة كبيرة كلمة كلمة متزامنة ويه الصوت' : ''}.`;
      return { studio: true, note };
    }
    const tmp = path.join(app.getPath('temp'), 'tinystudio-shorts');
    fs.mkdirSync(tmp, { recursive: true });
    const srcFonts = styleMode() ? (profile.styleFonts || []).map((f) => f.path) : projectFonts(current.dir).map((f) => f.path);
    const made = [];
    for (let i = 0; i < list.length; i++) {
      const seg = list[i];
      send('shorts:progress', { msg: `نجهّز الشورت ${i + 1} من ${list.length}…` });
      const wav = path.join(tmp, `short-${Date.now()}-${i + 1}.wav`);
      const durationSec = await shorts.cutAudio(clips || [], seg.start, seg.end, wav);
      const segWords = (words || []).filter((w) => w.start >= seg.start - 0.05 && w.end <= seg.end + 0.3).map((w) => ({ start: +(w.start - seg.start).toFixed(3), end: +(w.end - seg.start).toFixed(3), text: w.text }));
      const script = segWords.length ? segWords.map((w) => w.text).join(' ') : seg.hook;
      const title = `${current.title} · شورت ${i + 1}: ${seg.title}`.slice(0, 120);
      const p = projects.create(episodesRoot(), { title, script, brief: shorts.shortBrief({ seg, i: i + 1, source: { title: current.title, dir: current.dir }, captions }), voFiles: [{ path: wav, durationSec }], format: 'vertical', fps: fps || 30, fonts: srcFonts });
      if (captions) fs.writeFileSync(path.join(p.dir, 'public', 'captions.json'), JSON.stringify({ words: segWords }, null, 1));
      const mf = path.join(p.dir, 'tinystudio.json');
      const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
      m.source = { dir: current.dir, title: current.title, from: seg.start, to: seg.end };
      fs.writeFileSync(mf, JSON.stringify(m, null, 2));
      try {
        fs.rmSync(wav, { force: true });
      } catch {}
      made.push({ id: p.id, title });
    }
    return { made };
  });

  // ---------- طابور التصدير ----------
  ipcMain.handle('queue:add', (_e, { edl: e, options, dir, name, title, label }) => {
    requireFeature('queue');
    if (!current || !current.target) throw new Error('المعاينة لسه ما جاهزة');
    if ((options.scale || 1) > 1) requireFeature('export4k');
    const ext = { h264: 'mp4', h265: 'mp4', prores: 'mov', vp9: 'webm', gif: 'gif', mp3: 'mp3', wav: 'wav' }[options.format] || 'mp4';
    let out = path.join(dir, `${projects.safeName(name || 'episode')}.${ext}`);
    // اسمين متشابهين بالطابور: نضيف رقم
    const taken = new Set(queue.state().jobs.map((j) => j.out.toLowerCase()));
    for (let i = 2; taken.has(out.toLowerCase()); i++) out = path.join(dir, `${projects.safeName(name || 'episode')}-${i}.${ext}`);
    preview.allow(edl.mediaOf(e));
    return queue.add({ target: current.target, edl: e, fonts: current.fonts || [], mediaBase: preview.base, out, options, title: String(title || current.title || '').slice(0, 120), label: String(label || '').slice(0, 60) });
  });
  ipcMain.handle('queue:state', () => queue.state());
  ipcMain.handle('queue:remove', (_e, id) => queue.remove(+id));
  ipcMain.handle('queue:clear', () => queue.clearDone());
  ipcMain.handle('queue:pause', (_e, v) => queue.setPaused(v));

  ipcMain.handle('render:start', async (_e, opts = {}) => {
    if (!current) return { ok: false };
    if (current.mode === 'studio') {
      if (!profile.renderTool || !current.slugBound) return { ok: false, log: 'أداة الرندر مالت القناة مو موجودة، أو الحلقة لسه ما انربطت بفيلم.' };
      const audio = channel.audioSources(profile, current.id);
      const r = await engine.renderChannel(profile, current.id, { draft: !!opts.draft, audio: audio.length === 1 ? audio[0] : null }, (l) => send('render:progress', { stage: 'channel', ...l }));
      const file = channel.latestRender(profile, current.id);
      if (r.ok && file) shell.showItemInFolder(file);
      return { ok: r.ok, file, log: r.ok ? '' : r.log.slice(-1500) };
    }
    const out = `out/${projects.safeName(current.title)}.mp4`;
    const r = await engine.render(settings.projectsRoot, current.dir, out, (p) => send('render:progress', p));
    const full = path.join(current.dir, out);
    if (r.ok) shell.showItemInFolder(full);
    return { ok: r.ok, file: full, log: r.ok ? '' : r.log.slice(-1500) };
  });
  ipcMain.handle('render:cancel', () => {
    engine.cancelRender();
    exporter.cancel();
  });
}

// ---------- استرجاع بعد الطفي، وتقارير الأخطاء ----------
// ملف «شغّال» ينحذف بالسدّة الطبيعية؛ إذا لگيناه بالتشغيل الجاي يعني البرنامج انطفى
const lockFile = () => path.join(app.getPath('userData'), 'running.lock');
let crashedLastRun = false;
let rendererCrashed = false;
let lastSession = null; // آخر حلقة ومكان المؤشر (من ملف «شغّال»)
let runInfo = {};
function markRunning(extra) {
  if (extra) runInfo = { ...runInfo, ...extra };
  try {
    fs.writeFileSync(lockFile(), JSON.stringify({ pid: process.pid, at: Date.now(), ...runInfo }));
  } catch {}
}
function readLock() {
  try {
    return JSON.parse(fs.readFileSync(lockFile(), 'utf8'));
  } catch {
    return null;
  }
}
// نشيل المسارات الشخصية (اسم المستخدم) من التقرير قبل الإرسال
function sanitize(s) {
  let t = String(s == null ? '' : s);
  const home = os.homedir();
  const user = os.userInfo().username;
  for (const v of [home, home.replace(/\\/g, '/'), app.getPath('userData')]) if (v) t = t.split(v).join('~');
  if (user && user.length > 2) t = t.replace(new RegExp(user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '<user>');
  return t.replace(/file:\/\/\/?/g, '');
}
const pendingReports = [];
const recentReports = new Map();
function reportError(kind, err, ctx) {
  const message = sanitize((err && (err.message || err.reason)) || String(err)).slice(0, 500);
  if (!message || /license_required|feature_locked|ResizeObserver loop/.test(message)) return;
  const key = kind + '|' + message;
  if (recentReports.get(key) > Date.now() - 10 * 60e3) return;
  recentReports.set(key, Date.now());
  const r = { kind, message, stack: sanitize((err && err.stack) || '').slice(0, 4000), ctx: sanitize(ctx || '').slice(0, 2000) };
  const pref = settings.reportErrors || 'ask';
  if (pref === 'never' || !license.enforced()) return;
  if (pref === 'always') return void license.report(r);
  pendingReports.push(r);
  if (pendingReports.length > 5) pendingReports.shift();
  send('report:ask', { count: pendingReports.length, message: r.message, kind });
}
process.on('uncaughtException', (e) => reportError('main', e));
process.on('unhandledRejection', (e) => reportError('main', e));

// ---------- إحصائيات الاستخدام ----------
// تتجمع هنا (توكنز Claude، رسائل، استعمال الميزات) وتنرسل ويه التحقق الدوري للاشتراك
const usageFile = () => path.join(app.getPath('userData'), 'usage-pending.json');
let usagePending = null;
function usageLoad() {
  if (usagePending) return usagePending;
  try {
    usagePending = JSON.parse(fs.readFileSync(usageFile(), 'utf8'));
  } catch {
    usagePending = { tin: 0, tout: 0, cr: 0, cw: 0, cost: 0, msgs: 0, features: {} };
  }
  return usagePending;
}
let usageTimer = null;
function usageSave() {
  clearTimeout(usageTimer);
  usageTimer = setTimeout(() => {
    try {
      writeJsonSafe(usageFile(), JSON.stringify(usagePending), { backup: false });
    } catch {}
  }, 1500);
}
function addUsage(u = {}) {
  const p = usageLoad();
  for (const k of ['tin', 'tout', 'cr', 'cw', 'cost', 'msgs']) p[k] = (p[k] || 0) + (+u[k] || 0);
  usageSave();
}
function track(name, n = 1) {
  if (!/^[a-z0-9_:-]{1,30}$/i.test(String(name))) return;
  const p = usageLoad();
  p.features[name] = (p.features[name] || 0) + n;
  usageSave();
}
license.setUsageHook(
  () => ({ share: settings.shareStats !== false, usage: JSON.parse(JSON.stringify(usageLoad())) }),
  (sent) => {
    // نطرح الي وصل بس (حتى الي تجمّع أثناء الإرسال يبقى)
    const p = usageLoad();
    for (const k of ['tin', 'tout', 'cr', 'cw', 'cost', 'msgs']) p[k] = Math.max(0, (p[k] || 0) - (sent[k] || 0));
    for (const [k, v] of Object.entries(sent.features || {})) p.features[k] = Math.max(0, (p.features[k] || 0) - v) || undefined;
    p.features = JSON.parse(JSON.stringify(p.features));
    usageSave();
  },
);

// ---------- حدود استخدام Claude (الجلسة 5 ساعات، والأسبوع) ----------
// أمر /usage مال Claude Code: يرجّع النسب بدون ما يستهلك توكنز
let limitsCache = null;
let limitsAt = 0;
let limitsBusy = null;
function parseLimits(text) {
  const t = String(text || '');
  const out = { api: /API/i.test(t.split('\n')[0] || '') && !/subscription/i.test(t), session: null, week: null, models: [], raw: t.slice(0, 600) };
  for (const line of t.split(/\r?\n/)) {
    const m = /^\s*Current (session|week(?: \(([^)]+)\))?):\s*(\d+)% used(?:\s*·\s*resets (.+?))?\s*$/i.exec(line);
    if (!m) continue;
    const item = { pct: +m[3], resets: (m[4] || '').replace(/\s*\([^)]*\)\s*$/, '').trim() };
    if (/^session/i.test(m[1])) out.session = item;
    else if (!m[2] || /all models/i.test(m[2])) out.week = item;
    else out.models.push({ name: m[2], ...item });
  }
  return out;
}
async function claudeLimits(force) {
  if (!force && limitsCache && Date.now() - limitsAt < 60e3) return limitsCache;
  if (limitsBusy) return limitsBusy;
  limitsBusy = (async () => {
    const { loadSdk, authEnv } = require('./lib/claude');
    const { query } = await loadSdk();
    let text = '';
    const q = query({ prompt: '/usage', options: { cwd: os.tmpdir(), tools: [], settingSources: [], maxTurns: 1, persistSession: false, env: authEnv(runtimeSettings()), pathToClaudeCodeExecutable: require('./lib/env').resolveClaudeExecutable(), stderr: () => {} } });
    for await (const m of q) {
      if (m.type === 'result' && typeof m.result === 'string') text = m.result;
      else if (m.type === 'assistant' && m.message && Array.isArray(m.message.content)) for (const b of m.message.content) if (b.type === 'text') text += b.text;
    }
    limitsCache = { ...parseLimits(text), at: Date.now() };
    limitsAt = Date.now();
    send('claude:limits', limitsCache);
    return limitsCache;
  })().finally(() => (limitsBusy = null));
  return limitsBusy;
}

// ---------- تنبيهات ويندوز (التصدير والطابور) ----------
function notify(title, body, file) {
  try {
    if (!Notification.isSupported()) return;
    const n = new Notification({ title, body, icon: path.join(__dirname, 'src', 'assets', 'icon.png') });
    if (file) n.on('click', () => shell.showItemInFolder(file));
    n.show();
  } catch {}
}

// ---------- شكل النافذة: لون أزرار النافذة حسب الثيم، والزجاج الحقيقي من ويندوز 11 ----------
const CHROME = { black: ['#0b0b0c', '#c9c9d1'], gray: ['#1c1c1c', '#d2d2d2'], white: ['#e6e6e9', '#3c3c44'] };
// الزجاج (Acrylic) يحتاج ويندوز 11 إصدار 22H2 أو أحدث
const glassNative = () => process.platform === 'win32' && (+String(os.release()).split('.')[2] || 0) >= 22621;
function chromeOf() {
  // 1.3: الثيم المخصص يرسل لونه (الخلفية ولون أزرار النافذة)
  const hex = (v) => /^#[0-9a-f]{6}$/i.test(String(v || ''));
  const custom = settings.theme === 'custom' && Array.isArray(settings.customChrome) && hex(settings.customChrome[0]) && hex(settings.customChrome[1]) ? settings.customChrome : null;
  const [bg, symbolColor] = custom || CHROME[settings.theme] || CHROME.gray;
  // «حديث مثل ماك»: Mica خفيفة من ويندوز 11 (الشريط العلوي والفراغات بس، اللوحات صلبة)
  const glass = (settings.ui === 'mac' || settings.ui === 'glass') && glassNative();
  return { bg: glass ? '#00000000' : bg, symbolColor, glass };
}
function applyChrome() {
  if (!win || win.isDestroyed()) return;
  const c = chromeOf();
  try {
    win.setBackgroundMaterial(c.glass ? 'mica' : 'none');
    win.setBackgroundColor(c.bg);
    win.setTitleBarOverlay({ color: c.bg, symbolColor: c.symbolColor, height: 40 });
  } catch {}
}

// ---------- الاشتراك ----------
// ميزة مقفولة بباقة هذا المشترك: نرفض الأمر من العملية الرئيسية (مو بس من الواجهة)
const FEATURE_NAMES = { advanced: 'التعديل المتقدم', captions: 'الترجمة التلقائية', effects: 'المؤثرات', keyframes: 'الكيفريمات', mixer: 'الخلاط', export4k: 'تصدير 4K', queue: 'طابور التصدير', publish: 'حزمة النشر', shorts: 'صانع الشورتس', channels: 'أكثر من قناة' };
function requireFeature(f) {
  if (!license.has(f)) throw new Error(`feature_locked:${f}:${FEATURE_NAMES[f] || f}`);
}
// بدون اشتراك فعّال: تنفتح صفحة التفعيل بس، وكل أوامر البرنامج (غير التفعيل والتحديث) ترجع خطأ
const GATE_OPEN = new Set(['app:legal', 'usage:track', 'app:mark', 'app:recovery', 'report:error', 'report:answer', 'win:chrome', 'license:status', 'license:activate', 'license:check', 'license:deactivate', 'license:info', 'license:continue', 'update:state', 'update:check', 'update:install', 'app:openExternal']);
function guardIpc() {
  const raw = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (ch, fn) =>
    raw(ch, (...args) => {
      if (!GATE_OPEN.has(ch) && !license.ok()) throw new Error('license_required');
      return fn(...args);
    });
}
let page = null;
function showPage() {
  if (!win || win.isDestroyed()) return;
  const want = license.ok() ? 'main' : 'gate';
  if (page === want) return;
  if (want === 'gate') closeEpisode();
  page = want;
  win.loadFile(path.join(__dirname, 'src', want === 'main' ? 'index.html' : 'activate.html'));
}
function registerLicenseIpc() {
  ipcMain.handle('app:recovery', () => {
    const r = { crashed: crashedLastRun, renderer: rendererCrashed, last: rendererCrashed ? runInfo.ep || null : lastSession };
    crashedLastRun = false;
    rendererCrashed = false;
    return r;
  });
  // الواجهة تحفظ آخر حلقة ومكان المؤشر هنا (ملف يتكتب فوراً، يبقى حتى لو البرنامج انطفى فجأة)
  ipcMain.handle('app:mark', (_e, ep) => {
    if (ep && typeof ep.id === 'string') markRunning({ ep: { id: ep.id.slice(0, 200), title: String(ep.title || '').slice(0, 200), frame: Math.max(0, Math.floor(+ep.frame || 0)) } });
    else if (ep === null) markRunning({ ep: null });
    return true;
  });
  ipcMain.handle('report:error', (_e, r = {}) => reportError(String(r.kind || 'ui').slice(0, 30), r, r.ctx));
  ipcMain.handle('report:answer', (_e, { yes, always, never } = {}) => {
    if (always) settings.reportErrors = 'always';
    if (never) settings.reportErrors = 'never';
    if (always || never) saveSettings();
    const list = pendingReports.splice(0);
    if (yes || always) for (const r of list) license.report(r);
    return true;
  });
  ipcMain.handle('win:chrome', (_e, { theme, ui, bg, fg } = {}) => {
    if (CHROME[theme]) settings.theme = theme;
    if (theme === 'custom' && /^#[0-9a-f]{6}$/i.test(String(bg || '')) && /^#[0-9a-f]{6}$/i.test(String(fg || ''))) (settings.theme = 'custom'), (settings.customChrome = [bg, fg]);
    if (ui === 'classic' || ui === 'mac') settings.ui = ui;
    if (ui === 'glass') settings.ui = 'mac';
    saveSettings();
    applyChrome();
    return { glassNative: glassNative() };
  });
  ipcMain.handle('license:status', () => license.status());
  ipcMain.handle('license:activate', (_e, code, ref) => license.activate(code, ref));
  ipcMain.handle('usage:track', (_e, name) => track(name));
  ipcMain.handle('claude:limits', (_e, force) => claudeLimits(force).catch((e) => ({ error: String(e.message || e).slice(0, 200) })));
  ipcMain.handle('license:check', () => license.check());
  ipcMain.handle('license:deactivate', () => license.deactivate());
  ipcMain.handle('license:info', () => license.info());
  // صفحة التفعيل تطلب تفتح البرنامج بعد ما تعرض «تم التفعيل»
  ipcMain.handle('license:continue', () => (showPage(), license.ok()));
}

function createWindow() {
  const look = chromeOf();
  win = new BrowserWindow({
    width: 1560,
    height: 940,
    minWidth: 1180,
    minHeight: 720,
    backgroundColor: look.bg,
    ...(look.glass ? { backgroundMaterial: 'mica' } : {}),
    title: 'TinyStudio',
    icon: path.join(__dirname, 'src', 'assets', 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: look.bg, symbolColor: look.symbolColor, height: 40 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, devTools: !app.isPackaged },
  });
  page = null;
  showPage();
  // الواجهة طفت (نادر): نسجّل، ونرجّعها لنفس الحلقة
  win.webContents.on('render-process-gone', (_e, d) => {
    if (!d || d.reason === 'clean-exit') return;
    reportError('renderer', { message: `الواجهة طفت: ${d.reason} (${d.exitCode})` });
    rendererCrashed = true;
    page = null;
    setTimeout(() => showPage(), 600);
  });
  // كلك يمين على خانة كتابة أو نص محدد (القوائم الخاصة بالتايملاين تمنع هذه بنفسها)
  win.webContents.on('context-menu', (_e, p) => {
    const sel = String(p.selectionText || '').trim();
    if (!p.isEditable && !sel) return;
    const f = p.editFlags || {};
    const items = p.isEditable
      ? [
          { label: 'قص', role: 'cut', enabled: !!f.canCut },
          { label: 'نسخ', role: 'copy', enabled: !!f.canCopy },
          { label: 'لصق', role: 'paste', enabled: !!f.canPaste },
          { type: 'separator' },
          { label: 'تحديد الكل', role: 'selectAll' },
        ]
      : [{ label: 'نسخ', role: 'copy' }, { label: 'تحديد الكل', role: 'selectAll' }];
    Menu.buildFromTemplate(items).popup({ window: win });
  });
  win.webContents.on('unresponsive', () => reportError('hang', { message: 'الواجهة علّقت (ما ترد)' }));
  // البرنامج مصغّر: نوگف التشغيل حتى ما يشتغل المعالج على شي محد يشوفه
  win.on('minimize', () => send('win:state', { minimized: true }));
  // 1.3: رجعت للبرنامج: فحص سريع لأقل نسخة مسموحة (بأقصى حد مرة بالدقيقة)
  win.on('focus', () => license.poke());
  // نافذة الصور المصغّرة المخفية لازم تتسكّر ويه النافذة الرئيسية، وإلا البرنامج يبقى شغال بالخلفية
  win.on('close', () => thumbs.close());
  win.on('closed', () => thumbs.close());
  win.on('restore', () => send('win:state', { minimized: false }));
  win.webContents.on('before-input-event', (_e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12' && !app.isPackaged) win.webContents.toggleDevTools();
    if (input.key === 'F5') win.webContents.reload();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url) && !/localhost|127\.0\.0\.1/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  app.setAppUserModelId('com.tinystudio.app');
  queue.init({
    change: (s) => {
      send('queue:status', s);
      const act = s.jobs.filter((j) => j.state === 'pending' || j.state === 'running');
      if (win && !win.isDestroyed()) win.setProgressBar(act.length ? Math.max(0.02, (s.jobs.find((j) => j.state === 'running') || { percent: 0 }).percent / 100) : -1);
    },
    done: (j, left) => {
      if (j.state === 'done') notify(left ? `خلص: ${j.title || j.name}` : 'خلص طابور التصدير', left ? `باقي ${left} بالطابور` : `${j.name}`, j.out);
      else if (j.state === 'failed') notify('ما اكتمل تصدير بالطابور', `${j.title || j.name}`);
    },
  });
  loadSettings();
  apLoad();
  // الي عنده قناة من قبل (نسخ قبل 0.6) ما يحتاج معالج البداية
  if (!settings.onboarded && settings.channelDir) (settings.onboarded = true), rememberChannel(settings.channelDir), saveSettings();
  scanChannel();
  track('open');
  const prevRun = readLock();
  crashedLastRun = !!prevRun;
  lastSession = prevRun && prevRun.ep ? prevRun.ep : null;
  markRunning();
  // الاشتراك: إذا انلغى أو انتهى وهو شغال، نسكّر الحلقة ونرجع لصفحة التفعيل
  license.init((st) => {
    send('license:status', st);
    if (!st.ok) {
      // 1.3: تحديث إجباري أثناء الشغل: الواجهة تحفظ المونتاج أول (ثانية)، وبعدين تنقفل الحلقة وتطلع شاشة التحديث
      if (st.updateRequired && AP.running) apStop();
      if (st.updateRequired && page === 'main') {
        send('app:flush', { reason: 'update', minVersion: st.minVersion });
        if (updater.getState().state === 'idle' || updater.getState().state === 'none') updater.check();
        setTimeout(showPage, 1200);
      } else showPage();
    }
  });
  guardIpc();
  registerLicenseIpc();
  registerIpc();
  createWindow();
  updater.init(send, () => settings);
});
app.on('before-quit', () => {
  if (dict) {
    try {
      dict.p.kill();
    } catch {}
  }
  if (AP.running) apStop();
  try {
    fs.rmSync(lockFile(), { force: true });
  } catch {}
  updater.stop();
  closeEpisode();
  engine.shutdown();
});
app.on('window-all-closed', () => app.quit());
// احتياط: إذا ما بقت غير نوافذ مخفية (الصور المصغّرة)، البرنامج يطفي
app.on('browser-window-created', (_e, w) => w.on('closed', () => {
  if (BrowserWindow.getAllWindows().every((x) => x.isDestroyed() || !x.isVisible())) setTimeout(() => (!win || win.isDestroyed()) && app.quit(), 200);
}));
