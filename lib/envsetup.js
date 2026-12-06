// بيئة TinyStudio على أي جهاز: فحص وتثبيت Node.js وPython وffmpeg وfaster-whisper ومحرك Remotion
// التثبيت بـ winget (موجود بويندوز 10 و11)، وبعده نقرا الـ PATH الجديد بدون إعادة تشغيل
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run, stripAnsi } = require('./env');
const engine = require('./engine');

// بعد التثبيت، المسارات الجديدة ما توصل للتطبيق المفتوح: نقراها من الريجستري ونضيفها
async function refreshPath() {
  const r = await run('powershell', ['-NoProfile', '-NonInteractive', '-Command', "[Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')"]);
  if (r.code !== 0 || !r.out.trim()) return;
  const extra = [path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links')];
  const parts = [...r.out.trim().split(';'), ...extra, ...(process.env.PATH || '').split(';')].map((p) => p.trim()).filter(Boolean);
  process.env.PATH = [...new Set(parts)].join(';');
}

async function version(cmd, args, re, opts = {}) {
  const r = await run(cmd, args, opts);
  if (r.code !== 0) return null;
  const m = stripAnsi(r.out).match(re);
  return m ? m[1] : null;
}

// Python: python أو py -3 (ونتجنب اختصار متجر مايكروسوفت الي ما يشتغل)
let pyCache = null;
async function pythonCmd(force) {
  if (pyCache && !force) return pyCache;
  pyCache = null;
  const cands = [['python', []], ['py', ['-3']]];
  const local = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python');
  try {
    for (const d of fs.readdirSync(local).filter((n) => /^Python3\d+$/i.test(n)).sort().reverse()) cands.push([path.join(local, d, 'python.exe'), []]);
  } catch {}
  for (const [cmd, pre] of cands) {
    const v = await version(cmd, [...pre, '--version'], /Python (3\.\d+(?:\.\d+)?)/);
    if (v && +v.split('.')[1] >= 9) return (pyCache = { cmd, pre, version: v });
  }
  return null;
}

async function check(engineRoot) {
  await refreshPath();
  const [node, npm, ff, winget, py] = await Promise.all([
    version('node', ['--version'], /v(\d+\.\d+\.\d+)/),
    version('npm --version', [], /(\d+\.\d+\.\d+)/, { shell: true }),
    version('ffmpeg', ['-version'], /ffmpeg version (\S+)/),
    version('winget', ['--version'], /v?(\d+\.\d+[.\d]*)/),
    pythonCmd(true),
  ]);
  const fw = py ? await version(py.cmd, [...py.pre, '-c', 'import faster_whisper, numpy; print("fw", faster_whisper.__version__)'], /fw (\S+)/) : null;
  const eng = engine.isInstalled(engineRoot);
  const major = node ? +node.split('.')[0] : 0;
  return {
    winget: !!winget,
    items: [
      { id: 'node', name: 'Node.js', need: 'ضروري: Claude يشغّل بيه Remotion وأدوات القنوات', ok: major >= 18 && !!npm, version: node, required: true },
      { id: 'ffmpeg', name: 'ffmpeg', need: 'ضروري: التصدير والصوت والموجات', ok: !!ff, version: ff, required: true },
      { id: 'python', name: 'Python', need: 'لأدوات القنوات الي تستخدمه، وللترجمة التلقائية', ok: !!py, version: py && py.version, required: false },
      { id: 'whisper', name: 'faster-whisper', need: 'اختياري: الترجمة التلقائية من الصوت', ok: !!fw, version: fw, required: false, needs: 'python' },
      { id: 'engine', name: `محرك Remotion ${engine.REMOTION_VERSION}`, need: 'لحلقات قنوات الستايل والحلقات بدون قناة (مع متصفح الرندر)', ok: eng, version: eng ? engine.REMOTION_VERSION : null, required: false, needs: 'node' },
    ],
  };
}

const WINGET = {
  node: ['OpenJS.NodeJS.LTS'],
  python: ['Python.Python.3.12', '--scope', 'user'],
  ffmpeg: ['Gyan.FFmpeg'],
};

async function winget(id, log) {
  const [pkg, ...extra] = WINGET[id];
  log(`تثبيت ${pkg} بـ winget… (إذا طلع طلب صلاحيات من ويندوز، وافق عليه)`);
  const r = await run('winget', ['install', '--id', pkg, '-e', '--silent', '--accept-source-agreements', '--accept-package-agreements', '--disable-interactivity', ...extra], {}, (l) => {
    const s = stripAnsi(l).trim();
    if (s && !/^[-\\|/█▒\s]+$/.test(s) && !/^\d+(\.\d+)?\s*[KMG]B\s*\/\s*\d/.test(s)) log(s);
  });
  await refreshPath();
  // 0 = تم، 0x8A15002B = مثبت أصلاً وما في تحديث
  const ok = r.code === 0 || r.code === -1978335189 || /already installed|مثبت/i.test(r.out);
  log(ok ? `خلص ${pkg}.` : `ما اكتمل تثبيت ${pkg} (الكود ${r.code}).`);
  return ok;
}

async function install(id, engineRoot, log) {
  try {
    if (WINGET[id]) {
      const w = await version('winget', ['--version'], /v?(\d+\.\d+[.\d]*)/);
      if (!w) {
        log('ما لگيت winget (مثبّت التطبيقات بويندوز). نزّل «App Installer» من متجر مايكروسوفت، أو ثبّت البرنامج يدوياً من موقعه.');
        return false;
      }
      const ok = await winget(id, log);
      if (id === 'python') pyCache = null;
      return ok;
    }
    if (id === 'whisper') {
      const py = await pythonCmd(true);
      if (!py) {
        log('ثبّت Python أول.');
        return false;
      }
      log('تثبيت faster-whisper بـ pip… (ينزّل مكتبات حجمها تقريباً 200MB)');
      const r = await run(py.cmd, [...py.pre, '-m', 'pip', 'install', '--user', '--upgrade', '--disable-pip-version-check', 'faster-whisper', 'numpy'], {}, (l) => {
        const s = stripAnsi(l).trim();
        if (/^(Collecting|Installing|Successfully|ERROR|error)/.test(s)) log(s);
      });
      log(r.code === 0 ? 'faster-whisper جاهز. الموديل ينزل أول مرة تستخدم الترجمة.' : 'ما اكتمل تثبيت faster-whisper.');
      return r.code === 0;
    }
    if (id === 'engine') {
      await refreshPath();
      return await engine.install(engineRoot, log);
    }
  } catch (e) {
    log(String(e.message || e));
  }
  return false;
}

module.exports = { check, install, refreshPath, pythonCmd };
