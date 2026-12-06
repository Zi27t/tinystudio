// المشاريع: كل حلقة مجلد داخل <مجلد المشاريع>/projects، فيه مشروع Remotion كامل
const fs = require('fs');
const path = require('path');
const os = require('os');

const TEMPLATE_DIR = path.join(__dirname, '..', 'template');

// نسخ يدوي (يشتغل حتى من داخل ملف asar بعد التغليف)
function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    const s = path.join(src, name);
    const d = path.join(dest, name);
    if (fs.statSync(s).isDirectory()) copyDir(s, d);
    else fs.writeFileSync(d, fs.readFileSync(s));
  }
}

function safeName(s) {
  return String(s || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'episode';
}

function readManifest(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'tinystudio.json'), 'utf8'));
  } catch {
    return null;
  }
}

function list(root) {
  const base = path.join(root, 'projects');
  if (!fs.existsSync(base)) return [];
  const out = [];
  for (const id of fs.readdirSync(base)) {
    const dir = path.join(base, id);
    const m = readManifest(dir);
    if (!m) continue;
    const shots = Array.isArray(m.shots) ? m.shots : [];
    let mtime = 0;
    try {
      mtime = fs.statSync(path.join(dir, 'tinystudio.json')).mtimeMs;
    } catch {}
    out.push({
      id,
      dir,
      title: m.title || id,
      shotsTotal: shots.length,
      shotsDone: shots.filter((s) => s.status === 'done').length,
      durationSec: m.voiceoverTotalSec || 0,
      updatedAt: mtime,
    });
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function create(root, input) {
  const id = `ep-${stamp()}`;
  const dir = path.join(root, 'projects', id);
  copyDir(TEMPLATE_DIR, dir);

  const voiceover = [];
  (input.voFiles || []).forEach((f, i) => {
    const ext = path.extname(f.path) || '.mp3';
    const name = `vo/${String(i + 1).padStart(2, '0')}${ext.toLowerCase()}`;
    fs.copyFileSync(f.path, path.join(dir, 'public', name));
    voiceover.push({ file: name, durationSec: Math.round((f.durationSec || 0) * 1000) / 1000 });
  });

  const used = new Set();
  (input.assetFiles || []).forEach((p) => {
    let name = safeName(path.basename(p)).replace(/\s/g, '_');
    while (used.has(name)) name = `${path.parse(name).name}_x${path.extname(name)}`;
    used.add(name);
    fs.copyFileSync(p, path.join(dir, 'public', 'assets', name));
  });

  fs.writeFileSync(path.join(dir, 'script.md'), `# ${input.title}\n\n${input.script || ''}\n`);
  if (input.brief && input.brief.trim()) fs.writeFileSync(path.join(dir, 'brief.md'), input.brief.trim() + '\n');

  // خطوط القناة (قناة ستايل) تنسخ للمشروع حتى المعاينة والتصدير يحملوها
  if (input.fonts && input.fonts.length) {
    fs.mkdirSync(path.join(dir, 'public', 'fonts'), { recursive: true });
    for (const f of input.fonts) {
      try {
        fs.copyFileSync(f, path.join(dir, 'public', 'fonts', path.basename(f)));
      } catch {}
    }
  }
  const [w, h] = input.format === 'vertical' ? [1080, 1920] : input.format === 'square' ? [1080, 1080] : [1920, 1080];
  const manifest = {
    title: input.title,
    fps: +input.fps === 60 ? 60 : 30,
    width: w,
    height: h,
    background: '#0b0b0f',
    voiceover,
    voiceoverTotalSec: Math.round(voiceover.reduce((s, v) => s + v.durationSec, 0) * 1000) / 1000,
    shots: [],
  };
  fs.writeFileSync(path.join(dir, 'tinystudio.json'), JSON.stringify(manifest, null, 2));
  return { id, dir, title: input.title };
}

function listSkills() {
  const dir = path.join(os.homedir(), '.claude', 'skills');
  try {
    return fs
      .readdirSync(dir)
      .filter((n) => fs.existsSync(path.join(dir, n, 'SKILL.md')))
      .sort();
  } catch {
    return [];
  }
}

module.exports = { list, create, readManifest, listSkills, safeName };
