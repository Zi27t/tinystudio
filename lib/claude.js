// الربط مع Claude Code عن طريق Claude Agent SDK: جلسة وحدة لكل حلقة، بدون وكلاء فرعيين
// وضعين: «استوديو القناة» (Claude يشتغل داخل مجلد القناة بقواعدها وسكلزها) و«مستقل» (مشروع TinyStudio)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { writeJsonSafe, readJsonSafe } = require('./safefile');
const { cleanEnv, resolveClaudeExecutable, run } = require('./env');
const engine = require('./engine');

let sdkPromise = null;
function loadSdk() {
  if (!sdkPromise) sdkPromise = import('@anthropic-ai/claude-agent-sdk');
  return sdkPromise;
}

// كلما قلّت الأدوات قلّت التوكنز
// أدوات الخطة (مثل Claude Code): Claude يكتب خطة عمله ويحدّثها، والواجهة تعرضها
const TOOLS_PLAN = ['TodoWrite', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet'];
const TOOLS_STANDALONE = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash', 'PowerShell', 'Skill', ...TOOLS_PLAN];
// خط إنتاج القناة يحتاج البحث (التحقق من المعلومات وإثبات الحقوق) وإيقاف الأوامر الخلفية
const TOOLS_STUDIO = [...TOOLS_STANDALONE, 'WebSearch', 'WebFetch', 'TaskStop'];
// ممنوع دائماً: الوكلاء الفرعيين وكل شي ما يحتاجه الإنتاج
const BLOCKED = [
  'Agent', 'Task', 'Workflow', 'SendMessage', 'ListAgents', 'Monitor',
  'CronCreate', 'CronDelete', 'CronList', 'ScheduleWakeup', 'PushNotification',
  'EnterWorktree', 'ExitWorktree', 'NotebookEdit', 'DesignSync',
];

// توفير التوكنز: كل نداء لـ Claude يعيد قراءة المحادثة كلها، فكلما صغرت المحادثة قلّت التوكنز.
// 1) سقف للمحادثة: Claude Code يلخّصها تلقائياً لما توصل ~107 ألف توكن (بدل ما تكبر لمئات الآلاف)
// 2) إذا رجعت بملاحظة بعد أكثر من 5 دقايق (ذاكرة Claude المؤقتة انتهت، فلازم يعيد كتابة المحادثة كلها)
//    والمحادثة كبيرة: نلخّصها أول. الملفات على القرص هي المرجع، فما يضيع شي من الشغل
// نافذة السياق: مليون توكن (التلخيص بس لما تمتلي)، أو «موفّر» يلخّص عند 140 ألف
const ctxWindow = (s) => (s.ctxMode === 'saver' ? 140000 : 1000000);
const COMPACT_WINDOW = '140000';
const IDLE_COMPACT_MS = 5 * 60e3;
const IDLE_COMPACT_TOKENS = 50000;
const COMPACT_CMD = '/compact Keep: the episode plan, every shot and its status, decisions and preferences the user stated, open problems, and the exact next step. Drop: old tool outputs and file contents (the files on disk are the source of truth).';

function authEnv(settings) {
  return cleanEnv({ ...userNetEnv(), ...(settings.apiKey ? { ANTHROPIC_API_KEY: settings.apiKey } : {}) });
}

// ---------- سكلز المستخدم بدون إعداداته (1.3) ----------
// قبل كنا نحمّل كل إعدادات Claude Code مال المستخدم (settingSources: 'user') حتى نوصل لسكلزه.
// هذا كان يدخّل متغيّراته أيضاً: مثلاً Cherry Studio يكتب ANTHROPIC_BASE_URL=http://127.0.0.1:23333
// فإذا Cherry مسكّر يطلع «Connection refused». هسه السكلز تنحمّل كإضافة محلية تأشّر على ~/.claude/skills،
// ومن إعداداته ناخذ بس متغيّرات البروكسي (إذا يحتاجها للاتصال)
const NET_KEYS = /^(https?_proxy|no_proxy|all_proxy|node_extra_ca_certs|node_use_system_ca)$/i;
function userNetEnv() {
  const j = readJsonSafe(path.join(os.homedir(), '.claude', 'settings.json'), null);
  const out = {};
  if (j && j.env && typeof j.env === 'object') for (const [k, v] of Object.entries(j.env)) if (NET_KEYS.test(k) && typeof v === 'string') out[k] = v;
  return out;
}
let pluginDir = undefined;
function userSkillsPlugin() {
  if (pluginDir !== undefined) return pluginDir;
  pluginDir = null;
  const src = path.join(os.homedir(), '.claude', 'skills');
  if (!fs.existsSync(src)) return null;
  const dir = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'TinyStudio', 'user-skills');
  try {
    fs.mkdirSync(path.join(dir, '.claude-plugin'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'user-skills', version: '1.0.0', description: 'Claude Code user skills (~/.claude/skills), loaded by TinyStudio' }));
    const link = path.join(dir, 'skills');
    let same = false;
    try {
      same = fs.realpathSync(link).toLowerCase() === fs.realpathSync(src).toLowerCase();
    } catch {}
    if (!same) {
      // الرابط القديم (junction) ينشال بدون ما نلمس محتواه
      try {
        if (fs.lstatSync(link).isSymbolicLink()) fs.unlinkSync(link);
        else fs.rmdirSync(link);
      } catch {}
      fs.symlinkSync(src, link, 'junction');
    }
    pluginDir = dir;
  } catch {
    pluginDir = null;
  }
  return pluginDir;
}
// الخيارات المشتركة لتحميل السكلز: سكلز القناة (من مجلدها) وسكلز المستخدم (إضافة محلية)
function skillOptions(s, names) {
  const plug = s.useUserSkills ? userSkillsPlugin() : null;
  // إذا ما گدرنا نسوي الإضافة (نادر)، نرجع للطريقة القديمة حتى ما تضيع السكلز
  const legacy = s.useUserSkills && !plug && fs.existsSync(path.join(os.homedir(), '.claude', 'skills'));
  const o = { settingSources: legacy ? ['project', 'user'] : ['project'] };
  if (plug) o.plugins = [{ type: 'local', path: plug }];
  if (names.length) o.skills = names;
  return o;
}

// ---------- أخطاء Claude بالعربي (1.3) ----------
// كل خطأ معروف ينشرح بجملة بسيطة، والمؤقت منها (انقطاع، سيرفر مزدحم) يعيد المحاولة وحده
function explainError(raw) {
  const t = String(raw || '');
  if (/log ?in|not logged|oauth|authenticat|\b401\b|invalid api key|x-api-key/i.test(t)) return { kind: 'login', text: 'حساب Claude يحتاج تسجيل دخول من جديد.', needsLogin: true };
  if (/credit balance|billing|payment required|\b402\b/i.test(t)) return { kind: 'credit', text: 'رصيد مفتاح Claude API خلص. اشحنه من console.anthropic.com أو سجّل دخول بحساب Claude بدل المفتاح (الإعدادات ← حساب Claude).' };
  if (/usage limit|hit your limit|limit reached|rate.?limit|\b429\b|quota/i.test(t)) return { kind: 'limit', text: 'خلص حد استخدام Claude لهالفترة. تشوف متى يتجدد بالإعدادات ← حساب Claude، وبعدها اضغط «كمّل».' };
  if (/prompt is too long|context.{0,20}(length|window)|too many tokens/i.test(t)) return { kind: 'context', text: 'المحادثة صارت أكبر من حد Claude. اكتب /لخّص أو ابدِ /جلسة جديدة (الشغل محفوظ بالملفات).' };
  if (/overloaded|\b(529|503|502|500)\b|internal server|api_error|service unavailable|bad gateway/i.test(t)) return { kind: 'busy', text: 'سيرفرات Claude مزدحمة هسه.', transient: true };
  if (/ECONNREFUSED|connection refused/i.test(t)) return { kind: 'refused', text: 'ما گدر يتصل بسيرفر Claude (الاتصال انرفض). إذا عندك برنامج بروكسي أو VPN، تأكد إنه شغال.', transient: true };
  if (/ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|socket hang up|network|fetch failed|timed? ?out|ENETUNREACH|EHOSTUNREACH/i.test(t)) return { kind: 'net', text: 'الاتصال بالإنترنت انقطع أو ضعيف.', transient: true };
  return null;
}

async function authStatus(settings) {
  if (settings.apiKey) return { loggedIn: true, method: 'apiKey' };
  const exe = resolveClaudeExecutable();
  if (!exe) return { loggedIn: false, error: 'ما لگيت Claude Code داخل التطبيق' };
  const r = await run(exe, ['auth', 'status'], { env: authEnv(settings) });
  try {
    const j = JSON.parse(r.out.slice(r.out.indexOf('{')));
    return { loggedIn: !!j.loggedIn, method: j.authMethod, email: j.email || j.account || null };
  } catch {
    return { loggedIn: false, error: r.out.slice(0, 300) };
  }
}

function openLogin() {
  const exe = resolveClaudeExecutable();
  if (!exe) return false;
  spawn('cmd.exe', ['/c', `start "TinyStudio - Claude" "${exe}" auth login`], {
    env: cleanEnv(),
    detached: true,
    windowsVerbatimArguments: true,
    stdio: 'ignore',
  }).unref();
  return true;
}

// ---------- تعليمات النظام ----------
// شرح ملف المونتاج لـ Claude: يعدّله للتغييرات البسيطة بدل كتابة كود (أوفر بالتوكنز)
const EDIT_DOC = `It is JSON: tracks [{id, kind: "video"|"audio", name, hidden, muted, locked}] (video tracks are listed top to bottom: an earlier track draws on top) and clips [{id, track, type: "shot"|"text"|"image"|"video"|"solid"|"audio", start, dur, in (source offset), speed, ref (the shot id, for type shot), src (absolute file path), text, style {font, size, weight, color, bg, align, valign, stroke, strokeW, shadow}, props {x, y, scale, rotation, opacity, brightness, contrast, saturate, blur}, kf {prop: [{f, v, e}]} (f counts frames from the clip start; e is "ease", "linear" or "hold"), tin and tout {type: "none"|"fade"|"zoom"|"zoomout"|"slide-left"|"slide-right"|"slide-up"|"slide-down"|"blur"|"wipe", dur}, volume (dB), fadeIn, fadeOut}], transitions [{id, a, b, type: "dissolve"|"dip"|"wipe"|"slide"|"slide-right"|"zoom"|"blur", dur}] (a and b are ids of two touching clips on the same track) and elements {shotId: {elementKey: {hidden, props: {...}, dupes: [{props, hidden}]}}} (prop overrides for components inside a code shot: elementKey is the component name plus its uid/id/name/text, like "Human:tree-kf-h" or "Tag:قبل عشر سنوات", with "#2" for a repeat; props replace that component's own props, hidden removes it, and each dupe renders one more copy with its own props); times are frames.
TinyStudio 0.5 also writes: tracks {solo, vol (dB), target}; clips {disabled, reverse (shots only), group (clips that move together), lc (label color), kf.volume (dB keys on audio), fx {glow {r, color}, shadow {x, y, blur, a}, crop {t, r, b, l} (percent), tint {color, a}, hue {deg}, gray {a}, sepia {a}, invert {a}, vignette {a, size}, shake {amp, freq}, kenburns {from, to, x, y}, flip {h, v}, letterbox {pct}}}; io {i, o} (in and out points); and in each element entry: tf {x, y, s, r, o, fx, fy, px, py} (a transform in the parent's units around pivot px, py; works on any element), kf {"$x"|"$y"|"$s"|"$r"|"$o"|propName: [{f, v, e}]} (f counts frames inside the shot itself; e is "ease", "linear", "in", "out", "back" or "hold"), from and to (shot frames it is visible), anIn and anOut {type: "fade"|"pop"|"zoom"|"up"|"down"|"left"|"right"|"spin"|"type"|"draw", dur}, fx {blur, glow, glowColor, shadow, bright, contrast, sat, hue, gray, sepia}, locked. elements["*"] holds entries that apply to that element in every shot. elements[shotId].__adds lists elements TinyStudio adds inside a shot, in 1920x1080 frame pixels: [{uid, kind: "text"|"tag"|"shape"|"arrow"|"image", x, y, text, size, color, bg, stroke, strokeW, w, h, fill, radius, shape: "rect"|"ellipse", x2, y2, curve, width, progress, src}], and their edits use the key "Add:<uid>". Prefer these fields for moving, hiding, timing, animating or styling an element over editing the channel code. The user edits it in the timeline, and the preview and TinyStudio's export draw the code through it. For a change that is only timing, text on screen, images, audio levels, transitions or framing, edit this file (keep it valid JSON and set "edited": true) instead of the code: it costs far fewer tokens. When the user asks to bake the edit into the code, reproduce the layer in the code and then reset the file's clips to plain shots.`;
function studioPrompt(channel) {
  return `
# TinyStudio

You are running inside TinyStudio, a desktop studio app wrapped around this channel studio (your working directory: ${channel.dir}). The channel's own instructions are the rules: README.md, ${channel.promptFile ? path.basename(channel.promptFile) : 'the episode prompt'}, docs/ and the skills in .claude/skills. Follow them exactly. TinyStudio only adds the points below.

- The user watches a live preview built straight from the film's code in engine/src/films/<slug> (through the films registry), with the episode's master audio, and a timeline drawn from shotTable(film). Register a new film early (fork_film.py --register) so the preview appears, and keep the film compiling after every change so the preview never breaks.
- TinyStudio shows films/<slug>/PROGRESS.md and films/<slug>/.status to the user as the episode's progress. Keep them current.
- The user can pause you at any moment and send a note. A note names a shot id ("ملاحظة على اللقطة C03-04: ..."), a time range ("ملاحظة على المقطع 01:12.0 – 01:18.5: ..."), or carries a timeline edit list (new shot durations, a new order, splits, deletions). Apply exactly what is asked with the smallest change, re-render only what changed, then go back to where you were. If an edit would break sync with the voice-over, say so in one line and apply the closest synced option.
- TinyStudio keeps the editor timeline of each episode in films/<slug>/tinystudio/edit.json. ${EDIT_DOC}
- At the end of a turn, reply in short, simple Arabic: what changed and what comes next.
- Never use subagents.
`.trim();
}

function standalonePrompt({ projectDir, channelDir, engineRoot, approvePlan, nodeCmd, fonts }) {
  const cli = engine.cliPath(engineRoot);
  const check = `${nodeCmd} "${cli}" still src/index.ts Episode out/check.png --frame=<FRAME> --scale=0.25 --log=error`;
  return `
# TinyStudio production engine

You are the production engine inside TinyStudio, a desktop video studio. You produce a complete video episode as code with Remotion ${engine.REMOTION_VERSION} (React + TypeScript). The user watches a live preview that reloads as you write files, and a timeline drawn from the manifest.

## Project (your working directory: ${projectDir})
- tinystudio.json: the episode manifest. The studio draws the timeline from it, and src/Root.tsx and src/Episode.tsx read it. Keep it valid JSON at every write. The user may also edit it from the timeline (durations, order, splits): read it again before you change it.
- script.md: the episode script. brief.md: notes from the user, if any.
- public/vo/: voice-over audio, already wired in src/Episode.tsx. public/assets/: files the user added. Use staticFile('assets/...').
- src/Episode.tsx: renders every manifest shot inside a <Sequence>. A shot with no registered component shows a placeholder. A shot may carry "component" (the id of another shot's component) when the user duplicated it.
- src/shots/ShotXX.tsx: one file per shot, each registered in src/shots/index.ts under its id.

## Channel folder${channelDir ? `: ${channelDir}` : ' (none set)'}
${channelDir ? 'Before planning, read the channel instructions and style in that folder once (CLAUDE.md, STYLE.md, README, tinystudio-channel.json, brand files). They override any generic taste. Its assets/, music/ and sfx/ folders hold the channel\'s own files: copy what a shot needs into public/assets and use staticFile().' : 'No channel style is set: use a clean, cinematic documentary look.'}
${fonts && fonts.length ? `Channel fonts are already in public/fonts and loaded by the preview and the export under these font-family names: ${fonts.map((f) => '"' + f + '"').join(', ')}. Use them for titles and on-screen text.` : ''}

## Workflow
1. Read the channel instructions (once), script.md and brief.md.
2. Plan: write all shots into the manifest "shots" array in one write: id ("01", "02", ...), title (short, Arabic), scriptExcerpt, from and durationInFrames (contiguous, from 0, covering the full voice-over), status "pending".
${approvePlan ? '3. Then STOP: tell the user in one or two Arabic lines that the plan is ready. Do not build any shot until the user approves it.' : '3. Tell the user in one Arabic line that the plan is ready, then continue.'}
4. Build the shots in order: status "working" (Edit), write src/shots/ShotXX.tsx, register it in src/shots/index.ts, status "done". Never change a shot whose "locked" is true.
5. After every 2 or 3 shots, run the compile check below and fix any error.
6. When every shot is done, run a last check and reply with a short Arabic summary.

## Compile check
${check}
Read the PNG only when you really need to see the result: images cost tokens.

## Edit layer
TinyStudio keeps the editor timeline in edit.json (next to tinystudio.json). ${EDIT_DOC}

## Rules
- Each shot fills the frame (AbsoluteFill) and animates with useCurrentFrame(), interpolate() and spring(), frames counted from the shot's start.
- Arabic text: direction rtl, a font with proper Arabic shaping, never letter-spacing.
- Installed packages (never run npm install): remotion, @remotion/media-utils, @remotion/transitions, @remotion/shapes, @remotion/paths, @remotion/noise, @remotion/layout-utils, @remotion/google-fonts, react.
- Never start remotion studio or remotion render, and never leave a server running.
- Work alone in this session. Do not use subagents.
- Spend few tokens: don't re-read files you just wrote, change the manifest with Edit, keep messages short.
- Notes arrive as "ملاحظة على اللقطة 03: ..." or "ملاحظة على المقطع ...": apply them to that part only, then continue.
- Talk to the user in short, simple Arabic.
`.trim();
}

function rel(base, p) {
  if (!p) return '';
  const r = path.relative(base, String(p));
  if (!r.startsWith('..') && !path.isAbsolute(r)) return r.replace(/\\/g, '/');
  return path.basename(String(p));
}

function describeTool(base, name, input = {}) {
  const f = rel(base, input.file_path || input.path);
  switch (name) {
    case 'Write':
      return `كتابة ${f}`;
    case 'Edit':
    case 'MultiEdit':
      return `تعديل ${f}`;
    case 'Read':
      return `قراءة ${f}`;
    case 'Glob':
    case 'Grep':
      return 'بحث بالملفات';
    case 'Skill':
      return `سكل: ${input.skill || input.name || ''}`;
    case 'WebSearch':
      return `بحث بالإنترنت: ${String(input.query || '').slice(0, 60)}`;
    case 'WebFetch':
      return `قراءة صفحة: ${String(input.url || '').slice(0, 60)}`;
    case 'TaskStop':
      return 'إيقاف أمر خلفي';
    case 'Bash':
    case 'PowerShell': {
      const c = String(input.command || '');
      if (c.includes('remotion-cli.js') && c.includes(' still ')) return 'فحص المشروع ورندر فريم';
      if (/render\.mjs/.test(c)) return 'رندر بأداة القناة';
      if (/new_episode\.py/.test(c)) return 'إعداد الحلقة (new_episode.py)';
      if (/fork_film\.py/.test(c)) return 'تجهيز كود الحلقة (fork_film.py)';
      return `أمر: ${c.slice(0, 90)}`;
    }
    default:
      return name;
  }
}

// يلگط slug الحلقة الجديدة من أوامر خط الإنتاج
function slugFromCommand(c) {
  const m = String(c).match(/new_episode\.py[^\n]*--slug[ =]["']?([a-z0-9_]+)/i) || String(c).match(/fork_film\.py[^\n]*--to[ =]["']?([a-z0-9_]+)/i);
  return m ? m[1] : null;
}

class ClaudeSession {
  // opts: { mode:'studio'|'standalone', cwd, metaDir, title, channel (profile), projectDir, engineRoot, getSettings, onEvent, onState }
  constructor(opts) {
    Object.assign(this, opts);
    this.q = null;
    this.queue = [];
    this.wake = null;
    this.closed = false;
    this.state = 'idle';
    this.meta = this.loadMeta();
    this.plan = Array.isArray(this.meta.plan) ? this.meta.plan : [];
    this.taskCalls = new Map();
    this.planCalls = new Set();
    this.ctxAt = 0;
  }

  // الخطة الكاملة للواجهة (وتنحفظ ويه الجلسة)
  emitPlan() {
    this.plan = this.plan.filter((t) => t.status !== 'deleted').slice(0, 60);
    this.meta.plan = this.plan;
    this.saveMeta();
    this.onEvent({ type: 'plan', items: this.plan.map(({ id, content, status, activeForm }) => ({ id, content, status, activeForm })) });
  }
  planTool(b) {
    const i = b.input || {};
    if (b.name === 'TodoWrite' && Array.isArray(i.todos)) {
      this.plan = i.todos.map((t, k) => ({ id: String(k + 1), content: String(t.content || '').slice(0, 300), status: t.status || 'pending', activeForm: String(t.activeForm || '').slice(0, 200) }));
      return this.emitPlan();
    }
    if (b.name === 'TaskCreate') {
      const t = { id: null, content: String(i.subject || '').slice(0, 300), status: 'pending', activeForm: String(i.activeForm || '').slice(0, 200) };
      this.plan.push(t);
      this.taskCalls.set(b.id, t);
      return this.emitPlan();
    }
    if (b.name === 'TaskUpdate') {
      const t = this.plan.find((x) => x.id === String(i.taskId));
      if (!t) return;
      if (i.status) t.status = i.status;
      if (i.subject) t.content = String(i.subject).slice(0, 300);
      if (i.activeForm) t.activeForm = String(i.activeForm).slice(0, 200);
      return this.emitPlan();
    }
  }

  get metaFile() {
    return path.join(this.metaDir, 'session.json');
  }

  loadMeta() {
    const m = readJsonSafe(path.join(this.metaDir, 'session.json'), null);
    if (m && typeof m === 'object') {
      m.usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0, turns: 0, ...(m.usage || {}) };
      return m;
    }
    return { sessionId: null, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0, turns: 0 } };
  }

  saveMeta() {
    try {
      writeJsonSafe(this.metaFile, this.meta);
    } catch {}
  }

  setState(s) {
    this.state = s;
    this.onState(s);
  }

  async *input(gen) {
    while (!this.closed && this.gen === gen) {
      if (this.queue.length) {
        yield this.queue.shift();
        continue;
      }
      await new Promise((r) => (this.wake = r));
    }
  }
  wakeUp() {
    const w = this.wake;
    this.wake = null;
    if (w) w();
  }

  // 1.3: الرسالة ممكن تجي ويه صور (الفريم الحالي من «شوف شاشتي»)
  push(text, images = []) {
    const pics = [];
    for (const im of images || []) {
      try {
        const data = fs.readFileSync(im).toString('base64');
        pics.push({ type: 'image', source: { type: 'base64', media_type: /\.png$/i.test(im) ? 'image/png' : 'image/jpeg', data } });
      } catch {}
    }
    this.queue.push({
      type: 'user',
      message: { role: 'user', content: pics.length ? [...pics, { type: 'text', text }] : text },
      parent_tool_use_id: null,
      session_id: this.meta.sessionId || '',
    });
    this.wakeUp();
  }

  // الإعدادات تغيّرت (مستوى التفكير، «اسألني قبل»، جلسة جديدة): تنطبق من الرسالة الجاية بنفس المحادثة
  restart() {
    this.restartPending = true;
  }
  dropQuery() {
    const old = this.q;
    this.restartPending = false;
    if (!old) return;
    this.dropped = old;
    this.q = null;
    this.gen = (this.gen || 0) + 1;
    this.wakeUp();
    try {
      old.close();
    } catch {}
  }
  // جلسة جديدة: محادثة فاضية (الشغل محفوظ بالملفات)
  reset() {
    this.meta.sessionId = null;
    this.meta.ctx = 0;
    this.plan = [];
    this.meta.plan = [];
    this.saveMeta();
    this.restart();
    this.onEvent({ type: 'plan', items: [] });
    this.onEvent({ type: 'ctx', ctx: 0, transient: true });
  }

  async send(text, { images } = {}) {
    this.closed = false;
    if (this.restartPending && this.q && this.state !== 'running') this.dropQuery();
    else if (this.restartPending && !this.q) this.restartPending = false;
    const s = this.getSettings();
    const idle = Date.now() - (this.meta.lastAt || 0);
    if (s.ctxMode === 'saver' && this.meta.sessionId && (this.meta.ctx || 0) > IDLE_COMPACT_TOKENS && idle > IDLE_COMPACT_MS && !/^\//.test(text)) {
      this.push(COMPACT_CMD);
      this.onEvent({ type: 'compacting', ctx: this.meta.ctx });
    }
    this.push(text, images);
    this.setState('running');
    if (!this.q) await this.open();
  }

  async open() {
    const { query } = await loadSdk();
    const s = this.getSettings();
    const studio = this.mode === 'studio';
    const userSkills = s.useUserSkills && Array.isArray(s.skills) ? s.skills : [];
    let options;
    if (studio) {
      const channelSkills = (this.channel.skills || []).map((k) => k.name);
      options = {
        cwd: this.channel.dir,
        tools: TOOLS_STUDIO,
        allowedTools: TOOLS_STUDIO,
        systemPrompt: { type: 'preset', preset: 'claude_code', append: studioPrompt(this.channel) },
        ...skillOptions(s, [...new Set([...channelSkills, ...userSkills])]),
      };
    } else {
      const node = await engine.getNode();
      const channelDir = s.channelDir && fs.existsSync(s.channelDir) ? s.channelDir : null;
      // شورت من صانع الشورتس: Claude يقرا الحلقة الأصلية حتى ياخذ منها الستايل والمكونات
      let sourceDir = null;
      try {
        const m = JSON.parse(fs.readFileSync(path.join(this.projectDir, 'tinystudio.json'), 'utf8'));
        if (m.source && m.source.dir && fs.existsSync(m.source.dir)) sourceDir = m.source.dir;
      } catch {}
      options = {
        cwd: this.projectDir,
        additionalDirectories: [channelDir, sourceDir].filter(Boolean),
        tools: TOOLS_STANDALONE,
        allowedTools: TOOLS_STANDALONE,
        systemPrompt: {
          type: 'preset',
          preset: 'claude_code',
          append: standalonePrompt({
            projectDir: this.projectDir,
            channelDir,
            engineRoot: this.engineRoot,
            approvePlan: s.approvePlan !== false,
            nodeCmd: node.cmd === 'node' ? 'node' : `"${node.cmd}"`,
            fonts: this.fonts || [],
          }),
        },
        ...skillOptions(s, [...new Set([...(this.channelSkills || []), ...userSkills])]),
      };
    }
    Object.assign(options, {
      model: s.model || undefined,
      effort: s.effort || undefined,
      disallowedTools: BLOCKED,
      // 1.3: ما نحمّل سيرفرات MCP مال المستخدم وموصّلات حسابه: الإنتاج ما يحتاجها، وكانت تبطّئ فتح الجلسة وتزيد التوكنز
      strictMcpConfig: true,
      mcpServers: {},
      permissionMode: 'acceptEdits',
      env: { ...authEnv(s), CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(ctxWindow(s)) },
      // التفكير يطلع للمستخدم كملخص يقرأه (مثل Claude Code)، بدون ما يغيّر الكلفة
      thinking: { type: 'adaptive', display: 'summarized' },
      pathToClaudeCodeExecutable: resolveClaudeExecutable(),
      title: `TinyStudio: ${this.title}`,
      // للتشخيص: TS_CLAUDE_STDERR=<ملف> يكتب أخطاء Claude Code بملف
      stderr: process.env.TS_CLAUDE_STDERR ? (d) => fs.appendFileSync(process.env.TS_CLAUDE_STDERR, String(d)) : () => {},
    });
    if (this.meta.sessionId) options.resume = this.meta.sessionId;
    // «اسألني قبل»: الأوامر تمر علينا، والحساسة منها تنتظر موافقة المستخدم
    if (s.askBefore && this.canUseTool) {
      options.canUseTool = this.canUseTool;
      options.allowedTools = options.allowedTools.filter((t) => t !== 'Bash' && t !== 'PowerShell');
    }
    this.gen = (this.gen || 0) + 1;
    this.q = query({ prompt: this.input(this.gen), options });
    this.pump(this.q);
  }

  async pump(q) {
    try {
      for await (const m of q) if (q !== this.dropped) this.handle(m);
    } catch (e) {
      if (q === this.dropped) return;
      const msg = String((e && e.message) || e);
      const ex = explainError(msg);
      this.onEvent({ type: 'error', text: msg.slice(0, 500), needsLogin: !!(ex && ex.needsLogin), friendly: ex ? ex.text : '', errKind: ex ? ex.kind : '', transient: !!(ex && ex.transient) });
      if (/resume|session/i.test(msg)) {
        this.meta.sessionId = null;
        this.saveMeta();
      }
    }
    // جلسة انشالت عمداً (إعادة تشغيل بنفس المحادثة): ما نغيّر الحالة
    if (q === this.dropped) return;
    if (this.q === q) this.q = null;
    // الجلسة سكّرت بدون رد (مثلاً جلسة قديمة بعدها ماسكة من برنامج انطفى): نوضح، وثاني مرة نبدي جلسة جديدة
    if (this.state === 'running' && !this.closed) {
      this.silentEnds = (this.silentEnds || 0) + 1;
      const fresh = this.silentEnds >= 2 && this.meta.sessionId;
      if (fresh) (this.meta.sessionId = null), (this.silentEnds = 0), this.saveMeta();
      this.onEvent({ type: 'error', text: fresh ? 'Claude ما رد مرتين، فبدينا جلسة جديدة. الشغل نفسه محفوظ بالملفات: اضغط «كمّل».' : 'Claude سكّر الجلسة بدون رد. اضغط «كمّل» أو أرسل ملاحظتك مرة ثانية.' });
    }
    if (this.state !== 'paused') this.setState('idle');
  }

  handle(m) {
    const base = this.mode === 'studio' ? this.channel.dir : this.projectDir;
    if (m.type === 'system' && m.subtype === 'init') {
      if (m.session_id && m.session_id !== this.meta.sessionId) {
        this.meta.sessionId = m.session_id;
        this.saveMeta();
      }
      this.onEvent({ type: 'init', model: m.model });
      return;
    }
    if (m.type === 'system' && m.subtype === 'compact_boundary') {
      const md = m.compact_metadata || {};
      this.meta.ctx = md.post_tokens || 0;
      this.saveMeta();
      this.onEvent({ type: 'compact', pre: md.pre_tokens || 0, post: md.post_tokens || 0, auto: md.trigger !== 'manual' });
      return;
    }
    if (m.type === 'assistant' && m.message && Array.isArray(m.message.content)) {
      if (this.state !== 'running') this.setState('running');
      // حجم المحادثة الحالي (آخر نداء)
      const u = m.message.usage;
      if (u) this.meta.ctx = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
      // حجم السياق مباشرة (ما ينحفظ بالسجل)
      if (u && Date.now() - this.ctxAt > 1500) (this.ctxAt = Date.now()), this.onEvent({ type: 'ctx', ctx: this.meta.ctx, transient: true });
      for (const b of m.message.content) {
        if (b.type === 'thinking' && b.thinking && b.thinking.trim()) this.onEvent({ type: 'thinking', text: b.thinking.trim().slice(0, 6000) });
        if (b.type === 'text' && b.text && b.text.trim() && !m.error) this.onEvent({ type: 'text', text: b.text.trim() });
        if (b.type === 'tool_use' && TOOLS_PLAN.includes(b.name)) {
          if (b.name !== 'TaskCreate') this.planCalls.add(b.id);
          if (b.name !== 'TaskList' && b.name !== 'TaskGet') this.planTool(b);
          continue;
        }
        if (b.type === 'tool_use') {
          const inp = b.input || {};
          const detail = String(inp.command || inp.file_path || inp.path || inp.pattern || inp.query || inp.url || inp.skill || '').slice(0, 600);
          this.onEvent({ type: 'tool', id: b.id, name: b.name, label: describeTool(base, b.name, b.input), detail });
          const slug = (b.name === 'Bash' || b.name === 'PowerShell') && slugFromCommand(b.input && b.input.command);
          if (slug) this.onEvent({ type: 'slug', slug });
        }
      }
      return;
    }
    if (m.type === 'user' && m.message && Array.isArray(m.message.content)) {
      for (const b of m.message.content) {
        if (b.type !== 'tool_result') continue;
        const raw = typeof b.content === 'string' ? b.content : Array.isArray(b.content) ? b.content.map((c) => c.text || '').join('\n') : JSON.stringify(b.content || '');
        // نتائج أدوات الخطة نفسها ما تنعرض (الخطة تنعرض بمكانها)
        if (this.planCalls.delete(b.tool_use_id)) continue;
        // مهمة جديدة بالخطة: رقمها يجي بالنتيجة
        const t = this.taskCalls.get(b.tool_use_id);
        if (t) {
          this.taskCalls.delete(b.tool_use_id);
          const r = m.tool_use_result;
          t.id = String((r && r.task && r.task.id) || (/#?(\d+)/.exec(raw) || [])[1] || this.plan.indexOf(t) + 1);
          this.emitPlan();
          continue;
        }
        this.onEvent({ type: 'toolResult', id: b.tool_use_id, isError: !!b.is_error, text: String(raw).slice(0, b.is_error ? 600 : 300) });
      }
      return;
    }
    if (m.type === 'result') {
      const u = m.usage || {};
      const acc = this.meta.usage;
      acc.input += u.input_tokens || 0;
      acc.output += u.output_tokens || 0;
      acc.cacheRead += u.cache_read_input_tokens || 0;
      acc.cacheWrite += u.cache_creation_input_tokens || 0;
      acc.costUsd += m.total_cost_usd || 0;
      acc.turns += m.num_turns || 0;
      this.meta.lastAt = Date.now();
      this.silentEnds = 0;
      this.saveMeta();
      const text = typeof m.result === 'string' ? m.result : '';
      const ex = m.is_error ? explainError(text || (m.errors || []).join(' ') || m.subtype) : null;
      this.onEvent({
        type: 'result',
        isError: !!m.is_error,
        text: m.is_error ? text || String(m.subtype || '') : '',
        friendly: ex ? ex.text : '',
        errKind: ex ? ex.kind : '',
        transient: !!(ex && ex.transient),
        needsLogin: !!(ex && ex.needsLogin),
        usage: { ...acc, ctx: this.meta.ctx || 0, window: ctxWindow(this.getSettings()) },
        ms: m.duration_ms || 0,
        turnUsage: { tin: u.input_tokens || 0, tout: u.output_tokens || 0, cr: u.cache_read_input_tokens || 0, cw: u.cache_creation_input_tokens || 0, cost: m.total_cost_usd || 0 },
      });
      if (this.state !== 'paused') this.setState('waiting');
    }
  }

  // ينقل ملفات الجلسة لمجلد جديد (لما الحلقة الجديدة تاخذ اسمها)
  moveMeta(newDir) {
    if (newDir === this.metaDir) return;
    try {
      fs.mkdirSync(path.dirname(newDir), { recursive: true });
      if (!fs.existsSync(newDir)) fs.renameSync(this.metaDir, newDir);
      this.metaDir = newDir;
    } catch {}
  }

  async setModel(model) {
    if (this.q && this.q.setModel) await this.q.setModel(model).catch(() => {});
  }

  async interrupt() {
    if (!this.q) return;
    this.setState('paused');
    try {
      await this.q.interrupt();
    } catch {}
  }

  close() {
    this.closed = true;
    this.wakeUp();
    try {
      this.q && this.q.close();
    } catch {}
    this.q = null;
  }

  usage() {
    return this.meta.usage;
  }
}

module.exports = { ClaudeSession, authStatus, openLogin, loadSdk, authEnv, explainError };
