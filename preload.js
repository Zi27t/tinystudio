// جسر آمن بين الواجهة والعملية الرئيسية
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const invoke = (ch, ...args) => ipcRenderer.invoke(ch, ...args);
const on = (ch, fn) => {
  const h = (_e, p) => fn(p);
  ipcRenderer.on(ch, h);
  return () => ipcRenderer.removeListener(ch, h);
};

contextBridge.exposeInMainWorld('ts', {
  appState: () => invoke('app:state'),
  scanChannel: () => invoke('channel:scan'),
  createChannel: (parent, info) => invoke('channel:create', { parent, info }),
  setChannelConfig: (cfg) => invoke('channel:config', cfg),
  openChannelGuide: () => invoke('channel:openGuide'),
  envCheck: () => invoke('env:check'),
  envInstall: (id) => invoke('env:install', id),
  updateState: () => invoke('update:state'),
  checkUpdate: () => invoke('update:check'),
  installUpdate: () => invoke('update:install'),
  openExternal: (url) => invoke('app:openExternal', url),
  setChrome: (look) => invoke('win:chrome', look),
  appRecovery: () => invoke('app:recovery'),
  markSession: (ep) => invoke('app:mark', ep),
  reportError: (r) => invoke('report:error', r),
  answerReport: (a) => invoke('report:answer', a),
  licenseStatus: () => invoke('license:status'),
  licenseActivate: (code, ref) => invoke('license:activate', code, ref),
  track: (name) => invoke('usage:track', name),
  claudeLimits: (force) => invoke('claude:limits', force),
  licenseCheck: () => invoke('license:check'),
  licenseDeactivate: () => invoke('license:deactivate'),
  licenseInfo: () => invoke('license:info'),
  licenseContinue: () => invoke('license:continue'),
  getSettings: () => invoke('settings:get'),
  setSettings: (patch) => invoke('settings:set', patch),

  pickFolder: (title) => invoke('dialog:folder', title),
  pickFiles: (title, kind) => invoke('dialog:files', { title, kind }),
  readText: (p) => invoke('file:readText', p),
  openFile: (p) => invoke('file:open', p),
  revealFile: (p) => invoke('file:reveal', p),
  duration: (p) => invoke('media:duration', p),
  filePath: (file) => webUtils.getPathForFile(file),

  engineStatus: () => invoke('engine:status'),
  installEngine: () => invoke('engine:install'),

  authStatus: () => invoke('auth:status'),
  login: () => invoke('auth:login'),
  listSkills: () => invoke('skills:list'),

  listEpisodes: () => invoke('episodes:list'),
  createEpisode: (input) => invoke('episode:create', input),
  openEpisode: (id) => invoke('episode:open', id),
  closeEpisode: () => invoke('episode:close'),
  revealEpisode: () => invoke('episode:reveal'),
  startStudio: (input) => invoke('episode:startStudio', input),
  writeManifest: (m) => invoke('manifest:write', m),

  sendToClaude: (msg) => invoke('claude:send', msg),
  interrupt: () => invoke('claude:interrupt'),

  loadEdl: (info) => invoke('edl:load', info),
  saveEdl: (e) => invoke('edl:save', e),
  rebaseEdl: (info) => invoke('edl:rebase', info),
  listBackups: () => invoke('edl:backups'),
  readBackup: (name) => invoke('edl:backup:read', name),
  captions: (opts) => invoke('captions:run', opts),
  importMedia: (fps) => invoke('media:import', { fps }),
  peaks: (p) => invoke('media:peaks', p),
  fonts: () => invoke('fonts:list'),
  exportEdit: (opts) => invoke('export:edit', opts),
  exportCaps: () => invoke('export:caps'),
  cancelExport: () => invoke('export:cancel'),
  queueAdd: (job) => invoke('queue:add', job),
  publishGenerate: (ctx) => invoke('publish:generate', ctx),
  publishFrames: (job) => invoke('publish:frames', job),
  publishFonts: () => invoke('publish:fonts'),
  publishSave: (job) => invoke('publish:save', job),
  shortsAnalyze: (job) => invoke('shorts:analyze', job),
  shortsCreate: (job) => invoke('shorts:create', job),
  queueState: () => invoke('queue:state'),
  queueRemove: (id) => invoke('queue:remove', id),
  queueClear: () => invoke('queue:clear'),
  queuePause: (v) => invoke('queue:pause', v),

  render: (opts) => invoke('render:start', opts),
  cancelRender: () => invoke('render:cancel'),

  on,
});
