// نقل الحلقات: الحلقة كلها (اللقطات، المونتاج، الصوت، الصور، الخطوط، سجل Claude) بملف واحد .tinystudio
// الملف zip عادي ينسوى بأداة ويندوز نفسها (tar.exe)، والمسارات داخله نسبية حتى تشتغل بأي حاسبة
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const TAR = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
const MARK = '{{EP}}';
const INFO = 'tinystudio-episode.json';
const FORMAT = 1;
// ما ينحمل ويه الحلقة: المحرك (يرجع ينربط بالحاسبة الثانية)، والتصديرات، وجلسة Claude المحلية
const SKIP_TOP = new Set(['node_modules', 'out', '.git']);

// tar.exe ياخذ الأسماء بترميز ويندوز القديم (العربي يخرب)، فنشغّله داخل المجلد بأسماء إنكليزية نسبية بس،
// والأسماء داخل الملف تنحفظ UTF-8 حتى الملفات العربية ترجع بأسمائها
function tar(args, cwd) {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(TAR)) return reject(new Error('ما لگيت أداة الضغط مال ويندوز (tar.exe). يحتاج ويندوز 10 أو أحدث.'));
    const p = spawn(TAR, args, { cwd, windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (c) => (c === 0 ? resolve() : reject(new Error(err.trim().slice(0, 300) || `tar exit ${c}`))));
  });
}

const inside = (dir, p) => {
  const r = path.relative(dir, p);
  return !!r && !r.startsWith('..') && !path.isAbsolute(r);
};
const safe = (s) => String(s || 'file').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/\s+/g, '_').slice(0, 90) || 'file';

function copyTree(src, dest, skip) {
  fs.mkdirSync(dest, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (skip && skip.has(ent.name)) continue;
    if (ent.isSymbolicLink()) continue;
    const s = path.join(src, ent.name);
    const d = path.join(dest, ent.name);
    if (ent.isDirectory()) copyTree(s, d);
    else if (ent.isFile()) fs.copyFileSync(s, d);
  }
}
function treeSize(dir) {
  let n = 0;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) n += treeSize(p);
    else if (ent.isFile()) n += fs.statSync(p).size;
  }
  return n;
}
// نقل ملف بين الأقراص (rename ما يشتغل بين C: وD:)
function moveFile(a, b) {
  try {
    fs.renameSync(a, b);
  } catch {
    fs.copyFileSync(a, b);
    fs.rmSync(a, { force: true });
  }
}
const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
};

async function exportEpisode({ dir, out, version }) {
  const manifest = readJson(path.join(dir, 'tinystudio.json'));
  if (!manifest) throw new Error('ما لگيت ملف الحلقة (tinystudio.json)');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-export-'));
  try {
    const root = path.join(tmp, 'episode');
    copyTree(dir, root, SKIP_TOP);
    fs.rmSync(path.join(root, '.tinystudio', 'session.json'), { force: true });
    // المونتاج: مسارات الحلقة تصير نسبية، والملفات الخارجية تنضاف داخل الحزمة
    const ef = path.join(root, 'edit.json');
    let external = 0;
    const missing = [];
    const e = readJson(ef);
    if (e) {
      const map = new Map();
      const used = new Set();
      for (const c of e.clips || []) {
        if (!c.src) continue;
        if (inside(dir, c.src)) {
          c.src = `${MARK}/${path.relative(dir, c.src).split(path.sep).join('/')}`;
          continue;
        }
        if (!map.has(c.src)) {
          if (!fs.existsSync(c.src)) {
            missing.push(path.basename(c.src));
            map.set(c.src, null);
            continue;
          }
          let name = safe(path.basename(c.src));
          while (used.has(name.toLowerCase())) name = `${path.parse(name).name}_${used.size}${path.extname(name)}`;
          used.add(name.toLowerCase());
          fs.mkdirSync(path.join(root, 'public', 'imported'), { recursive: true });
          fs.copyFileSync(c.src, path.join(root, 'public', 'imported', name));
          map.set(c.src, `${MARK}/public/imported/${name}`);
          external++;
        }
        if (map.get(c.src)) c.src = map.get(c.src);
      }
      fs.writeFileSync(ef, JSON.stringify(e, null, 1));
    }
    // مجلد الحلقة الأصلية (للشورتس) ما موجود بالحاسبة الثانية
    if (manifest.source && manifest.source.dir) {
      const m = { ...manifest, source: { ...manifest.source } };
      delete m.source.dir;
      fs.writeFileSync(path.join(root, 'tinystudio.json'), JSON.stringify(m, null, 2));
    }
    const info = { app: 'tinystudio', kind: 'episode', format: FORMAT, version, title: manifest.title || '', fps: manifest.fps, width: manifest.width, height: manifest.height, shots: (manifest.shots || []).length, external, exportedAt: Date.now() };
    fs.writeFileSync(path.join(tmp, INFO), JSON.stringify(info, null, 2));
    await tar(['--format', 'zip', '--options', 'zip:hdrcharset=UTF-8', '-cf', 'pkg.zip', INFO, 'episode'], tmp);
    fs.rmSync(out, { force: true });
    moveFile(path.join(tmp, 'pkg.zip'), out);
    return { out, size: fs.statSync(out).size, external, missing, title: info.title };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// يقرا معلومات الملف قبل الاستيراد (بدون ما يفك كل شي)
async function peek(file) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-peek-'));
  try {
    await tar(['-xf', localCopy(file, tmp), INFO], tmp);
    const info = readJson(path.join(tmp, INFO));
    if (!info || info.app !== 'tinystudio' || info.kind !== 'episode') throw new Error('هذا مو ملف حلقة TinyStudio');
    return info;
  } catch (e) {
    if (/Not found in archive|Unrecognized archive|not.*recognized/i.test(String(e.message))) throw new Error('هذا مو ملف حلقة TinyStudio');
    throw e;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// اسم الملف بالعربي: ننسخه للمجلد المؤقت باسم إنكليزي حتى tar.exe يگدر يقراه
function localCopy(file, tmp) {
  if (/^[ -~]+$/.test(file)) return file;
  fs.copyFileSync(file, path.join(tmp, 'pkg.zip'));
  return 'pkg.zip';
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

async function importEpisode({ file, projectsDir }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ts-import-'));
  try {
    // tar.exe يرفض المسارات الي تطلع برّه المجلد (.. أو مسار كامل)
    fs.mkdirSync(path.join(tmp, 'x'));
    await tar(['-xf', localCopy(file, tmp), '-C', 'x'], tmp);
    fs.rmSync(path.join(tmp, 'pkg.zip'), { force: true });
    const info = readJson(path.join(tmp, 'x', INFO));
    if (!info || info.app !== 'tinystudio' || info.kind !== 'episode') throw new Error('هذا مو ملف حلقة TinyStudio');
    if (info.format > FORMAT) throw new Error('الملف من نسخة أحدث من TinyStudio. حدّث البرنامج أول.');
    const src = path.join(tmp, 'x', 'episode');
    const manifest = readJson(path.join(src, 'tinystudio.json'));
    if (!manifest) throw new Error('الملف ناقص: ما بيه ملف الحلقة');
    fs.mkdirSync(projectsDir, { recursive: true });
    let id = `ep-${stamp()}`;
    for (let i = 2; fs.existsSync(path.join(projectsDir, id)); i++) id = `ep-${stamp()}-${i}`;
    const dest = path.join(projectsDir, id);
    try {
      fs.renameSync(src, dest);
    } catch {
      copyTree(src, dest);
    }
    const ef = path.join(dest, 'edit.json');
    const e = readJson(ef);
    if (e) {
      for (const c of e.clips || []) {
        if (typeof c.src !== 'string' || !c.src.startsWith(MARK + '/')) continue;
        const rel = c.src.slice(MARK.length + 1);
        const abs = path.resolve(dest, ...rel.split('/'));
        c.src = inside(dest, abs) ? abs : '';
      }
      fs.writeFileSync(ef, JSON.stringify(e, null, 1));
    }
    manifest.importedAt = Date.now();
    fs.writeFileSync(path.join(dest, 'tinystudio.json'), JSON.stringify(manifest, null, 2));
    return { id, dir: dest, title: manifest.title || id, size: treeSize(dest), info };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

module.exports = { exportEpisode, importEpisode, peek };
