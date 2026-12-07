// TinyStudio 0.2: العملية الرئيسية
// وضعين: «استوديو القناة» (القناة بيها محرك وأفلام وخط إنتاج: نشتغل داخلها) و«مستقل» (مشاريع TinyStudio)
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, safeStorage, Notification } = require('electron');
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

let win = null;
// للتجربة: مجلد إعدادات منفصل (يشتغل مثل جهاز صديق جديد بدون ما يلمس إعداداتك)
if (process.env.TS_USER_DATA) app.setPath('userData', process.env.TS_USER_DATA);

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
    // تقارير الأخطاء لصاحب البرنامج: ask (اسألني) | always | never
    reportErrors: 'ask',
    // إحصائيات الاستخدام (التوكنز والميزات) لصاحب البرنامج، ويه التحقق الدوري
    shareStats: true,
  };
}

let settings = null;
function loadSettings() {
  try {
    settings = { ...defaultSettings(), ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) };
  } catch {
    settings = defaultSettings();
  }
  return settings;
}
function saveSettings() {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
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
function readLog(file, max = 400) {
  try {
    return fs
      .readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .slice(-max)
      .map((l) => JSON.parse(l));
  } catch {
    return [];
  }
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
  (current.watchers || []).forEach((w) => {
    try {
      w && w.close();
    } catch {}
  });
  current.session && current.session.close();
  preview.close();
  engine.cancelRender();
  exporter.cancel();
  current = null;
}

function makeSession(opts) {
  return new ClaudeSession({
    getSettings: runtimeSettings,
    engineRoot: settings.projectsRoot,
    channel: profile,
    onEvent: (e) => {
      if (e.type === 'slug') return bindSlug(e.slug);
      if (e.type === 'result' && e.turnUsage) {
        addUsage({ ...e.turnUsage, msgs: 1 });
        setTimeout(() => claudeLimits(true).catch(() => {}), 1500);
      }
      appendLog(e);
      send('claude:event', e);
    },
    onState: (s) => send('claude:state', s),
    ...opts,
  });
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
  current.session = makeSession({ mode: 'standalone', projectDir: dir, metaDir: path.join(dir, '.tinystudio'), title: manifest.title, channelSkills: syncChannelSkills(dir), fonts: pfonts.map((f) => f.family) });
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

  ipcMain.handle('claude:send', async (_e, { text, kind, display }) => {
    if (!current) return false;
    const entry = { type: 'user', kind: kind || '', display: display || text };
    appendLog(entry);
    send('claude:event', entry);
    await current.session.send(text);
    return true;
  });
  ipcMain.handle('claude:interrupt', () => current && current.session.interrupt());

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
      fs.writeFileSync(usageFile(), JSON.stringify(usagePending));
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
  const [bg, symbolColor] = CHROME[settings.theme] || CHROME.gray;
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
const GATE_OPEN = new Set(['usage:track', 'app:mark', 'app:recovery', 'report:error', 'report:answer', 'win:chrome', 'license:status', 'license:activate', 'license:check', 'license:deactivate', 'license:info', 'license:continue', 'update:state', 'update:check', 'update:install', 'app:openExternal']);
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
  ipcMain.handle('win:chrome', (_e, { theme, ui } = {}) => {
    if (CHROME[theme]) settings.theme = theme;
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
  win.webContents.on('unresponsive', () => reportError('hang', { message: 'الواجهة علّقت (ما ترد)' }));
  // البرنامج مصغّر: نوگف التشغيل حتى ما يشتغل المعالج على شي محد يشوفه
  win.on('minimize', () => send('win:state', { minimized: true }));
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
    if (!st.ok) showPage();
  });
  guardIpc();
  registerLicenseIpc();
  registerIpc();
  createWindow();
  updater.init(send, () => settings);
});
app.on('before-quit', () => {
  try {
    fs.rmSync(lockFile(), { force: true });
  } catch {}
  updater.stop();
  closeEpisode();
  engine.shutdown();
});
app.on('window-all-closed', () => app.quit());
