// الصوت: مدة الملفات وموجة الصوت للتايملاين (بـ ffmpeg محلياً، بدون توكنز) مع كاش
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { run } = require('./env');

const PEAKS_PER_SEC = 50;
const cacheDir = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'TinyStudio', 'peaks');

let hasFfmpeg = null;
async function ffmpegReady() {
  if (hasFfmpeg === null) hasFfmpeg = (await run('where', ['ffmpeg'])).code === 0;
  return hasFfmpeg;
}

async function duration(file) {
  const r = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  const d = parseFloat(r.out);
  return Number.isFinite(d) ? d : 0;
}

function key(file) {
  const st = fs.statSync(file);
  return crypto.createHash('sha1').update(`${file}|${st.size}|${st.mtimeMs}|${PEAKS_PER_SEC}`).digest('hex').slice(0, 20);
}

// قمة الصوت لكل 1/50 ثانية، قيم من 0 إلى 255
async function peaks(file) {
  if (!(await ffmpegReady())) return null;
  let k;
  try {
    k = key(file);
  } catch {
    return null;
  }
  const cached = path.join(cacheDir, k + '.bin');
  if (fs.existsSync(cached)) return fs.readFileSync(cached);
  const rate = 8000;
  const per = rate / PEAKS_PER_SEC;
  return new Promise((resolve) => {
    const out = [];
    let carry = Buffer.alloc(0);
    let count = 0;
    let max = 0;
    const child = spawn('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(rate), '-f', 's16le', '-'], { windowsHide: true });
    child.stdout.on('data', (buf) => {
      const b = carry.length ? Buffer.concat([carry, buf]) : buf;
      const n = b.length - (b.length % 2);
      for (let i = 0; i < n; i += 2) {
        const v = Math.abs(b.readInt16LE(i));
        if (v > max) max = v;
        if (++count >= per) {
          out.push(Math.min(255, Math.round((max / 32768) * 255 * 1.4)));
          count = 0;
          max = 0;
        }
      }
      carry = b.subarray(n);
    });
    child.on('error', () => resolve(null));
    child.on('close', () => {
      const res = Buffer.from(out);
      try {
        fs.mkdirSync(cacheDir, { recursive: true });
        fs.writeFileSync(cached, res);
      } catch {}
      resolve(res);
    });
  });
}

// موجة متصلة لعدة ملفات بالترتيب (فويس مقسوم لأجزاء)
async function concatPeaks(files) {
  const parts = [];
  for (const f of files) {
    const p = await peaks(f);
    if (p) parts.push(p);
  }
  return parts.length ? Buffer.concat(parts) : null;
}

// هل كرت الشاشة يدعم ترميز NVIDIA (NVENC)؟ نجرّب ترميز فريم وحد
let gpuCache = null;
async function gpuEncoders() {
  if (gpuCache) return gpuCache;
  const out = { h264: false, h265: false };
  if (await ffmpegReady()) {
    for (const [k, enc] of [['h264', 'h264_nvenc'], ['h265', 'hevc_nvenc']]) {
      const r = await run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=256x256:r=30', '-frames:v', '2', '-c:v', enc, '-f', 'null', '-']);
      out[k] = r.code === 0;
    }
  }
  gpuCache = out;
  return out;
}

module.exports = { duration, peaks, concatPeaks, gpuEncoders, PEAKS_PER_SEC };
