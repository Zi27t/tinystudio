// بناء ملف التثبيت (exe) بـ electron-builder
// مكان التحديثات من release-config.json: النسخ المثبتة تفحص GitHub Releases لهذا الحساب
const fs = require('fs');
const path = require('path');

let rel = null;
try {
  rel = JSON.parse(fs.readFileSync(path.join(__dirname, 'release-config.json'), 'utf8'));
} catch {}
let releaseNotes;
try {
  releaseNotes = fs.readFileSync(path.join(__dirname, 'RELEASE_NOTES.md'), 'utf8').trim() || undefined;
} catch {}

module.exports = {
  appId: 'com.tinystudio.app',
  productName: 'TinyStudio',
  copyright: 'TinyStudio',
  directories: { output: 'dist', buildResources: 'build' },
  files: ['main.js', 'preload.js', 'license.js', 'license-config.json', 'package.json', 'lib/**/*', 'src/**/*', 'template/**/*', '!template/out/**/*'],
  asar: true,
  // كود البرنامج كله يبقى داخل app.asar (محمي بفحص السلامة تحت). المفكوك بس: قالب Remotion الي ينسخ، وملف claude.exe
  asarUnpack: ['template/**', 'node_modules/@anthropic-ai/claude-agent-sdk-win32-x64/**'],
  // نسخة من الملفات الي تشغّلها برامج ثانية (node للتصدير وpython للترجمة) برّه app.asar
  extraResources: [{ from: 'lib', to: 'ext', filter: ['render-edit.mjs', 'tag-loader.cjs', 'tagger.js', 'tsjsx-body.js', 'captions.py', 'dictate.py'] }],
  // حماية من التعديل: يرفض يشتغل إذا app.asar تغيّر، ويمنع حقن كود بـ NODE_OPTIONS أو --inspect
  electronFuses: {
    runAsNode: true, // يحتاجه التصدير إذا ماكو node بالجهاز
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
  },
  electronLanguages: ['ar', 'en-US'],
  // ملفات الحلقات المنقولة: دبل كلك يفتحها بـ TinyStudio
  fileAssociations: [{ ext: 'tinystudio', name: 'TinyStudio.Episode', description: 'حلقة TinyStudio', icon: 'build/icon.ico', role: 'Editor' }],
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: 'build/icon.ico',
    artifactName: 'TinyStudio-Setup-${version}.${ext}',
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: 'always',
    createStartMenuShortcut: true,
    shortcutName: 'TinyStudio',
    uninstallDisplayName: 'TinyStudio',
    installerIcon: 'build/icon.ico',
    uninstallerIcon: 'build/icon.ico',
    installerHeaderIcon: 'build/icon.ico',
    installerLanguages: ['ar_SA'],
    language: '1025',
    runAfterFinish: true,
    deleteAppDataOnUninstall: false,
  },
  publish: rel && rel.owner ? [{ provider: 'github', owner: rel.owner, repo: rel.repo || 'tinystudio-releases', releaseType: 'release' }] : null,
  releaseInfo: releaseNotes ? { releaseNotes } : undefined,
};
