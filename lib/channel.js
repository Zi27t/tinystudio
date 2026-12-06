// فاحص القناة: يكتشف إذا مجلد القناة استوديو Remotion كامل (محرك + أفلام + خط إنتاج + سكلز)
// فإذا نعم، TinyStudio يشتغل داخله بدل ما يسوي مشروع جانبي
const fs = require('fs');
const path = require('path');

const exists = (p) => {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
};
const readJson = (p) => {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
};
const readText = (p, max = 200000) => {
  try {
    const s = fs.readFileSync(p, 'utf8');
    return s.length > max ? s.slice(0, max) : s;
  } catch {
    return '';
  }
};
const mtime = (p) => {
  try {
    return fs.statSync(p).mtimeMs;
  } catch {
    return 0;
  }
};

function hasRemotion(pkg) {
  if (!pkg) return false;
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  return !!deps.remotion;
}

function findEngine(dir) {
  for (const cand of [path.join(dir, 'engine'), dir]) {
    if (hasRemotion(readJson(path.join(cand, 'package.json')))) return cand;
  }
  return null;
}

function skillInfo(skillDir) {
  const md = readText(path.join(skillDir, 'SKILL.md'), 4000);
  const m = md.match(/^description:\s*(.+)$/m);
  let desc = m ? m[1].trim() : '';
  if (desc === '>' || desc === '|') {
    const after = md.split(/^description:.*$/m)[1] || '';
    desc = after.split('\n').map((l) => l.trim()).filter(Boolean)[0] || '';
  }
  return { name: path.basename(skillDir), description: desc.replace(/^["']|["']$/g, '').slice(0, 220) };
}

function listSkills(dir) {
  const base = path.join(dir, '.claude', 'skills');
  try {
    return fs
      .readdirSync(base)
      .filter((n) => exists(path.join(base, n, 'SKILL.md')))
      .map((n) => skillInfo(path.join(base, n)));
  } catch {
    return [];
  }
}

function findPromptFile(dir) {
  try {
    const names = fs.readdirSync(dir).filter((n) => /\.md$/i.test(n));
    const exact = names.find((n) => /^PROMPT_EPISODE\.md$/i.test(n));
    if (exact) return path.join(dir, exact);
    const loose = names.find((n) => /prompt/i.test(n) && /episode|حلقة/i.test(n));
    return loose ? path.join(dir, loose) : null;
  } catch {
    return null;
  }
}

function constOf(src, name) {
  const m = src.match(new RegExp(`export const ${name}\\s*=\\s*(\\d+)`));
  return m ? +m[1] : null;
}

// ---------- الكشف ----------
function detect(dir) {
  if (!dir || !exists(dir)) return null;
  const engineDir = findEngine(dir);
  const readme = readText(path.join(dir, 'README.md'), 20000);
  const titleMatch = readme.match(/^#\s+(.+)$/m);
  const profile = {
    dir,
    title: titleMatch ? titleMatch[1].trim() : path.basename(dir),
    engineDir,
    remotionVersion: null,
    fps: null,
    width: null,
    height: null,
    promptFile: findPromptFile(dir),
    skills: listSkills(dir),
    docs: [],
    filmsDir: exists(path.join(dir, 'films')) ? path.join(dir, 'films') : null,
    filmsRegistry: null,
    renderTool: null,
    newEpisodeTool: null,
    canPreview: false,
    fontGate: null,
    fonts: [],
    mode: 'standalone',
  };
  for (const d of ['CLAUDE.md', 'README.md', 'docs/STYLE.md', 'docs/LESSONS.md', 'docs/INDEX_KIT.md', 'docs/INDEX_TOOLS.md', 'docs/RENDER.md']) {
    if (exists(path.join(dir, d))) profile.docs.push(d);
  }
  if (engineDir) {
    const rv = readJson(path.join(engineDir, 'node_modules', 'remotion', 'package.json'));
    profile.remotionVersion = rv ? rv.version : (readJson(path.join(engineDir, 'package.json')).dependencies || {}).remotion || null;
    const style = readText(path.join(engineDir, 'src', 'kit', 'style.ts'), 50000);
    profile.fps = constOf(style, 'FPS');
    profile.width = constOf(style, 'W');
    profile.height = constOf(style, 'H');
    const reg = path.join(engineDir, 'src', 'films', 'index.ts');
    const filmKit = path.join(engineDir, 'src', 'kit', 'film.tsx');
    if (exists(reg) && exists(filmKit)) profile.filmsRegistry = reg;
    const rt = path.join(engineDir, 'tools', 'render.mjs');
    if (exists(rt)) profile.renderTool = rt;
    const ne = path.join(dir, 'tools', 'studio', 'new_episode.py');
    if (exists(ne)) profile.newEpisodeTool = ne;
    const gate = path.join(engineDir, 'src', 'kit', 'stage', 'Stage.tsx');
    if (/export (const|function) FontGate/.test(readText(gate, 200000))) profile.fontGate = gate;
    try {
      profile.fonts = fs
        .readdirSync(path.join(engineDir, 'public', 'fonts'))
        .filter((n) => /\.(ttf|otf|woff2?)$/i.test(n))
        .map((file) => ({ file: `fonts/${file}`, family: 'TS ' + file.replace(/\.[^.]+$/, '').replace(/[-_](VF|Regular|Bold|SemiBold|Medium|Light|Black)$/i, '') }));
    } catch {}
    profile.canPreview =
      exists(path.join(engineDir, 'node_modules', '@remotion', 'player')) &&
      exists(path.join(engineDir, 'node_modules', 'esbuild')) &&
      exists(path.join(engineDir, 'node_modules', 'react-dom'));
  }
  if (engineDir && profile.filmsRegistry && profile.filmsDir) profile.mode = 'studio';
  // أي مجلد ثاني = «قناة ستايل»: تعليماتها وسكلزها وخطوطها وملفاتها، والحلقات تنبني بمحرك TinyStudio
  profile.config = readJson(path.join(dir, CONFIG_FILE)) || {};
  if (profile.config.name) profile.title = profile.config.name;
  if (profile.mode !== 'studio') {
    profile.mode = 'style';
    for (const d of ['STYLE.md', 'BRAND.md', 'docs/STYLE.md']) if (exists(path.join(dir, d)) && !profile.docs.includes(d)) profile.docs.push(d);
    profile.styleFonts = [];
    for (const fd of ['fonts', path.join('assets', 'fonts')]) {
      try {
        for (const n of fs.readdirSync(path.join(dir, fd)).filter((x) => /\.(ttf|otf|woff2?)$/i.test(x))) {
          profile.styleFonts.push({ path: path.join(dir, fd, n), family: 'TS ' + n.replace(/\.[^.]+$/, '').replace(/[-_](VF|Regular|Bold|SemiBold|Medium|Light|Black)$/i, '') });
        }
      } catch {}
    }
    profile.assetDirs = ['assets', 'music', 'sfx', 'images'].filter((d) => exists(path.join(dir, d)));
    profile.episodesDir = path.join(dir, 'TinyStudio');
    profile.fps = profile.config.fps || 30;
    const vert = profile.config.format === 'vertical';
    profile.width = vert ? 1080 : 1920;
    profile.height = vert ? 1920 : 1080;
  }
  return profile;
}

// ---------- إعدادات القناة وإنشاء قناة جديدة ----------
const CONFIG_FILE = 'tinystudio-channel.json';
function saveConfig(dir, cfg) {
  const prev = readJson(path.join(dir, CONFIG_FILE)) || {};
  const next = { ...prev, ...cfg };
  fs.writeFileSync(path.join(dir, CONFIG_FILE), JSON.stringify(next, null, 2));
  return next;
}
const safeDirName = (s) => String(s || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 60) || 'قناتي';
function styleGuide(i) {
  const line = (label, v, hint) => `## ${label}\n${v && String(v).trim() ? String(v).trim() : hint}\n`;
  return `# ${i.name}

تعليمات قناة «${i.name}». TinyStudio يعطيها لـ Claude بكل حلقة، وهي أهم من أي ذوق عام. عدّلها براحتك.

${line('عن القناة', i.description, 'شنو تقدم القناة، ولمن.')}
${line('الجمهور', i.audience, 'منو يشوف القناة، أعمارهم، شنو يحبون.')}
${line('الستايل البصري', i.look, 'مثلاً: رسوم كرتونية مسطحة، ألوان دافئة، ورق قديم، خرائط بسيطة، صور أرشيفية بإطار.')}
${line('الألوان', i.colors, 'اكتب الألوان الأساسية بالأرقام، مثلاً #1B1B1F و #E5A84F.')}
${line('الخطوط', i.fonts, 'حط ملفات الخطوط بمجلد fonts. Claude يستخدمها للعناوين والنصوص.')}
${line('الإيقاع والمونتاج', i.pacing, 'مثلاً: لقطة كل 3 إلى 5 ثواني، انتقالات ناعمة، بدون قطع سريع.')}
## ممنوعات
${i.donts && String(i.donts).trim() ? String(i.donts).trim() : '- بدون عنف أو رموز حساسة.\n- بدون نصوص طويلة على الشاشة.'}

## ملفات القناة
- fonts/: خطوط القناة.
- assets/: شعار، صور، رسومات ثابتة.
- music/ و sfx/: موسيقى ومؤثرات مرخّصة.
- .claude/skills/: سكلز خاصة بالقناة (كل سكل مجلد بيه SKILL.md).
- TinyStudio/: حلقات القناة (يسويها TinyStudio).
`;
}
function scaffold(parent, info) {
  const dir = path.join(parent, safeDirName(info.name));
  if (exists(dir) && fs.readdirSync(dir).length) throw new Error('المجلد موجود وبيه ملفات. اختار اسم ثاني.');
  for (const d of ['fonts', 'assets', 'music', 'sfx', path.join('.claude', 'skills'), 'TinyStudio']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  fs.writeFileSync(path.join(dir, 'CLAUDE.md'), styleGuide(info));
  saveConfig(dir, { name: info.name, description: info.description || '', format: info.format === 'vertical' ? 'vertical' : 'horizontal', fps: +info.fps === 60 ? 60 : 30, language: 'ar', createdBy: 'TinyStudio' });
  fs.writeFileSync(path.join(dir, 'fonts', 'اقرأني.txt'), 'حط هنا ملفات خطوط القناة (ttf أو otf أو woff2). TinyStudio يحملها بالمعاينة والتصدير، وClaude يستخدمها.\n');
  fs.writeFileSync(path.join(dir, 'assets', 'اقرأني.txt'), 'حط هنا شعار القناة وصورها ورسوماتها الثابتة.\n');
  return dir;
}

// ---------- الحلقات ----------
function firstImage(dirs) {
  for (const d of dirs) {
    try {
      const f = fs.readdirSync(d).filter((n) => /\.(png|jpe?g|webp)$/i.test(n)).sort()[0];
      if (f) return path.join(d, f);
    } catch {}
  }
  return null;
}

function phaseOf(progress) {
  const m = progress.match(/المرحلة الحالية:?\**\s*:?\s*(.+)/);
  if (!m) return '';
  return m[1].replace(/\*\*/g, '').replace(/`/g, '').split(/[.؛]/)[0].trim().slice(0, 120);
}

function episode(profile, slug) {
  const d = path.join(profile.filmsDir, slug);
  const film = readJson(path.join(d, 'film.json')) || {};
  const inputs = (() => {
    try {
      return fs.readdirSync(path.join(d, 'inputs'));
    } catch {
      return [];
    }
  })();
  const isMain = inputs.some((n) => /vo|script/i.test(n));
  const status = readText(path.join(d, '.status'), 200).trim();
  const progress = readText(path.join(d, 'PROGRESS.md'), 6000);
  const engineFilm = profile.engineDir ? path.join(profile.engineDir, 'src', 'films', slug) : null;
  return {
    id: slug,
    slug,
    title: film.title || slug,
    status: status || (isMain ? 'active' : ''),
    isMain,
    phase: phaseOf(progress),
    thumb: firstImage([path.join(d, 'thumbnail'), path.join(d, 'renders', 'final'), path.join(d, 'thumbs')]),
    registered: !!(engineFilm && exists(engineFilm)),
    updatedAt: Math.max(mtime(path.join(d, 'PROGRESS.md')), mtime(path.join(d, '.status')), mtime(d)),
  };
}

function listEpisodes(profile) {
  if (!profile || !profile.filmsDir) return [];
  let names = [];
  try {
    names = fs.readdirSync(profile.filmsDir).filter((n) => !n.startsWith('_') && !n.startsWith('.'));
  } catch {}
  return names
    .filter((n) => {
      try {
        return fs.statSync(path.join(profile.filmsDir, n)).isDirectory();
      } catch {
        return false;
      }
    })
    .map((n) => episode(profile, n))
    .sort((a, b) => b.isMain - a.isMain || b.updatedAt - a.updatedAt);
}

function readProgress(profile, slug) {
  return readText(path.join(profile.filmsDir, slug, 'PROGRESS.md'), 30000);
}

// صوت الحلقة للمعاينة: المزج النهائي إذا موجود، وإلا ملفات الفويس بالترتيب
function audioSources(profile, slug) {
  const d = path.join(profile.filmsDir, slug);
  const pick = (dir, re) => {
    try {
      return fs
        .readdirSync(dir)
        .filter((n) => re.test(n))
        .sort()
        .map((n) => path.join(dir, n));
    } catch {
      return [];
    }
  };
  const audio = /\.(wav|mp3|m4a|aac|flac|ogg)$/i;
  for (const p of [path.join(d, 'audio', 'mix.wav'), path.join(d, 'audio', 'master', 'mix.wav')]) if (exists(p)) return [p];
  const master = pick(path.join(d, 'audio', 'master'), audio).filter((p) => !/stem|music|sfx/i.test(path.basename(p)));
  if (master.length) return [master[0]];
  return pick(path.join(d, 'inputs'), /^vo.*\.(wav|mp3|m4a|flac)$/i);
}

function latestRender(profile, slug) {
  const d = path.join(profile.filmsDir, slug, 'renders');
  let best = null;
  const walk = (dir, depth) => {
    if (depth > 2) return;
    let names = [];
    try {
      names = fs.readdirSync(dir);
    } catch {
      return;
    }
    for (const n of names) {
      const p = path.join(dir, n);
      let st;
      try {
        st = fs.statSync(p);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        if (n !== 'segments') walk(p, depth + 1);
      } else if (/\.mp4$/i.test(n) && (!best || st.mtimeMs > best.t)) best = { p, t: st.mtimeMs };
    }
  };
  walk(d, 0);
  return best ? best.p : null;
}

module.exports = { detect, listEpisodes, episode, readProgress, audioSources, latestRender, saveConfig, scaffold, CONFIG_FILE };
