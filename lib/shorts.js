// صانع الشورتس: من حلقة طويلة → Claude يختار أقوى المقاطع → كل مقطع يصير حلقة عمودية جديدة بنفس الستايل
// 1) نكتب كلام الحلقة كلمة كلمة بأوقاتها (faster-whisper محلياً، بدون توكنز) ونحفظه
// 2) Claude (موديل خفيف، سؤال واحد) يختار المقاطع من النص والأوقات
// 3) لكل مقطع: نقص الصوت، ونسوي حلقة عمودية بيها النص والترجمة كلمة كلمة وتعليمات تشير للحلقة الأصلية
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { extFile, run } = require('./env');
const envsetup = require('./envsetup');
const aiquick = require('./aiquick');

const CACHE = () => path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'TinyStudio', 'transcripts');

// كلام مقطع صوت واحد (مع الكاش حسب الملف ووقت تعديله والمدى)
async function transcribeClip(clip, onMsg) {
  const st = fs.statSync(clip.src);
  const key = crypto.createHash('sha1').update([clip.src, st.size, st.mtimeMs, clip.from, clip.to].join('|')).digest('hex').slice(0, 20);
  const file = path.join(CACHE(), key + '.json');
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {}
  const py = await envsetup.pythonCmd();
  if (!py) throw new Error('ما لگيت Python. ثبّته من الإعدادات ← البيئة (يحتاجه كتابة الكلام).');
  const res = await new Promise((resolve, reject) => {
    const env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' };
    const p = spawn(py.cmd, [...py.pre, extFile('captions.py'), JSON.stringify({ src: clip.src, from: clip.from, to: clip.to, words: 6, wordlist: true, model: 'large-v3-turbo' })], { env, windowsHide: true });
    let buf = '';
    let done = null;
    let err = '';
    p.stdout.on('data', (b) => {
      buf += b.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const l of lines) {
        try {
          const j = JSON.parse(l);
          if (j.done) done = j;
          else if (j.msg && onMsg) onMsg(j.msg);
        } catch {}
      }
    });
    p.stderr.on('data', (b) => (err = (err + b.toString()).slice(-2000)));
    p.on('close', () => (done ? resolve(done) : reject(new Error('ما گدرت أكتب كلام الحلقة: ' + (err.split('\n').filter(Boolean).pop() || 'خطأ بـ whisper')))));
  });
  fs.mkdirSync(CACHE(), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(res));
  return res;
}

// كلام الحلقة كلها: كل مقطع صوت بالتايملاين (مسار التعليق) → أوقات على التايملاين
async function transcribe(clips, onMsg) {
  const words = [];
  const lines = [];
  for (const c of clips) {
    const r = await transcribeClip(c, onMsg);
    const off = c.at - c.from; // ثانية بالملف → ثانية بالتايملاين
    for (const w of r.words || []) words.push({ start: +(w.start + off).toFixed(3), end: +(w.end + off).toFixed(3), text: w.text });
    for (const s of r.segments || []) lines.push({ start: +(s.start + off).toFixed(2), end: +(s.end + off).toFixed(2), text: s.text });
  }
  words.sort((a, b) => a.start - b.start);
  lines.sort((a, b) => a.start - b.start);
  return { words, lines };
}

// Claude يختار المقاطع (نص وأوقات بس، فالتوكنز قليلة)
async function pick({ lines, words = [], shots, title, count, length, duration, settings }) {
  const fmt = (s) => s.toFixed(1);
  const transcript = lines.map((l) => `[${fmt(l.start)}-${fmt(l.end)}] ${l.text}`).join('\n').slice(0, 24000);
  const system = 'You are a short-form video editor. You pick the strongest self-contained moments of a long video for vertical shorts. Output exactly one JSON object and nothing else.';
  const prompt = `Episode: "${title}" (${Math.round(duration)} seconds).
Shots (start seconds, title): ${JSON.stringify((shots || []).slice(0, 80).map((s) => [s.t, s.title]))}
Transcript with seconds:
${transcript}

Pick ${count} moments for vertical shorts, each about ${length} seconds (between ${Math.round(length * 0.6)} and ${Math.round(length * 1.4)}). Each must start at the beginning of a sentence, end at the end of a sentence, make sense alone, and open with a strong hook. Prefer surprising facts, conflict, or a clear payoff. They must not overlap.
Return {"shorts": [{"start": seconds, "end": seconds, "title": short Arabic title (at most 45 characters), "hook": the Arabic opening line as spoken, "why": one Arabic sentence on why it works}]} ordered by strength.`;
  const r = await aiquick.askJson({ system, prompt, settings, effort: 'medium' });
  const out = [];
  for (const s of r.data.shorts || []) {
    let a = Math.max(0, +s.start || 0);
    let b = Math.min(duration, +s.end || 0);
    if (!(b - a >= 5)) continue;
    // نثبّت الحدود على بداية ونهاية جمل حقيقية
    const startLine = lines.reduce((best, l) => (Math.abs(l.start - a) < Math.abs(best.start - a) ? l : best), lines[0] || { start: a });
    const endLine = lines.reduce((best, l) => (Math.abs(l.end - b) < Math.abs(best.end - b) ? l : best), lines[0] || { end: b });
    if (startLine && Math.abs(startLine.start - a) < 3) a = startLine.start;
    if (endLine && Math.abs(endLine.end - b) < 3 && endLine.end > a + 5) b = endLine.end;
    // ما نبدي بآخر كلمة من الجملة الي قبل (مثل «فيصل؟»)
    const wi = words.findIndex((w) => w.start >= a - 0.05);
    if (wi >= 0 && /[.!?؟…]$/.test(words[wi].text) && words[wi + 1] && words[wi + 1].start < b - 5) a = words[wi + 1].start;
    if (out.some((o) => a < o.end && b > o.start)) continue;
    out.push({ start: +a.toFixed(2), end: +b.toFixed(2), title: String(s.title || '').slice(0, 60), hook: String(s.hook || '').slice(0, 200), why: String(s.why || '').slice(0, 200) });
  }
  return { shorts: out, usage: r.usage };
}

// صوت المقطع من مقاطع التعليق (لو المقطع يمر على أكثر من ملف نجمعها)
async function cutAudio(clips, a, b, out) {
  const parts = [];
  for (const c of clips) {
    const s = Math.max(a, c.at);
    const e = Math.min(b, c.at + (c.to - c.from));
    if (e - s > 0.05) parts.push({ src: c.src, ss: c.from + (s - c.at), t: e - s });
  }
  if (!parts.length) throw new Error('ما لگيت صوت تعليق بهذا المقطع');
  const args = ['-y', '-v', 'error'];
  parts.forEach((p) => args.push('-ss', p.ss.toFixed(3), '-t', p.t.toFixed(3), '-i', p.src));
  const filter = parts.map((_, i) => `[${i}:a]`).join('') + `concat=n=${parts.length}:v=0:a=1[a]`;
  args.push('-filter_complex', filter, '-map', '[a]', '-ar', '48000', '-ac', '2', out);
  const r = await run('ffmpeg', args);
  if (r.code !== 0) throw new Error('ما گدرت أقص الصوت: ' + r.out.slice(-200));
  return parts.reduce((n, p) => n + p.t, 0);
}

function shortBrief({ seg, i, source, captions }) {
  return `# شورت عمودي من حلقة «${source.title}»

هذا شورت عمودي (1080×1920) مأخوذ من الحلقة الأصلية، من الثانية ${seg.start} لحد ${seg.end}.
- العنوان: ${seg.title}
- أول جملة (الخطاف): ${seg.hook}

## التعليمات (English, for Claude)
- This is vertical short #${i} cut from a longer horizontal episode. The source project is at: ${source.dir}
  Read its manifest (tinystudio.json) and the shot components in src/shots/ for the shots between ${seg.start}s and ${seg.end}s of the source, and keep the exact same visual style: characters, colors, fonts, textures and motion language. Copy what you need into this project (do not import across projects) and re-lay it out for a 1080x1920 vertical frame, with the action in the middle 60% and nothing important in the top 12% or bottom 18%.
- The voice-over is already cut for this short (public/vo). Plan shots to cover it fully, with faster cuts than the source (a new visual every 2 to 4 seconds).
- The first 1.5 seconds must grab attention: start on the most striking visual of the segment.
${captions ? '- Captions: public/captions.json has every spoken word with start and end seconds (relative to this short). Render big, bold, centered word-by-word captions in the lower third (2 to 4 words on screen, the current word highlighted), synced to these times. Do not transcribe again.' : '- No burned-in captions.'}
- End on a clear final beat (the payoff line), no outro card.
`;
}

module.exports = { transcribe, pick, cutAudio, shortBrief };
