// المشغّل الخاص: يبني كود الحلقة بـ esbuild (ثواني) ويعرض طبقة المونتاج (edit.json) فوقه بـ @remotion/player
// التعديلات توصل للمشغّل برسالة postMessage وتظهر فوراً بدون إعادة بناء
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { writeWork } = require('./editcomp');
const tagger = require('./tagger');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.flac': 'audio/flac',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
};

const HOST_TSX = `
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Player} from '@remotion/player';
import {KeyCtx, ShotCtx} from './tsjsx';

// ---- اختيار العناصر من شجرة React (بدون أي تعديل على كود القناة) ----
const fiberOf = (n: any) => { if (!n) return null; for (const k in n) if (k.startsWith('__reactFiber$')) return n[k]; return null; };
const isProv = (f: any, ctx: any) => !!(f && f.type && (f.type === ctx || f.type === ctx.Provider || f.type._context === ctx));
// مستطيل العنصر مثل ما يبين فعلاً: يحترم clip-path (مثل الوجه داخل الدائرة) وما يحسب عناصر defs
type Box = {L: number; T: number; R: number; B: number};
const SKIP_SVG = new Set(['defs', 'clippath', 'mask', 'lineargradient', 'radialgradient', 'pattern', 'filter', 'symbol', 'marker', 'title', 'desc', 'style', 'script', 'metadata']);
const isSvg = (el: any) => typeof SVGElement !== 'undefined' && el instanceof SVGElement;
const boxOf = (r: any): Box | null => (r && (r.width || r.height) ? {L: r.left, T: r.top, R: r.right, B: r.bottom} : null);
const uni = (a: Box | null, b: Box | null): Box | null => (!a ? b : !b ? a : {L: Math.min(a.L, b.L), T: Math.min(a.T, b.T), R: Math.max(a.R, b.R), B: Math.max(a.B, b.B)});
const cut = (a: Box | null, b: Box | null): Box | null => {
  if (!a || !b) return a;
  const r = {L: Math.max(a.L, b.L), T: Math.max(a.T, b.T), R: Math.min(a.R, b.R), B: Math.min(a.B, b.B)};
  return r.R > r.L && r.B > r.T ? r : null;
};
function clipBox(el: any): Box | null {
  const v = el.getAttribute && el.getAttribute('clip-path');
  if (!v || v.indexOf('#') < 0) return null;
  const id = v.slice(v.indexOf('#') + 1).split(')')[0].replace(/["']/g, '');
  const cp: any = document.getElementById(id);
  if (!cp || !el.parentNode || cp.getAttribute('clipPathUnits') === 'objectBoundingBox') return null;
  // نسخة مخفية من شكل القص بنفس إحداثيات العنصر، تنقاس وتنشال فوراً (getScreenCTM ما يحسب تكبير المشغّل)
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  const tr = el.getAttribute('transform');
  if (tr) g.setAttribute('transform', tr);
  g.setAttribute('opacity', '0');
  for (const c of Array.from(cp.children) as any[]) {
    const k = c.cloneNode(true);
    k.removeAttribute('id');
    g.appendChild(k);
  }
  let out: Box | null = null;
  try {
    el.parentNode.insertBefore(g, el);
    out = boxOf(g.getBoundingClientRect());
  } catch {}
  g.remove();
  return out;
}
function domBox(el: any, depth = 0): Box | null {
  const tag = String(el.tagName || '').toLowerCase();
  if (SKIP_SVG.has(tag)) return null;
  let b: Box | null;
  if (isSvg(el) && (tag === 'g' || tag === 'svg' || tag === 'a' || tag === 'switch') && el.children.length && depth < 40) {
    b = null;
    for (const c of Array.from(el.children)) b = uni(b, domBox(c, depth + 1));
    if (tag === 'svg') b = cut(b, boxOf(el.getBoundingClientRect()));
  } else b = boxOf(el.getBoundingClientRect());
  const cb = isSvg(el) ? clipBox(el) : null;
  return cb ? cut(b, cb) : b;
}
// قص الآباء (clip-path ونافذة svg) لحد بداية الـ svg
function parentClip(el: any): Box | null {
  let out: Box | null = null;
  let p = el.parentElement;
  while (p && isSvg(p)) {
    const cb = clipBox(p);
    if (cb) out = out ? cut(out, cb) || {L: 0, T: 0, R: 0, B: 0} : cb;
    if (String(p.tagName).toLowerCase() === 'svg') {
      const sb = boxOf(p.getBoundingClientRect());
      if (sb) out = out ? cut(out, sb) || {L: 0, T: 0, R: 0, B: 0} : sb;
    }
    p = p.parentElement;
  }
  return out;
}
function hostRect(f: any) {
  let acc: Box | null = null;
  const stack = [f.child];
  while (stack.length) {
    const x = stack.pop();
    if (!x) continue;
    if (x.sibling) stack.push(x.sibling);
    if (x.tag === 5 && x.stateNode && x.stateNode.getBoundingClientRect) {
      let b = domBox(x.stateNode);
      const pc = b && isSvg(x.stateNode) ? parentClip(x.stateNode) : null;
      if (pc) b = cut(b, pc);
      acc = uni(acc, b);
      continue;
    }
    if (x.child) stack.push(x.child);
  }
  return acc ? {x: acc.L, y: acc.T, w: acc.R - acc.L, h: acc.B - acc.T} : null;
}
const seenOf = (ref: string) => (((window as any).__tsSeen || {})[ref] || []);
// كل نسخة من اللقطة (ShotScope) عندها قائمة العناصر الخاصة بيها، فناخذ القيم من نفس النسخة الظاهرة
function infoFor(ref: string, key: string, seen?: any[]) {
  const base = key.split('+')[0];
  const it = (seen || seenOf(ref)).find((s: any) => s.key === base);
  if (!it) return {tag: base.split(':')[0], props: {}, orig: {}, hidden: false, dupes: 0};
  const {key: _k, ...rest} = it;
  return rest;
}
const firstHost = (f: any) => {
  const stack = [f.child];
  while (stack.length) {
    const x = stack.pop();
    if (!x) continue;
    if (x.tag === 5 && x.stateNode) return x.stateNode;
    if (x.sibling) stack.push(x.sibling);
    if (x.child) stack.push(x.child);
  }
  return null;
};
const isShown = (f: any) => {
  const n: any = firstHost(f);
  if (!n) return false;
  return n.checkVisibility ? n.checkVisibility({opacityProperty: true, visibilityProperty: true}) : true;
};
// حجم الصورة بالشاشة (للتعرّف على الحاويات الي تغطي الصورة كلها)
function frameArea() {
  const st: any = document.querySelector('#ts-q div div');
  const r = st ? st.getBoundingClientRect() : null;
  return r ? r.width * r.height : innerWidth * innerHeight;
}
// أصغر عنصر تحت الماوس (الطبقات الشفافة الكبيرة ما تغطي الشخصيات)، ويا كل سلسلة آبائه
function pickAt(x: number, y: number) {
  const seenKeys = new Set();
  let best: any = null;
  const full = frameArea() * 0.85;
  for (const el of document.elementsFromPoint(x, y)) {
    let f = fiberOf(el);
    const chain: any[] = [];
    let scope: any = null;
    while (f) {
      if (isProv(f, KeyCtx)) chain.push({key: f.memoizedProps.value, fiber: f});
      if (isProv(f, ShotCtx)) { scope = f.memoizedProps.value; break; }
      f = f.return;
    }
    if (!chain.length || !scope || seenKeys.has(chain[0].key)) continue;
    seenKeys.add(chain[0].key);
    const rect = hostRect(chain[0].fiber);
    if (!rect) continue;
    const area = rect.w * rect.h;
    if (!best || area < best.area) best = {area, ref: scope.ref, key: chain[0].key, chain: chain.map((c) => c.key), rect, ...infoFor(scope.ref, chain[0].key, scope.seen), _chain: chain, _scope: scope};
  }
  if (!best) return null;
  // كل مستويات السلسلة: من العنصر للأب الأبعد، مع مكان كل واحد
  best.cands = best._chain.map((c: any) => {
    const r = hostRect(c.fiber);
    return {key: c.key, rect: r, full: !!r && r.w * r.h >= full, ...infoFor(best._scope.ref, c.key, best._scope.seen)};
  });
  delete best._chain;
  delete best._scope;
  delete best.area;
  return best;
}
function rootFiber() {
  const root: any = document.getElementById('root');
  const ck = root && Object.keys(root).find((k) => k.startsWith('__reactContainer$'));
  const c = ck ? root[ck] : null;
  // الحاوية تحفظ أول نسخة من الشجرة؛ الشجرة الحالية دائماً بـ stateNode.current
  return c && c.stateNode && c.stateNode.current ? c.stateNode.current : c;
}
// كل نسخ اللقطة المركّبة حالياً (الظاهرة والمخفية مثل premount)
function scopesOf(ref: string) {
  const out: any[] = [];
  const stack = [rootFiber()];
  while (stack.length) {
    const f = stack.pop();
    if (!f) continue;
    if (f.sibling) stack.push(f.sibling);
    if (isProv(f, ShotCtx) && f.memoizedProps.value && f.memoizedProps.value.ref === ref) { out.push(f); continue; }
    if (f.child) stack.push(f.child);
  }
  return out;
}
function keyIn(scopeFiber: any, key: string) {
  const stack = [scopeFiber.child];
  while (stack.length) {
    const f = stack.pop();
    if (!f) continue;
    if (f.sibling) stack.push(f.sibling);
    if (isProv(f, KeyCtx) && f.memoizedProps.value === key) return f;
    if (f.child) stack.push(f.child);
  }
  return null;
}
// فضاء إحداثيات العنصر: كم بكسل شاشة لكل وحدة محلية، ووين نقطة الصفر (حتى السحب يطابق الماوس حتى داخل مجموعة مصغّرة)
function spaceOf(node: any) {
  if (!node || !node.parentNode) return null;
  const par: any = node.parentNode;
  try {
    if (typeof SVGElement !== 'undefined' && node instanceof SVGElement && par instanceof SVGElement) {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      p.setAttribute('x', '0');
      p.setAttribute('y', '0');
      p.setAttribute('width', '100');
      p.setAttribute('height', '100');
      p.setAttribute('opacity', '0');
      par.insertBefore(p, node);
      const r = p.getBoundingClientRect();
      p.remove();
      return {u: r.width / 100 || 1, ox: r.left, oy: r.top, svg: true};
    }
    let el: any = par;
    while (el && el.nodeType === 1 && !el.offsetWidth) el = el.parentElement;
    const r = el ? el.getBoundingClientRect() : null;
    return {u: r && el.offsetWidth ? r.width / el.offsetWidth : 1, ox: 0, oy: 0, svg: false};
  } catch {
    return null;
  }
}
// مكان العنصر وقيمه من النسخة الظاهرة للّقطة
function locate(ref: string, key: string) {
  let fallback: any = null;
  for (const s of scopesOf(ref)) {
    const scope = s.memoizedProps.value;
    const kf = keyIn(s, key);
    if (!kf) continue;
    const hit = {rect: hostRect(kf), space: spaceOf(firstHost(kf)), ...infoFor(ref, key, scope.seen)};
    if (hit.rect && isShown(kf)) return hit;
    if (!fallback) fallback = hit;
  }
  if (fallback) return fallback;
  // العنصر مخفي (محذوف): نرجّع قيمه بدون مكان
  const sc = scopesOf(ref).map((s) => s.memoizedProps.value).find((v: any) => v.seen.some((e: any) => e.key === key.split('+')[0]));
  return {rect: null, ...infoFor(ref, key, sc ? sc.seen : undefined)};
}
function findRect(ref: string, key: string) {
  return locate(ref, key).rect;
}
function rectsOf(ref: string, keys: string[]) {
  const out: any = {};
  for (const k of keys || []) {
    const r = locate(ref, k).rect;
    if (r) out[k] = r;
  }
  return out;
}
function elementsOf(ref: string) {
  const out: any[] = [];
  const keys = new Set();
  const scs = scopesOf(ref).map((s) => s.memoizedProps.value);
  const seen = (scs.find((v: any) => v.seen.length) || {seen: seenOf(ref)}).seen;
  for (const s of seen) if (!keys.has(s.key)) { keys.add(s.key); out.push(s); }
  return out;
}

(window as any).__tsDbg = {pickAt, findRect, locate, scopesOf, hostRect, domBox, clipBox, infoFor};
const post = (m: any) => {
  // 1.3: نافذة الصور المصغّرة (بدون أب) تقرا الحالة من هنا مباشرة
  if (m.type === 'ready') (window as any).__tsReady = true;
  if (m.type === 'frame') (window as any).__tsFrame = m.frame;
  window.parent.postMessage({src: 'ts-preview', ...m}, '*');
};
window.addEventListener('error', (e) => post({type: 'error', message: String(e.message || e)}));
window.addEventListener('unhandledrejection', (e: any) => post({type: 'error', message: String((e.reason && e.reason.message) || e.reason)}));

const Fallback = ({error}: any) => {
  useEffect(() => post({type: 'error', message: String((error && error.message) || error)}), [error]);
  return <div style={{color: '#ffb4b4', font: '15px Segoe UI', padding: 24, direction: 'rtl'}}>{String((error && error.message) || error)}</div>;
};

function defaultEdl(SRC: any) {
  let a = 0;
  const clips = SRC.BASE.map((s: any, i: number) => {
    const c = {id: 'b' + i, track: 'V1', type: 'shot', ref: s.id, start: a, dur: s.dur, in: 0, speed: 1};
    a += s.dur;
    return c;
  });
  return {version: 1, fps: SRC.FPS, width: SRC.W, height: SRC.H, tracks: [{id: 'V1', kind: 'video', name: 'V1', main: true}], clips, markers: []};
}

let CTX: any = null;
let EDITCOMP: any = null;
// أسئلة المكان/القيم تنتظر لحد ما ينرسم آخر edit.json وصل (حتى ما ترجع قيم قديمة أثناء السحب)
let latestEdl: any = null;
let drawnEdl: any = null;
let waiters: Array<() => void> = [];
const flushWaiters = () => { const w = waiters; waiters = []; w.forEach((f) => f()); };
function whenDrawn(fn: () => void) {
  if (!latestEdl || drawnEdl === latestEdl) return void setTimeout(fn, 0);
  waiters.push(fn);
  setTimeout(() => { if (waiters.includes(fn)) { waiters = waiters.filter((x) => x !== fn); fn(); } }, 700);
}
const Comp = ({edl}: any) => {
  React.useLayoutEffect(() => { drawnEdl = edl; if (edl === latestEdl) setTimeout(flushWaiters, 0); });
  return React.createElement(EDITCOMP, {edl, ctx: CTX});
};

const App = ({SRC, edlDuration, initial}: any) => {
  const ref = useRef<any>(null);
  const [edl, setEdl] = useState(initial);
  const [rate, setRate] = useState(1);
  // جودة المعاينة: نرسم الصورة بحجم أصغر (نص أو ربع) ونكبّرها، فالرسم يصير أخف بهواية
  const [q, setQ] = useState(1);
  const duration = useMemo(() => edlDuration(edl), [edl]);
  useEffect(() => {
    const p = ref.current;
    if (!p) return;
    let raf = 0;
    let last = -1;
    let playing = false;
    const report = () => {
      const f = p.getCurrentFrame();
      if (f !== last) { last = f; post({type: 'frame', frame: f}); }
    };
    // نتابع الفريم بس وقت التشغيل (قبل كان يفحص 60 مرة بالثانية حتى وهو واكف)
    const tick = () => { report(); raf = playing ? requestAnimationFrame(tick) : 0; };
    // السحب السريع: طلبات القفز تتجمع، وننفذ آخر وحدة بس مرة وحدة بكل تحديث للشاشة
    // وأقصى شي 30 مرة بالثانية (أكثر من هذا ما يبين فرق، بس يضاعف الشغل)
    let seekTo = -1;
    let seekRaf = 0;
    let lastSeekAt = -1e9;
    const doSeek = (t: number) => {
      seekRaf = 0;
      if (seekTo < 0) return;
      if (t - lastSeekAt < 31) { seekRaf = requestAnimationFrame(doSeek); return; }
      lastSeekAt = t;
      p.seekTo(seekTo);
      seekTo = -1;
      report();
    };
    const onPlay = () => { playing = true; if (!raf) raf = requestAnimationFrame(tick); post({type: 'play'}); };
    const onPause = () => { playing = false; report(); post({type: 'pause'}); };
    p.addEventListener('play', onPlay);
    p.addEventListener('pause', onPause);
    p.addEventListener('ended', onPause);
    const onMsg = (e: MessageEvent) => {
      const d: any = e.data;
      if (!d || d.src !== 'ts-host') return;
      if (d.cmd === 'play') p.play();
      else if (d.cmd === 'pause') p.pause();
      else if (d.cmd === 'toggle') p.toggle();
      else if (d.cmd === 'seek') { seekTo = Math.max(0, Math.round(d.frame)); if (!seekRaf) seekRaf = requestAnimationFrame(doSeek); }
      else if (d.cmd === 'rate') setRate(d.rate);
      else if (d.cmd === 'quality') setQ([1, 0.5, 0.25].includes(+d.q) ? +d.q : 1);
      else if (d.cmd === 'volume') p.setVolume(d.volume);
      else if (d.cmd === 'mute') (d.muted ? p.mute() : p.unmute());
      else if (d.cmd === 'edl' && d.edl) { latestEdl = d.edl; setEdl(d.edl); }
      else if (d.cmd === 'pick') whenDrawn(() => post({type: 'picked', id: d.id, hit: pickAt(d.x, d.y)}));
      else if (d.cmd === 'elrect') whenDrawn(() => post({type: 'elrect', id: d.id, ref: d.ref, key: d.key, ...locate(d.ref, d.key)}));
      else if (d.cmd === 'elements') whenDrawn(() => post({type: 'elements', ref: d.ref, list: elementsOf(d.ref)}));
      else if (d.cmd === 'rects') whenDrawn(() => post({type: 'rects', id: d.id, ref: d.ref, rects: rectsOf(d.ref, d.keys)}));
    };
    window.addEventListener('message', onMsg);
    post({type: 'ready', base: SRC.BASE, fps: SRC.FPS, width: SRC.W, height: SRC.H, durationInFrames: duration});
    report();
    return () => { cancelAnimationFrame(raf); cancelAnimationFrame(seekRaf); window.removeEventListener('message', onMsg); };
  }, []);
  useEffect(() => post({type: 'duration', durationInFrames: duration}), [duration]);
  // كروميوم يعيد رسم الطبقة بالدقة الكاملة إذا انكبّرت من أول مرة؛ فنرسمها صغيرة أول، وبعدين نكبّرها (يبقى رسمها بالدقة الصغيرة)
  const [grown, setGrown] = useState(1);
  useEffect(() => {
    if (q >= 1) return setGrown(1);
    setGrown(0);
    let b = 0;
    const a = requestAnimationFrame(() => { b = requestAnimationFrame(() => setGrown(q)); });
    return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); };
  }, [q]);
  const box: any = q < 1
    ? {width: q * 100 + '%', height: q * 100 + '%', transform: grown === q ? 'scale(' + 1 / q + ')' : 'none', transformOrigin: '0 0', willChange: 'transform'}
    : {width: '100%', height: '100%'};
  return (
    <div id="ts-q" style={box}>
    <Player
      ref={ref}
      component={Comp}
      inputProps={{edl}}
      durationInFrames={Math.max(1, duration)}
      fps={SRC.FPS}
      compositionWidth={SRC.W}
      compositionHeight={SRC.H}
      style={{width: '100%', height: '100%'}}
      controls={false}
      clickToPlay={false}
      doubleClickToFullscreen={false}
      spaceKeyToPlayOrPause={false}
      playbackRate={rate}
      errorFallback={Fallback}
      acknowledgeRemotionLicense
    />
    </div>
  );
};

export function mount({SRC, EditComp, edlDuration, CFG}: any) {
  const root = createRoot(document.getElementById('root')!);
  if (SRC.MISSING) {
    root.render(<div style={{color: '#a9a9b3', font: '16px Segoe UI', display: 'grid', placeItems: 'center', height: '100%', direction: 'rtl', textAlign: 'center', padding: 24}}>{SRC.MISSING}</div>);
    post({type: 'missing', message: SRC.MISSING});
    return;
  }
  EDITCOMP = EditComp;
  CTX = {fps: SRC.FPS, fonts: CFG.fonts || [], url: (p: string) => CFG.mediaBase + '/__f/' + encodeURIComponent(p), renderShot: SRC.renderShot};
  root.render(<App SRC={SRC} edlDuration={edlDuration} initial={defaultEdl(SRC)} />);
}
`;

const HTML = (v) => `<!doctype html><html><head><meta charset="utf-8">
<style>html,body,#root{margin:0;height:100%;background:#0b0b0d;overflow:hidden}</style></head>
<body><div id="root"></div><script src="/__bundle/entry.js?v=${v}"></script></body></html>`;

const norm = (p) => path.resolve(String(p)).toLowerCase();

// ملفات الكود الي دخلت بالبناء (برّه node_modules) ويه آخر تعديل: [[اسم الملف، الوقت]]
function srcFiles(meta, root) {
  const out = [];
  if (!meta) return out;
  for (const key of Object.keys(meta.inputs || {})) {
    if (/node_modules/i.test(key) || /^[a-z-]+:/i.test(key.replace(/^[a-z]:[\\/]/i, ''))) continue;
    if (!/\.(tsx?|jsx?)$/i.test(key)) continue;
    try {
      out.push([path.basename(key), Math.round(fs.statSync(path.resolve(root, key)).mtimeMs)]);
    } catch {}
    if (out.length >= 3000) break;
  }
  return out;
}

class Preview {
  constructor(onStatus) {
    this.onStatus = onStatus;
    this.server = null;
    this.port = 0;
    this.ctx = null;
    this.version = 0;
    this.target = null;
    this.allowed = new Set();
    this.cache = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'TinyStudio', 'preview');
    this.watchers = new Map();
    this.changed = new Set();
    this.kickTimer = null;
  }

  // مراقبة ملفات الحلقة بتنبيهات ويندوز بدل «watch» مال esbuild (الي يفحص الملفات باستمرار ويستهلك المعالج وهو راكد).
  // نراقب بس المجلدات الي بيها ملفات دخلت بالبناء (من metafile)، برّه node_modules
  syncWatch(meta, root) {
    if (!meta) return;
    const dirs = new Set();
    for (const key of Object.keys(meta.inputs || {})) {
      if (/node_modules/i.test(key) || /^[a-z-]+:/i.test(key.replace(/^[a-z]:[\\/]/i, ''))) continue;
      const file = path.resolve(root, key);
      if (fs.existsSync(file)) dirs.add(path.dirname(file));
    }
    for (const [d, w] of this.watchers) if (!dirs.has(d)) (w.close(), this.watchers.delete(d));
    for (const d of dirs) {
      if (this.watchers.has(d)) continue;
      try {
        const w = fs.watch(d, (_ev, name) => {
          if (name && /\.(tsx?|jsx?|mjs|cjs|json|css)$/i.test(name)) {
            // 1.3: نتذكر شنو تغيّر، حتى الصور المصغّرة تتحدث بس للّقطات الي تغيّرت
            this.changed.add(path.join(d, name));
            this.kick();
          }
        });
        w.on('error', () => {});
        this.watchers.set(d, w);
      } catch {}
    }
  }

  kick() {
    clearTimeout(this.kickTimer);
    this.kickTimer = setTimeout(() => this.ctx && this.ctx.rebuild().catch(() => {}), 150);
  }

  unwatch() {
    clearTimeout(this.kickTimer);
    for (const w of this.watchers.values()) w.close();
    this.watchers.clear();
  }

  get base() {
    return `http://127.0.0.1:${this.port}`;
  }

  // الملفات المسموح يعرضها المشغّل (صوت الحلقة ووسائط المونتاج)
  allow(paths) {
    for (const p of paths) if (p) this.allowed.add(norm(p));
  }

  async ensureServer() {
    if (this.server) return;
    this.server = http.createServer((req, res) => this.handle(req, res));
    await new Promise((r) => this.server.listen(0, '127.0.0.1', r));
    this.port = this.server.address().port;
  }

  send(res, file, req) {
    let st;
    try {
      st = fs.statSync(file);
      if (!st.isFile()) throw new Error('not a file');
    } catch {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const range = req.headers.range && req.headers.range.match(/bytes=(\d*)-(\d*)/);
    const base = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' };
    if (range) {
      const start = range[1] ? +range[1] : 0;
      const end = range[2] ? Math.min(+range[2], st.size - 1) : st.size - 1;
      res.writeHead(206, { ...base, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Content-Length': end - start + 1 });
      fs.createReadStream(file, { start, end }).pipe(res);
    } else {
      res.writeHead(200, { ...base, 'Content-Length': st.size });
      fs.createReadStream(file).pipe(res);
    }
  }

  handle(req, res) {
    const t = this.target;
    const raw = (req.url || '/').split('?')[0];
    if (raw.startsWith('/__f/')) {
      const file = decodeURIComponent(raw.slice(5));
      if (!this.allowed.has(norm(file))) {
        res.writeHead(403);
        res.end('not allowed');
        return;
      }
      return this.send(res, file, req);
    }
    if (!t) {
      res.writeHead(503);
      res.end('no preview');
      return;
    }
    const url = decodeURIComponent(raw);
    if (url === '/' || url === '/index.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' });
      res.end(HTML(this.version));
      return;
    }
    if (url.startsWith('/__bundle/')) return this.send(res, path.join(t.outdir, url.slice(10)), req);
    const rel = path.normalize(url).replace(/^([\\/])+/, '');
    if (rel.startsWith('..')) {
      res.writeHead(403);
      res.end();
      return;
    }
    return this.send(res, path.join(t.publicDir, rel), req);
  }

  // target: {kind:'film', engineDir, slug, fontGate} أو {kind:'project', engineDir, projectDir}; fonts: [{family, url}]
  async open(target, fonts = []) {
    await this.close();
    await this.ensureServer();
    const key = target.kind === 'film' ? `film-${target.slug}` : `project-${path.basename(target.projectDir)}`;
    const work = path.join(this.cache, key.replace(/[^\w.-]/g, '_'));
    const outdir = path.join(work, 'out');
    fs.mkdirSync(outdir, { recursive: true });
    writeWork(work, target);
    fs.writeFileSync(path.join(work, 'host.tsx'), HOST_TSX);
    fs.writeFileSync(
      path.join(work, 'entry.tsx'),
      `import {mount} from './host';\nimport * as SRC from './source';\nimport {EditComp, edlDuration} from './edit';\nmount({SRC, EditComp, edlDuration, CFG: ${JSON.stringify({ mediaBase: this.base, fonts })}});\n`,
    );
    this.target = { outdir, publicDir: target.kind === 'film' ? path.join(target.engineDir, 'public') : path.join(target.projectDir, 'public') };
    const esbuild = require(path.join(target.engineDir, 'node_modules', 'esbuild'));
    const self = this;
    const started = Date.now();
    // رقم لكل فتحة: نتجاهل رسائل بناء من معاينة قديمة انسكّرت
    const gen = (this.gen = (this.gen || 0) + 1);
    this.ctx = await esbuild.context({
      entryPoints: { entry: path.join(work, 'entry.tsx') },
      bundle: true,
      outdir,
      format: 'iife',
      platform: 'browser',
      target: 'chrome120',
      jsx: 'automatic',
      loader: {
        '.png': 'file', '.jpg': 'file', '.jpeg': 'file', '.webp': 'file', '.gif': 'file', '.svg': 'file',
        '.mp3': 'file', '.wav': 'file', '.mp4': 'file', '.webm': 'file',
        '.woff': 'file', '.woff2': 'file', '.ttf': 'file', '.otf': 'file',
      },
      assetNames: 'assets/[name]-[hash]',
      publicPath: '/__bundle',
      nodePaths: [path.join(target.engineDir, 'node_modules')],
      define: { 'process.env.NODE_ENV': '"production"' },
      banner: { js: 'window.process = window.process || {env: {NODE_ENV: "production"}};' },
      absWorkingDir: target.engineDir,
      logLevel: 'silent',
      metafile: true,
      plugins: [
        tagger.esbuildPlugin(path.join(work, 'tsjsx.js')),
        {
          name: 'tinystudio-notify',
          setup(b) {
            b.onStart(() => gen === self.gen && self.onStatus({ state: 'building' }));
            b.onEnd((r) => {
              if (gen !== self.gen) return;
              self.version++;
              self.syncWatch(r.metafile, target.engineDir);
              // 1.3: ملفات الكود وآخر تعديل لكل واحد (الواجهة تربطها باللقطات: الصور المصغّرة وحالة الخطأ)
              const files = srcFiles(r.metafile, target.engineDir);
              const changed = [...self.changed].map((f) => path.basename(f));
              self.changed.clear();
              if (r.errors.length) {
                self.onStatus({
                  state: 'error',
                  errors: r.errors.slice(0, 5).map((e) => `${e.location ? `${path.basename(e.location.file)}:${e.location.line}` : ''} ${e.text}`.trim()),
                  errFiles: r.errors.map((e) => (e.location && e.location.file ? path.basename(e.location.file) : '')).filter(Boolean),
                  files,
                  changed,
                });
              } else self.onStatus({ state: 'ok', url: `${self.base}/`, ms: Date.now() - started, files, changed });
            });
          },
        },
      ],
    });
    this.ctx.rebuild().catch(() => {});
    return `${this.base}/`;
  }

  // نفرّغ الحالة فوراً قبل الانتظار: إذا انفتحت حلقة جديدة أثناء ما القديمة تتسكّر، ما نمسح الجديدة
  async close() {
    this.unwatch();
    const ctx = this.ctx;
    this.ctx = null;
    this.target = null;
    if (ctx) {
      try {
        await ctx.dispose();
      } catch {}
    }
  }
}

module.exports = { Preview };
