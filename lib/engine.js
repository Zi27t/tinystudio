// محرك Remotion: تثبيت مرة وحدة بمجلد المشاريع، معاينة حية (Remotion Studio)، وتصدير MP4
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { run, stripAnsi } = require('./env');

const REMOTION_VERSION = '4.0.548';
const ENGINE_PACKAGES = [
  `remotion@${REMOTION_VERSION}`,
  `@remotion/cli@${REMOTION_VERSION}`,
  `@remotion/media-utils@${REMOTION_VERSION}`,
  `@remotion/transitions@${REMOTION_VERSION}`,
  `@remotion/shapes@${REMOTION_VERSION}`,
  `@remotion/paths@${REMOTION_VERSION}`,
  `@remotion/noise@${REMOTION_VERSION}`,
  `@remotion/layout-utils@${REMOTION_VERSION}`,
  `@remotion/google-fonts@${REMOTION_VERSION}`,
  `@remotion/player@${REMOTION_VERSION}`,
  'react@19',
  'react-dom@19',
];

let nodeCommand = null;

// نستخدم Node المثبت بالجهاز، وإذا ما موجود نشغّل Electron نفسه كـ Node
async function getNode() {
  if (nodeCommand) return nodeCommand;
  const r = await run('where', ['node']);
  if (r.code === 0) nodeCommand = { cmd: 'node', env: {} };
  else nodeCommand = { cmd: process.execPath, env: { ELECTRON_RUN_AS_NODE: '1' } };
  return nodeCommand;
}

function cliPath(root) {
  return path.join(root, 'node_modules', '@remotion', 'cli', 'remotion-cli.js');
}

function isInstalled(root) {
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(root, 'node_modules', 'remotion', 'package.json'), 'utf8'),
    );
    return (
      pkg.version === REMOTION_VERSION &&
      fs.existsSync(cliPath(root)) &&
      fs.existsSync(path.join(root, 'node_modules', '@remotion', 'player', 'package.json')) &&
      fs.existsSync(path.join(root, 'node_modules', 'esbuild', 'package.json'))
    );
  } catch {
    return false;
  }
}

async function install(root, log) {
  fs.mkdirSync(path.join(root, 'projects'), { recursive: true });
  const pkgFile = path.join(root, 'package.json');
  if (!fs.existsSync(pkgFile)) {
    fs.writeFileSync(
      pkgFile,
      JSON.stringify(
        {
          name: 'tinystudio-engine',
          private: true,
          version: '1.0.0',
          description: 'TinyStudio: محرك Remotion المشترك لكل المشاريع',
        },
        null,
        2,
      ),
    );
  }
  const npmCheck = await run('where', ['npm']);
  if (npmCheck.code !== 0) {
    log('ما لگيت npm. ثبّت Node.js من nodejs.org وبعدها أعد المحاولة.');
    return false;
  }
  log('تثبيت Remotion (أول مرة بس، ياخذ دقيقة أو دقيقتين)…');
  const r = await run(
    `npm install --no-fund --no-audit --save ${ENGINE_PACKAGES.join(' ')}`,
    [],
    { cwd: root, shell: true },
    (l) => log(stripAnsi(l)),
  );
  if (r.code !== 0) {
    log('فشل التثبيت. تأكد من الإنترنت وأعد المحاولة.');
    return false;
  }
  log('تنزيل متصفح الرندر…');
  const node = await getNode();
  const b = await run(
    node.cmd,
    [cliPath(root), 'browser', 'ensure'],
    { cwd: root, env: { ...process.env, ...node.env } },
    (l) => log(stripAnsi(l)),
  );
  if (b.code !== 0) {
    log('فشل تنزيل متصفح الرندر.');
    return false;
  }
  log('المحرك جاهز.');
  return true;
}

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  try {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
  } catch {
    try {
      child.kill();
    } catch {}
  }
}

// ---------- المعاينة الحية ----------
let studio = null; // { child, projectDir, url }

async function startStudio(root, projectDir, log) {
  if (studio && studio.projectDir === projectDir && studio.url) return studio.url;
  stopStudio();
  const node = await getNode();
  const port = 3200 + Math.floor(Math.random() * 600);
  const child = spawn(
    node.cmd,
    [cliPath(root), 'studio', 'src/index.ts', '--port', String(port), '--no-open'],
    { cwd: projectDir, env: { ...process.env, ...node.env, BROWSER: 'none' }, windowsHide: true },
  );
  studio = { child, projectDir, url: null };
  return new Promise((resolve) => {
    let done = false;
    const finish = (url) => {
      if (done) return;
      done = true;
      if (studio && studio.child === child) studio.url = url;
      resolve(url);
    };
    const onData = (buf) => {
      const s = stripAnsi(buf.toString());
      s.split(/\r?\n/).forEach((l) => l.trim() && log(l.trim()));
      const m = s.match(/http:\/\/localhost:(\d+)/);
      if (m) finish(`http://localhost:${m[1]}/Episode`);
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('close', () => finish(null));
    setTimeout(() => finish(`http://localhost:${port}/Episode`), 60000);
  });
}

function stopStudio() {
  if (studio) killTree(studio.child);
  studio = null;
}

// ---------- التصدير ----------
let renderChild = null;

async function render(root, projectDir, outFile, onProgress) {
  const node = await getNode();
  return new Promise((resolve) => {
    const child = spawn(
      node.cmd,
      [cliPath(root), 'render', 'src/index.ts', 'Episode', outFile, '--overwrite'],
      { cwd: projectDir, env: { ...process.env, ...node.env }, windowsHide: true },
    );
    renderChild = child;
    let tail = '';
    const onData = (buf) => {
      const s = stripAnsi(buf.toString());
      tail = (tail + s).slice(-4000);
      let m;
      const rendered = /Rendered\s+(\d+)\/(\d+)/g;
      while ((m = rendered.exec(s))) onProgress({ stage: 'render', done: +m[1], total: +m[2] });
      const encoded = /Encoded\s+(\d+)\/(\d+)/g;
      while ((m = encoded.exec(s))) onProgress({ stage: 'encode', done: +m[1], total: +m[2] });
      if (/Bundling/i.test(s)) onProgress({ stage: 'bundle' });
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('close', (code) => {
      renderChild = null;
      resolve({ ok: code === 0 && fs.existsSync(path.join(projectDir, outFile)), log: tail });
    });
  });
}

// رندر بأداة القناة نفسها (engine/tools/render.mjs) من مجلد القناة
async function renderChannel(channel, slug, { draft, audio }, onLine) {
  const node = await getNode();
  const args = [channel.renderTool, slug];
  if (audio) args.push(`--audio=${audio}`);
  if (draft) args.push('--draft');
  return new Promise((resolve) => {
    const child = spawn(node.cmd, args, { cwd: channel.dir, env: { ...process.env, ...node.env }, windowsHide: true });
    renderChild = child;
    let tail = '';
    const onData = (buf) => {
      const s = stripAnsi(buf.toString());
      tail = (tail + s).slice(-4000);
      s.split(/\r?\n|\r/).forEach((l) => {
        const t = l.trim();
        if (!t) return;
        const m = t.match(/(\d+)\s*\/\s*(\d+)/);
        onLine({ text: t.slice(0, 140), done: m ? +m[1] : null, total: m ? +m[2] : null });
      });
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('close', (code) => {
      renderChild = null;
      resolve({ ok: code === 0, log: tail });
    });
  });
}

function cancelRender() {
  killTree(renderChild);
  renderChild = null;
}

function shutdown() {
  stopStudio();
  cancelRender();
}

module.exports = {
  REMOTION_VERSION,
  isInstalled,
  install,
  cliPath,
  getNode,
  startStudio,
  stopStudio,
  render,
  renderChannel,
  cancelRender,
  shutdown,
};
