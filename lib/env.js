// أدوات مشتركة: بيئة تشغيل نظيفة، مسار Claude Code، تشغيل أوامر
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

// بيئة نظيفة لعمليات Claude: نشيل متغيرات أي جلسة Claude ثانية شغالة
// (مثلاً إذا التطبيق انفتح من داخل Claude Code) حتى يستخدم تسجيل دخولك أنت
function cleanEnv(extra = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/^(CLAUDE|ANTHROPIC|ELECTRON_RUN_AS_NODE)/i.test(k)) continue;
    env[k] = v;
  }
  return { ...env, ...extra };
}

// Claude Code يجي مع المكتبة كملف claude.exe. ويندوز ما يقبل يشغّل ملف مساره أطول من 260 حرف،
// فإذا المسار طويل ننسخه مرة وحدة لمسار قصير داخل LocalAppData
function resolveClaudeExecutable() {
  let bundled;
  try {
    const pkgJson = require.resolve('@anthropic-ai/claude-agent-sdk-win32-x64/package.json');
    bundled = path.join(path.dirname(pkgJson), 'claude.exe');
  } catch {
    return undefined; // نخلي المكتبة تختار
  }
  bundled = bundled.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
  if (!fs.existsSync(bundled)) return undefined;
  if (bundled.length < 230) return bundled;

  let version = 'x';
  try {
    version = require('@anthropic-ai/claude-agent-sdk-win32-x64/package.json').version;
  } catch {}
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const dir = path.join(base, 'TinyStudio', 'bin');
  const target = path.join(dir, `claude-${version}.exe`);
  try {
    const srcSize = fs.statSync(bundled).size;
    if (!fs.existsSync(target) || fs.statSync(target).size !== srcSize) {
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(bundled, target);
    }
    return target;
  } catch {
    return bundled;
  }
}

// تشغيل أمر وجمع المخرجات، مع تمرير كل سطر لدالة اختيارية
function run(cmd, args, opts = {}, onLine) {
  return new Promise((resolve) => {
    let out = '';
    let child;
    try {
      child = spawn(cmd, args, { windowsHide: true, ...opts });
    } catch (e) {
      resolve({ code: -1, out: String(e) });
      return;
    }
    const feed = (buf) => {
      const s = buf.toString();
      out += s;
      if (onLine) s.split(/\r?\n|\r/).forEach((l) => l.trim() && onLine(l));
    };
    child.stdout && child.stdout.on('data', feed);
    child.stderr && child.stderr.on('data', feed);
    child.on('error', (e) => resolve({ code: -1, out: out + String(e) }));
    child.on('close', (code) => resolve({ code, out }));
  });
}

// يشيل ألوان الطرفية من النص
function stripAnsi(s) {
  return String(s).replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
}

// ملف داخل app.asar ما يگدر يقراه برنامج ثاني (node أو python): نستخدم نسخته المفكوكة
const unpacked = (p) => String(p).replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');

// ملفات تشغّلها برامج ثانية (node وpython): بالنسخة المثبتة تنحط برّه app.asar بمجلد resources/ext
// (نسخة منفصلة، حتى ملفات البرنامج نفسه تبقى كلها داخل app.asar)
const extFile = (name) => (__dirname.includes('app.asar') ? path.join(process.resourcesPath, 'ext', name) : path.join(__dirname, name));

module.exports = { cleanEnv, resolveClaudeExecutable, run, stripAnsi, unpacked, extFile };
