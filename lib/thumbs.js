// صور مصغّرة للّقطات بالتايملاين (1.3)
// نافذة مخفية (بدون شاشة) تفتح نفس صفحة المعاينة، وكل لقطة: نعطيها مونتاج فيه هي بس، نقفز لفريم منها، ونصوّره.
// الصور تنحفظ بالكاش حسب «مفتاح» تحسبه الواجهة من محتوى اللقطة وتاريخ ملفاتها، فما تنعاد إلا الي تغيّرت
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'TinyStudio', 'thumbs');
const IDLE_CLOSE = 90e3;

let win = null;
let winKey = '';
let ready = null;
let lastPaint = null;
let queue = [];
let busy = false;
let gen = 0;
let idleTimer = null;
let sink = () => {};
let target = null;

const clampN = (v, a, b, d) => (Number.isFinite(+v) ? Math.max(a, Math.min(b, Math.round(+v))) : d);
const epDir = (ep) => path.join(ROOT, String(ep || 'x').replace(/[^\w.-]/g, '_').slice(0, 80));
const fileOf = (ep, key) => path.join(epDir(ep), `${key}.jpg`);

// req: { url, w, h, epKey, items: [{ key, edl, frame }] }
function request(req, cb) {
  sink = cb || (() => {});
  gen++;
  queue = [];
  const url = String(req.url || '');
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(url)) return;
  target = { url, w: clampN(req.w, 64, 640, 320), h: clampN(req.h, 64, 640, 180), ep: String(req.epKey || 'x'), ver: clampN(req.ver, 0, 1e9, 0) };
  for (const it of (req.items || []).slice(0, 300)) {
    const key = String((it && it.key) || '').replace(/[^\w-]/g, '').slice(0, 80);
    if (!key || !it.edl) continue;
    const file = fileOf(target.ep, key);
    if (fs.existsSync(file)) {
      sink({ key, path: file });
      continue;
    }
    queue.push({ key, edl: it.edl, frame: clampN(it.frame, 0, 1e7, 0), file });
  }
  if (queue.length) pump(gen);
}

function cancel() {
  gen++;
  queue = [];
}

async function ensureWin() {
  // رقم البناء: إذا الكود تغيّر نعيد تحميل الصفحة المخفية حتى تاخذ الكود الجديد
  const key = `${target.url}|${target.w}x${target.h}|${target.ver}`;
  if (win && !win.isDestroyed() && winKey === key) return ready;
  close();
  winKey = key;
  win = new BrowserWindow({
    show: false,
    width: target.w,
    height: target.h,
    useContentSize: true,
    frame: false,
    skipTaskbar: true,
    focusable: false,
    webPreferences: { offscreen: true, backgroundThrottling: false, contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: !app.isPackaged },
  });
  const wc = win.webContents;
  wc.setAudioMuted(true);
  wc.setFrameRate(20);
  wc.on('paint', (_e, _dirty, image) => (lastPaint = image));
  // ما نسمح بفتح نوافذ أو روابط من الصفحة المخفية
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  ready = (async () => {
    try {
      await win.loadURL(`${target.url}?thumbs=1`);
      return await wc.executeJavaScript('new Promise((r) => { const t0 = Date.now(); const tick = () => (window.__tsReady || Date.now() - t0 > 15000 ? r(!!window.__tsReady) : setTimeout(tick, 50)); tick(); })');
    } catch {
      return false;
    }
  })();
  return ready;
}

const RENDER_JS = (edl, frame) => `(async () => {
  const W = window;
  W.postMessage({ src: 'ts-host', cmd: 'mute', muted: true }, '*');
  W.postMessage({ src: 'ts-host', cmd: 'edl', edl: ${JSON.stringify(edl)} }, '*');
  await new Promise((r) => setTimeout(r, 40));
  W.postMessage({ src: 'ts-host', cmd: 'seek', frame: ${frame} }, '*');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let t = Date.now();
  while (W.__tsFrame !== ${frame} && Date.now() - t < 2000) await sleep(20);
  try { await document.fonts.ready; } catch (e) {}
  t = Date.now();
  const loading = () => [...document.images].some((i) => !i.complete) || [...document.querySelectorAll('video')].some((v) => v.readyState < 2);
  while (loading() && Date.now() - t < 2500) await sleep(40);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  await sleep(80);
  return true;
})()`;

async function pump(g) {
  if (busy) return;
  busy = true;
  clearTimeout(idleTimer);
  try {
    while (queue.length && g === gen) {
      const job = queue.shift();
      if (fs.existsSync(job.file)) {
        sink({ key: job.key, path: job.file });
        continue;
      }
      const ok = await ensureWin();
      if (!ok || g !== gen || !win || win.isDestroyed()) break;
      try {
        lastPaint = null;
        await win.webContents.executeJavaScript(RENDER_JS(job.edl, job.frame));
        if (g !== gen) break;
        let img = await win.webContents.capturePage();
        if ((!img || img.isEmpty()) && lastPaint) img = lastPaint;
        if (!img || img.isEmpty()) continue;
        const sz = img.getSize();
        if (sz.height > 140) img = img.resize({ height: 140, quality: 'good' });
        fs.mkdirSync(path.dirname(job.file), { recursive: true });
        fs.writeFileSync(job.file, img.toJPEG(80));
        sink({ key: job.key, path: job.file });
      } catch {}
    }
  } finally {
    busy = false;
    if (queue.length && g !== gen) pump(gen);
    else {
      idleTimer = setTimeout(close, IDLE_CLOSE);
      prune();
    }
  }
}

// نخلي آخر 600 صورة لكل حلقة
function prune() {
  if (!target) return;
  try {
    const d = epDir(target.ep);
    const list = fs
      .readdirSync(d)
      .filter((n) => n.endsWith('.jpg'))
      .map((n) => ({ n, t: fs.statSync(path.join(d, n)).mtimeMs }))
      .sort((a, b) => a.t - b.t);
    for (const x of list.slice(0, Math.max(0, list.length - 600))) fs.rmSync(path.join(d, x.n), { force: true });
  } catch {}
}

function close() {
  clearTimeout(idleTimer);
  cancel();
  if (win && !win.isDestroyed()) {
    try {
      win.destroy();
    } catch {}
  }
  win = null;
  winKey = '';
  ready = null;
  lastPaint = null;
}

module.exports = { request, cancel, close };
