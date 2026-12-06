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
  files: ['main.js', 'preload.js', 'package.json', 'lib/**/*', 'src/**/*', 'template/**/*', '!template/out/**/*'],
  asar: true,
  // ملفات تشتغل ببرامج ثانية (node وpython وClaude Code) لازم تبقى مفكوكة
  asarUnpack: ['lib/**', 'template/**', 'node_modules/@anthropic-ai/**'],
  electronLanguages: ['ar', 'en-US'],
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
