// محرك تصدير TinyStudio 0.4 (عملية Node منفصلة، يطبع التقدم كأسطر JSON)
// - H.264/H.265: أجزاء ~5 ثواني، كل جزء إله بصمة من محتواه ويترندر بس إذا تغيّر (كاش)
//   الترميز بكرت NVIDIA (NVENC) أو بالمعالج (x264/x265)، والدمج بنسخ مباشر بدون إعادة ترميز
// - الصوت يتمزج بـ ffmpeg مباشرة من edit.json (القص، السرعة، المستوى، التلاشي)
// - ProRes / WebM / GIF عن طريق renderMedia، وMP3 / WAV صوت بس، وPNG للفريم الحالي
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { createRequire } from 'module';

const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const req = createRequire(path.join(cfg.engineDir, 'package.json'));
const tagger = createRequire(import.meta.url)('./tagger.js');
const say = (o) => console.log(JSON.stringify({ t: Date.now(), ...o }));
const sha = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 24);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FFMPEG = cfg.ffmpeg || 'ffmpeg';

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { windowsHide: true, ...opts });
    let err = '';
    p.stderr && p.stderr.on('data', (d) => (err = (err + d).slice(-4000)));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${path.basename(cmd)} ${code}: ${err}`))));
  });
}

// ---------- الصوت ----------
function atempo(s) {
  const out = [];
  while (s > 2) (out.push('atempo=2'), (s /= 2));
  while (s < 0.5) (out.push('atempo=0.5'), (s /= 0.5));
  if (Math.abs(s - 1) > 1e-3) out.push(`atempo=${s.toFixed(4)}`);
  return out;
}
function audioItems(edl, fps, r0, r1) {
  const solo = (edl.tracks || []).some((t) => t.kind === 'audio' && t.solo);
  const muted = new Set((edl.tracks || []).filter((t) => t.muted || (t.kind === 'video' && t.hidden) || (solo && t.kind === 'audio' && !t.solo)).map((t) => t.id));
  const tvol = Object.fromEntries((edl.tracks || []).map((t) => [t.id, t.vol || 0]));
  const items = [];
  for (const c of edl.clips || []) {
    const isAudio = c.type === 'audio';
    if (!c.src || c.disabled || !(isAudio || (c.type === 'video' && !c.mute)) || muted.has(c.track)) continue;
    const s = Math.max(c.start, r0);
    const e = Math.min(c.start + c.dur, r1 + 1);
    if (e <= s) continue;
    const sp = c.speed || 1;
    items.push({
      src: c.src,
      ss: Math.max(0, ((c.in || 0) + (s - c.start) * sp) / fps),
      len: ((e - s) * sp) / fps,
      delay: Math.round(((s - r0) / fps) * 1000),
      L0: (s - c.start) / fps,
      D: c.dur / fps,
      fi: (c.fadeIn || 0) / fps,
      fo: (c.fadeOut || 0) / fps,
      g: Math.pow(10, ((c.volume || 0) + (tvol[c.track] || 0)) / 20),
      tg: Math.pow(10, (tvol[c.track] || 0) / 20),
      vk: c.kf && c.kf.volume && c.kf.volume.length ? c.kf.volume.map((k) => ({ t: k.f / fps, v: k.v })) : null,
      sp,
    });
  }
  return items;
}
function volumeKeys(it) {
  if (!it.vk) return [];
  const k = it.vk;
  const g = (db) => Math.pow(10, db / 20).toFixed(5);
  const T = (x) => (x - it.L0).toFixed(4);
  const out = [`volume=${g(k[0].v)}:enable='lt(t,${T(k[0].t)})'`];
  for (let i = 1; i < k.length; i++) {
    const a = k[i - 1];
    const b = k[i];
    const span = Math.max(1e-3, b.t - a.t);
    out.push(`volume=eval=frame:enable='between(t,${T(a.t)},${T(b.t)})':volume='pow(10,(${a.v}+(${b.v - a.v})*((t-(${T(a.t)}))/${span.toFixed(4)}))/20)'`);
  }
  out.push(`volume=${g(k[k.length - 1].v)}:enable='gt(t,${T(k[k.length - 1].t)})'`);
  return out;
}
async function mixAudio(edl, fps, r0, r1, out, codecArgs, work) {
  const items = audioItems(edl, fps, r0, r1);
  const total = (r1 - r0 + 1) / fps;
  const args = ['-y', '-loglevel', 'error'];
  if (!items.length) {
    args.push('-f', 'lavfi', '-t', total.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo', ...codecArgs, out);
    return run(FFMPEG, args);
  }
  const lines = [];
  items.forEach((it, i) => {
    args.push('-ss', it.ss.toFixed(4), '-t', it.len.toFixed(4), '-i', it.src);
    const vol = [`${it.g.toFixed(4)}`];
    if (it.fi > 0) vol.push(`min(1,(t+${it.L0.toFixed(4)})/${it.fi.toFixed(4)})`);
    if (it.fo > 0) vol.push(`min(1,(${it.D.toFixed(4)}-(t+${it.L0.toFixed(4)}))/${it.fo.toFixed(4)})`);
    if (it.vk) vol[0] = it.tg.toFixed(4);
    const chain = [`aresample=48000`, `aformat=channel_layouts=stereo`, ...atempo(it.sp), `volume=eval=frame:volume='max(0,${vol.join('*')})'`, ...volumeKeys(it), `adelay=delays=${it.delay}:all=1`];
    lines.push(`[${i}:a]${chain.join(',')}[a${i}];`);
  });
  lines.push(`${items.map((_, i) => `[a${i}]`).join('')}amix=inputs=${items.length}:normalize=0:duration=longest,apad,atrim=0:${total.toFixed(4)}[mix]`);
  const script = path.join(work, 'audio-graph.txt');
  fs.writeFileSync(script, lines.join('\n'));
  args.push('-/filter_complex', script, '-map', '[mix]', ...codecArgs, out);
  return run(FFMPEG, args);
}

// ---------- بصمة الجزء ----------
function sliceSig(edl, s, e, margin) {
  const lo = s - margin;
  const hi = e + margin;
  const clips = (edl.clips || []).filter((c) => c.type !== 'audio' && c.start < hi && c.start + c.dur > lo).sort((a, b) => (a.id < b.id ? -1 : 1));
  const ids = new Set(clips.map((c) => c.id));
  const refs = new Set(clips.filter((c) => c.type === 'shot').map((c) => c.ref));
  const elements = {};
  for (const r of refs) if (edl.elements && edl.elements[r]) elements[r] = edl.elements[r];
  if (edl.elements && edl.elements['*'] && refs.size) elements['*'] = edl.elements['*'];
  return JSON.stringify({
    clips,
    transitions: (edl.transitions || []).filter((t) => ids.has(t.a) || ids.has(t.b)),
    elements,
    tracks: (edl.tracks || []).filter((t) => t.kind === 'video').map((t) => [t.id, !!t.hidden]),
    bg: edl.background || '',
    wh: [edl.width, edl.height],
  });
}

try {
  const t0 = Date.now();
  const work = cfg.work;
  fs.mkdirSync(work, { recursive: true });
  fs.mkdirSync(path.dirname(cfg.out), { recursive: true });
  const { bundle } = req('@remotion/bundler');
  const { renderMedia, renderFrames, renderStill, selectComposition, openBrowser } = req('@remotion/renderer');

  say({ stage: 'bundle', progress: 0 });
  const serveUrl = await bundle({
    entryPoint: cfg.entry,
    publicDir: cfg.publicDir,
    onProgress: (p) => say({ stage: 'bundle', progress: p / 100 }),
    webpackOverride: (c) => tagger.webpackPatch(c, { runtimeFile: cfg.runtimeFile, engineDir: cfg.engineDir, loaderFile: cfg.loaderFile }),
  });
  const bundleHash = sha(
    fs
      .readdirSync(serveUrl)
      .filter((n) => n.endsWith('.js'))
      .sort()
      .map((n) => fs.readFileSync(path.join(serveUrl, n)))
      .join(''),
  );
  const inputProps = { edl: cfg.edl, mediaBase: cfg.mediaBase, fonts: cfg.fonts || [] };
  // متصفح واحد لكل التصدير (بدل ما ينفتح من جديد لكل جزء)
  const chromiumOptions = cfg.gl ? { gl: cfg.gl } : {};
  const browser = await openBrowser('chrome', { chromiumOptions });
  const shared = { puppeteerInstance: browser, chromiumOptions };
  const composition = await selectComposition({ serveUrl, id: 'TinyEdit', inputProps, ...shared });
  const fps = composition.fps;
  const last = composition.durationInFrames - 1;
  const r0 = Math.max(0, Math.min(last, cfg.range ? cfg.range[0] : 0));
  const r1 = Math.max(r0, Math.min(last, cfg.range ? cfg.range[1] : last));
  const n = Math.max(1, cfg.everyNth || 1);
  const conc = Math.max(1, Math.min(os.cpus().length, cfg.concurrency || os.cpus().length));
  const fmt = cfg.format;
  const crf = cfg.crf || 19;

  // صورة
  if (fmt === 'png' || fmt === 'jpeg') {
    const frames = Array.isArray(cfg.frames) && cfg.frames.length ? cfg.frames : null;
    const list = frames || [cfg.frame || r0];
    say({ stage: 'render', done: 0, total: list.length });
    for (let i = 0; i < list.length; i++) {
      const output = frames ? cfg.out.replace(/(\.\w+)$/, `-${i + 1}$1`) : cfg.out;
      await renderStill({ ...shared, composition, serveUrl, inputProps, output, frame: Math.max(0, Math.min(last, Math.round(list[i]))), imageFormat: fmt, scale: cfg.scale || 1, ...(fmt === 'jpeg' ? { jpegQuality: 95 } : {}) });
      say({ stage: 'render', done: i + 1, total: list.length });
    }
    say({ stage: 'done', out: cfg.out, seconds: (Date.now() - t0) / 1000, rendered: list.length, cached: 0 });
    await browser.close({ silent: true }).catch(() => {});
    process.exit(0);
  }
  // صوت بس
  if (fmt === 'mp3' || fmt === 'wav' || fmt === 'aac') {
    say({ stage: 'audio' });
    const codec = fmt === 'mp3' ? ['-c:a', 'libmp3lame', '-b:a', cfg.audioBitrate || '320k'] : fmt === 'wav' ? ['-c:a', 'pcm_s16le'] : ['-c:a', 'aac', '-b:a', cfg.audioBitrate || '256k'];
    await mixAudio(cfg.edl, fps, r0, r1, cfg.out, codec, work);
    say({ stage: 'done', out: cfg.out, seconds: (Date.now() - t0) / 1000, rendered: 0, cached: 0 });
    await browser.close({ silent: true }).catch(() => {});
    process.exit(0);
  }
  // صيغ مباشرة
  if (!['h264', 'h265'].includes(fmt)) {
    const total = Math.floor((r1 - r0) / n) + 1;
    say({ stage: 'render', done: 0, total });
    await renderMedia({
      ...shared,
      composition,
      serveUrl,
      inputProps,
      codec: fmt,
      outputLocation: cfg.out,
      frameRange: [r0, r1],
      everyNthFrame: fmt === 'gif' ? Math.max(n, 2) : n,
      scale: cfg.scale || 1,
      crf: fmt === 'vp9' ? Math.min(63, crf + 12) : undefined,
      proResProfile: fmt === 'prores' ? cfg.proRes || 'hq' : undefined,
      muted: !cfg.audio || fmt === 'gif',
      concurrency: conc,
      timeoutInMilliseconds: 180000,
      onProgress: ({ renderedFrames, encodedFrames, stitchStage }) => say({ stage: stitchStage === 'muxing' ? 'mux' : 'render', done: renderedFrames, encoded: encodedFrames, total }),
    });
    say({ stage: 'done', out: cfg.out, seconds: (Date.now() - t0) / 1000, rendered: total, cached: 0 });
    await browser.close({ silent: true }).catch(() => {});
    process.exit(0);
  }

  // ---------- H.264 / H.265 بأجزاء ----------
  const gpu = cfg.encoder === 'gpu';
  const CH = Math.max(n, Math.round((fps * 8) / n) * n);
  const chunks = [];
  for (let s = r0; s <= r1; s += CH) chunks.push([s, Math.min(s + CH - 1, r1)]);
  const settings = { fmt, gpu, scale: cfg.scale || 1, n, crf, preset: cfg.preset || 'veryfast', w: composition.width, h: composition.height, fps };
  const cacheDir = cfg.cacheDir;
  fs.mkdirSync(cacheDir, { recursive: true });
  const plan = chunks.map(([s, e]) => {
    const key = sha(JSON.stringify({ v: 4, bundleHash, settings, s, e, sig: sliceSig(cfg.edl, s, e, fps * 3) }));
    const file = path.join(cacheDir, `${key}.mp4`);
    const cached = cfg.useCache !== false && fs.existsSync(file) && fs.statSync(file).size > 1000;
    return { s, e, file, cached, frames: Math.floor((e - s) / n) + 1 };
  });
  const total = plan.filter((p) => !p.cached).reduce((a, p) => a + p.frames, 0);
  say({ stage: 'chunks', chunks: plan.length, cached: plan.filter((p) => p.cached).length, total });
  let done = 0;
  let chunkIndex = 0;
  for (const p of plan) {
    chunkIndex++;
    if (p.cached) continue;
    const tmp = path.join(work, `chunk-${process.pid}-${chunkIndex}.mp4`);
    const base = done;
    say({ stage: 'render', done, total, chunk: chunkIndex, chunks: plan.length });
    if (!gpu) {
      await renderMedia({
        ...shared,
        composition,
        serveUrl,
        inputProps,
        codec: fmt,
        outputLocation: tmp,
        frameRange: [p.s, p.e],
        everyNthFrame: n,
        scale: cfg.scale || 1,
        crf,
        x264Preset: fmt === 'h264' ? cfg.preset || 'veryfast' : undefined,
        muted: true,
        enforceAudioTrack: false,
        imageFormat: 'jpeg',
        jpegQuality: 92,
        concurrency: conc,
        timeoutInMilliseconds: 180000,
        onProgress: ({ renderedFrames }) => say({ stage: 'render', done: base + renderedFrames, total, chunk: chunkIndex, chunks: plan.length }),
      });
    } else {
      const frames = [];
      for (let f = p.s; f <= p.e; f += n) frames.push(f);
      const ff = spawn(
        FFMPEG,
        [
          '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps / n), '-c:v', 'mjpeg', '-i', 'pipe:0',
          '-c:v', fmt === 'h265' ? 'hevc_nvenc' : 'h264_nvenc', '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-cq', String(crf + 1), '-b:v', '0',
          '-pix_fmt', 'yuv420p', '-g', String(Math.round((fps / n) * 2)), ...(fmt === 'h265' ? ['-tag:v', 'hvc1'] : []), '-an', tmp,
        ],
        { windowsHide: true },
      );
      let ffErr = '';
      ff.stderr.on('data', (d) => (ffErr = (ffErr + d).slice(-3000)));
      const ffDone = new Promise((resolve, reject) => ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error('ffmpeg nvenc: ' + ffErr)))));
      const pending = new Map();
      let next = 0;
      let writing = false;
      const pump = () => {
        if (writing) return;
        writing = true;
        (async () => {
          while (next < frames.length && pending.has(frames[next])) {
            const buf = pending.get(frames[next]);
            pending.delete(frames[next]);
            next++;
            if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
          }
          writing = false;
          if (next < frames.length && pending.has(frames[next])) pump();
        })();
      };
      let got = 0;
      await renderFrames({
        ...shared,
        composition,
        serveUrl,
        inputProps,
        frameRange: [p.s, p.e],
        everyNthFrame: n,
        imageFormat: 'jpeg',
        jpegQuality: 92,
        scale: cfg.scale || 1,
        concurrency: conc,
        outputDir: null,
        timeoutInMilliseconds: 180000,
        onStart: () => {},
        onFrameUpdate: () => {},
        onFrameBuffer: (buf, frame) => {
          pending.set(frame, buf);
          got++;
          if (got % 6 === 0 || got === frames.length) say({ stage: 'render', done: base + got, total, chunk: chunkIndex, chunks: plan.length });
          pump();
        },
      });
      while (next < frames.length) await sleep(15);
      ff.stdin.end();
      await ffDone;
    }
    fs.renameSync(tmp, p.file);
    done = base + p.frames;
  }
  // دمج
  say({ stage: 'mux', done: total, total });
  const list = path.join(work, 'concat.txt');
  fs.writeFileSync(list, plan.map((p) => `file '${p.file.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'));
  const video = path.join(work, `video-${process.pid}.mp4`);
  await run(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', video]);
  if (cfg.audio !== false) {
    say({ stage: 'audio', done: total, total });
    const audio = path.join(work, `audio-${process.pid}.m4a`);
    await mixAudio(cfg.edl, fps, r0, r1, audio, ['-c:a', 'aac', '-b:a', cfg.audioBitrate || '256k'], work);
    say({ stage: 'mux', done: total, total });
    await run(FFMPEG, ['-y', '-loglevel', 'error', '-i', video, '-i', audio, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', '-shortest', '-movflags', '+faststart', cfg.out]);
    fs.rmSync(audio, { force: true });
  } else {
    await run(FFMPEG, ['-y', '-loglevel', 'error', '-i', video, '-c', 'copy', '-movflags', '+faststart', cfg.out]);
  }
  fs.rmSync(video, { force: true });
  say({ stage: 'done', out: cfg.out, seconds: (Date.now() - t0) / 1000, rendered: total, cached: plan.filter((p) => p.cached).length, chunks: plan.length });
  await browser.close({ silent: true }).catch(() => {});
    process.exit(0);
} catch (e) {
  say({ stage: 'error', message: String((e && e.stack) || e).slice(0, 2500) });
  process.exit(1);
}
