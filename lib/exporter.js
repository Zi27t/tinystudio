// تصدير المونتاج: يجهّز مدخل TinyEdit، يشغّل render-edit.mjs، ويحسب النسبة والوقت الباقي والسرعة
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { writeWork, RENDER_ENTRY } = require('./editcomp');
const engine = require('./engine');

let child = null;
let cancelled = false;
const ROOT = () => path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'TinyStudio');

// وزن كل مرحلة من النسبة الكلية
const W = { bundle: [0, 8], chunks: [8, 8], render: [8, 92], audio: [92, 96], mux: [96, 100], done: [100, 100] };

async function exportEdit(opts, onProgress) {
  const { target, edl, fonts, mediaBase, out, options = {} } = opts;
  cancelled = false;
  const key = (target.kind === 'film' ? `film-${target.slug}` : `project-${path.basename(target.projectDir)}`).replace(/[^\w.-]/g, '_');
  const work = path.join(ROOT(), 'render', key);
  writeWork(work, target);
  const entry = path.join(work, 'entry.tsx');
  fs.writeFileSync(entry, RENDER_ENTRY);
  const cfgFile = path.join(work, 'job.json');
  fs.writeFileSync(
    cfgFile,
    JSON.stringify({
      engineDir: target.engineDir,
      entry,
      work,
      runtimeFile: path.join(work, 'tsjsx.js'),
      loaderFile: require('./env').extFile('tag-loader.cjs'),
      publicDir: target.kind === 'film' ? path.join(target.engineDir, 'public') : path.join(target.projectDir, 'public'),
      cacheDir: path.join(ROOT(), 'cache', key),
      edl,
      fonts,
      mediaBase,
      out,
      format: options.format || 'h264',
      encoder: options.encoder || 'gpu',
      scale: options.scale || 1,
      everyNth: options.everyNth || 1,
      crf: options.crf || 19,
      preset: options.preset || 'veryfast',
      concurrency: options.concurrency || os.cpus().length,
      range: options.range || null,
      frame: options.frame || 0,
      frames: options.frames || null,
      audio: options.audio !== false,
      audioBitrate: options.audioBitrate || '256k',
      useCache: options.useCache !== false,
      proRes: options.proRes || 'hq',
      gl: options.gl === undefined ? 'angle' : options.gl,
    }),
  );
  const node = await engine.getNode();
  const fps = edl.fps || 30;
  const st = { start: Date.now(), stage: 'bundle', done: 0, total: 0, chunks: 0, cached: 0, samples: [], percent: 0 };
  const emit = (extra = {}) => {
    const now = Date.now();
    let speed = 0;
    if (st.samples.length > 1) {
      const a = st.samples[0];
      const b = st.samples[st.samples.length - 1];
      speed = b.t > a.t ? ((b.done - a.done) * 1000) / (b.t - a.t) : 0;
    }
    let eta = null;
    if (st.stage === 'render' && speed > 0) eta = (st.total - st.done) / speed + 4;
    else if (st.stage === 'audio' || st.stage === 'mux') eta = 3;
    const [lo, hi] = W[st.stage] || [0, 100];
    let percent = lo;
    if (st.stage === 'render' && st.total) percent = lo + (hi - lo) * Math.min(1, st.done / st.total);
    else if (st.stage === 'bundle') percent = lo + (hi - lo) * (st.bundle || 0);
    st.percent = Math.max(st.percent, percent);
    onProgress({
      stage: st.stage,
      percent: Math.round(st.percent * 10) / 10,
      done: st.done,
      total: st.total,
      speed: Math.round(speed * 10) / 10,
      realtime: speed ? Math.round((speed / fps) * 100) / 100 : 0,
      eta: eta == null ? null : Math.round(eta),
      elapsed: Math.round((now - st.start) / 1000),
      chunks: st.chunks,
      cached: st.cached,
      chunk: st.chunk || 0,
      ...extra,
    });
  };
  return new Promise((resolve) => {
    child = spawn(node.cmd, [require('./env').extFile('render-edit.mjs'), cfgFile], { cwd: target.engineDir, env: { ...process.env, ...node.env }, windowsHide: true });
    let tail = '';
    let buf = '';
    let last = null;
    child.stdout.on('data', (b) => {
      const s = b.toString();
      tail = (tail + s).slice(-6000);
      buf += s;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const l of lines) {
        let j;
        try {
          j = JSON.parse(l);
        } catch {
          continue;
        }
        last = j;
        if (j.stage === 'bundle') st.bundle = j.progress || 0;
        if (j.stage === 'chunks') Object.assign(st, { chunks: j.chunks, cached: j.cached, total: j.total });
        if (j.total != null) st.total = j.total;
        if (j.done != null) st.done = j.done;
        if (j.chunk) st.chunk = j.chunk;
        if (j.stage !== 'chunks' && j.stage !== 'error') st.stage = j.stage;
        if (j.stage === 'render') {
          st.samples.push({ t: j.t || Date.now(), done: st.done });
          while (st.samples.length > 2 && st.samples[st.samples.length - 1].t - st.samples[0].t > 6000) st.samples.shift();
        }
        if (j.stage === 'done') emit({ out: j.out, seconds: j.seconds });
        else if (j.stage !== 'error') emit();
      }
    });
    child.stderr.on('data', (b) => (tail = (tail + b.toString()).slice(-6000)));
    child.on('close', (code) => {
      child = null;
      const ok = code === 0 && fs.existsSync(options.frames ? out.replace(/(\.\w+)$/, '-1$1') : out);
      resolve({ ok, cancelled: !ok && cancelled, out, seconds: (Date.now() - st.start) / 1000, cached: st.cached, chunks: st.chunks, log: ok ? '' : last && last.stage === 'error' ? last.message : tail });
    });
  });
}

function cancel() {
  if (!child) return false;
  cancelled = true;
  try {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  } catch {}
  return true;
}

module.exports = { exportEdit, cancel, busy: () => !!child };
