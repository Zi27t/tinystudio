// التحديث التلقائي: النسخة المثبتة تفحص GitHub Releases، تنزّل الإصدار الجديد بالخلفية، وتثبّته بإعادة التشغيل
// مكان الإصدارات ينكتب وقت البناء (release-config.json ← app-update.yml داخل البرنامج)
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

let au = null;
let state = { state: 'idle' };
let send = () => {};
let timer = null;

function configured() {
  if (process.env.TS_UPDATE_URL) return true;
  if (!app.isPackaged) return false;
  return fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'));
}
function set(s) {
  state = { ...s, version: app.getVersion() };
  send('update:status', state);
}

function init(sendFn, getSettings) {
  send = sendFn;
  if (!configured()) return set({ state: app.isPackaged ? 'unconfigured' : 'dev' });
  ({ autoUpdater: au } = require('electron-updater'));
  au.autoDownload = true;
  au.autoInstallOnAppQuit = true;
  au.allowDowngrade = false;
  // للتجربة: سيرفر محلي بدل GitHub
  if (process.env.TS_UPDATE_URL) {
    au.forceDevUpdateConfig = true;
    au.setFeedURL({ provider: 'generic', url: process.env.TS_UPDATE_URL });
  }
  au.on('checking-for-update', () => set({ state: 'checking' }));
  au.on('update-not-available', () => set({ state: 'none', checkedAt: Date.now() }));
  au.on('update-available', (i) => set({ state: 'available', next: i.version, notes: notesOf(i) }));
  au.on('download-progress', (p) => set({ state: 'downloading', next: state.next, notes: state.notes, percent: Math.round(p.percent || 0), speed: p.bytesPerSecond }));
  au.on('update-downloaded', (i) => set({ state: 'ready', next: i.version, notes: notesOf(i) }));
  au.on('error', (e) => {
    const msg = String((e && e.message) || e);
    // لسه ما في إصدارات منشورة (أو المستودع لسه ما انسوى): هذا مو خطأ للمستخدم
    if (/404|Unable to find latest version|No published versions|HttpError: 4\d\d/i.test(msg)) return set({ state: 'none', checkedAt: Date.now() });
    if (/ENOTFOUND|ETIMEDOUT|ECONNRESET|net::ERR/i.test(msg)) return set({ state: 'error', message: 'ما في إنترنت، أحاول بعدين' });
    set({ state: 'error', message: msg.split('\n')[0].slice(0, 300) });
  });
  set({ state: 'idle' });
  const auto = () => getSettings().autoUpdate !== false;
  setTimeout(() => auto() && check(), 6000);
  timer = setInterval(() => auto() && check(), 3 * 3600 * 1000);
}
function notesOf(i) {
  const n = i && i.releaseNotes;
  if (!n) return '';
  if (Array.isArray(n)) return n.map((x) => x.note || '').join('\n');
  return String(n).replace(/<[^>]+>/g, '').trim().slice(0, 2000);
}
async function check() {
  if (!au) return state;
  if (['checking', 'downloading', 'ready'].includes(state.state)) return state;
  try {
    await au.checkForUpdates();
  } catch (e) {
    set({ state: 'error', message: String((e && e.message) || e).split('\n')[0].slice(0, 300) });
  }
  return state;
}
function install() {
  if (au && state.state === 'ready') {
    setImmediate(() => au.quitAndInstall(false, true));
    return true;
  }
  return false;
}
const getState = () => ({ ...state, version: app.getVersion(), configured: configured(), packaged: app.isPackaged });
function stop() {
  clearInterval(timer);
}

module.exports = { init, check, install, getState, stop };
