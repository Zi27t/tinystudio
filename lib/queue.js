// طابور التصدير: يصدّر الحلقات ورا بعض بالخلفية (حتى لو فتحت حلقة ثانية أو سدّيتها)
// كل مهمة نسخة ثابتة من المونتاج وقت إضافتها، وينبّهك ويندوز لما تخلص كل وحدة ولما يخلص الطابور
const fs = require('fs');
const path = require('path');
const exporter = require('./exporter');
const { run } = require('./env');

let jobs = [];
let seq = 0;
let running = null;
let paused = false;
let onChange = () => {};
let onJobDone = () => {};
let lastEmit = 0;

const view = (j) => ({ id: j.id, title: j.title, name: path.basename(j.out), out: j.out, label: j.label, state: j.state, percent: Math.round(j.percent || 0), eta: j.eta, seconds: j.seconds, error: j.error || '' });
function state() {
  return { jobs: jobs.map(view), running: !!running, paused };
}
function emit(force) {
  const now = Date.now();
  if (!force && now - lastEmit < 400) return;
  lastEmit = now;
  onChange(state());
}

function init({ change, done }) {
  onChange = change || onChange;
  onJobDone = done || onJobDone;
}
function add(job) {
  const j = { ...job, id: ++seq, state: 'pending', percent: 0 };
  jobs.push(j);
  emit(true);
  pump();
  return state();
}
function remove(id) {
  const j = jobs.find((x) => x.id === id);
  if (!j) return state();
  if (j.state === 'running') exporter.cancel();
  else jobs = jobs.filter((x) => x.id !== id);
  emit(true);
  return state();
}
function clearDone() {
  jobs = jobs.filter((x) => x.state === 'pending' || x.state === 'running');
  emit(true);
  return state();
}
function setPaused(v) {
  paused = !!v;
  emit(true);
  if (!paused) pump();
  return state();
}
const busy = () => !!running;

// عمودي بخلفية مضببة (للحلقات الأفقية): الفيديو بالنص وفوگه وجوّه نسخة مكبّرة ومضببة
async function verticalFit(src, out, gpu) {
  const filter = '[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=24:2,eq=brightness=-0.06[bg];[0:v]scale=1080:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,format=yuv420p';
  const venc = gpu ? ['-c:v', 'h264_nvenc', '-preset', 'p5', '-cq', '21'] : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20'];
  const r = await run('ffmpeg', ['-y', '-v', 'error', '-i', src, '-filter_complex', filter, ...venc, '-c:a', 'copy', '-movflags', '+faststart', out]);
  if (r.code !== 0 && gpu) return verticalFit(src, out, false);
  return r.code === 0;
}

// تصدير وحدة (يستخدمه الطابور والتصدير العادي)
async function exportOne(job, onProgress) {
  const vfit = job.options && job.options.vfit;
  const out = vfit ? job.out.replace(/(\.\w+)$/, '.h$1') : job.out;
  const r = await exporter.exportEdit({ target: job.target, edl: job.edl, fonts: job.fonts, mediaBase: job.mediaBase, out, options: job.options }, onProgress);
  if (r.ok && vfit) {
    onProgress && onProgress({ stage: 'mux', percent: 99 });
    const ok = await verticalFit(out, job.out, job.options.encoder !== 'cpu');
    try {
      fs.rmSync(out, { force: true });
    } catch {}
    if (!ok) return { ...r, ok: false, log: 'ما گدرت أسوي النسخة العمودية (ffmpeg)' };
  }
  return { ...r, out: job.out };
}

async function pump() {
  if (running || paused) return;
  const j = jobs.find((x) => x.state === 'pending');
  if (!j) return;
  // تصدير عادي شغال: ننتظر
  if (exporter.busy()) return void setTimeout(pump, 3000);
  running = j;
  j.state = 'running';
  emit(true);
  const r = await exportOne(j, (p) => {
    j.percent = p.percent || j.percent;
    j.eta = p.eta;
    emit();
  });
  running = null;
  j.state = r.ok ? 'done' : r.cancelled ? 'cancelled' : 'failed';
  j.seconds = r.seconds;
  j.error = r.ok ? '' : String(r.log || '').slice(-600);
  if (r.ok) j.percent = 100;
  // ما نحتاج نخلي نسخة المونتاج بالذاكرة بعد ما خلصت
  j.edl = null;
  emit(true);
  const left = jobs.filter((x) => x.state === 'pending').length;
  onJobDone(view(j), left);
  pump();
}

module.exports = { init, add, remove, clearDone, setPaused, state, busy, exportOne };
