
export const Fragment = R.Fragment;
export const ShotCtx = React.createContext(null);
export const KeyCtx = React.createContext(null);
export const SvgCtx = React.createContext(false);
const SoloCtx = React.createContext(false);
const idOf = (p) => {
  if (!p) return '';
  let v = p.uid != null ? p.uid : p.id != null ? p.id : p.name != null ? p.name : p.who != null ? p.who : p.label != null ? p.label : p.text != null ? p.text : p.title;
  if (v == null) return '';
  if (typeof v === 'object') v = v.id || v.name || '';
  return String(v).replace(/\s+/g, ' ').slice(0, 24);
};
const prim = (v) => v == null || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean';
function summarize(p) {
  const o = {};
  for (const k in p) {
    if (k === 'children' || k === 't' || k === 's' || k === 'key' || k === 'ref') continue;
    const v = p[k];
    if (prim(v)) o[k] = v;
    else if (Array.isArray(v) && v.length <= 4 && v.every((x) => typeof x === 'number')) o[k] = v;
  }
  return o;
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const EASE = {
  linear: (t) => t,
  ease: easeIO,
  in: (t) => t * t * t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  back: (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2),
  hold: () => 0,
};
function kfv(keys, f, base) {
  if (!keys || !keys.length) return base;
  if (f <= keys[0].f) return keys[0].v;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1];
    const b = keys[i];
    if (f <= b.f) {
      const t = (f - a.f) / Math.max(1, b.f - a.f);
      if (typeof a.v !== 'number' || typeof b.v !== 'number') return t < 1 ? a.v : b.v;
      return a.v + (b.v - a.v) * (EASE[b.e] || easeIO)(t);
    }
  }
  return keys[keys.length - 1].v;
}
const TEXTP = ['text', 'label', 'title', 'name', 'caption'];
function applyAnim(an, k, T, merged) {
  if (!an || !an.type || an.type === 'none') return;
  const d = 1 - k;
  const dist = an.dist || 120;
  const t = an.type;
  if (t === 'fade') T.o *= k;
  else if (t === 'pop') { T.s *= 0.4 + 0.6 * EASE.back(k); T.o *= clamp01(k * 2); }
  else if (t === 'zoom') { T.s *= 0.5 + 0.5 * k; T.o *= k; }
  else if (t === 'up') { T.y += d * dist; T.o *= k; }
  else if (t === 'down') { T.y -= d * dist; T.o *= k; }
  else if (t === 'left') { T.x += d * dist; T.o *= k; }
  else if (t === 'right') { T.x -= d * dist; T.o *= k; }
  else if (t === 'spin') { T.r += d * 180; T.s *= 0.5 + 0.5 * k; T.o *= k; }
  else if (t === 'type') {
    const p = TEXTP.find((n) => typeof merged[n] === 'string');
    if (p) merged[p] = merged[p].slice(0, Math.round(merged[p].length * k));
    else T.o *= k;
  } else if (t === 'draw') {
    if (merged.kind === 'arrow' || typeof merged.progress === 'number') merged.progress = (merged.progress == null ? 1 : merged.progress) * k;
    else T.o *= k;
  }
}
function fxFilter(fx) {
  if (!fx) return '';
  const out = [];
  if (fx.blur) out.push('blur(' + fx.blur + 'px)');
  if (fx.bright != null && fx.bright !== 1) out.push('brightness(' + fx.bright + ')');
  if (fx.contrast != null && fx.contrast !== 1) out.push('contrast(' + fx.contrast + ')');
  if (fx.sat != null && fx.sat !== 1) out.push('saturate(' + fx.sat + ')');
  if (fx.hue) out.push('hue-rotate(' + fx.hue + 'deg)');
  if (fx.gray) out.push('grayscale(' + fx.gray + ')');
  if (fx.sepia) out.push('sepia(' + fx.sepia + ')');
  if (fx.shadow) out.push('drop-shadow(' + (fx.shadowX == null ? 6 : fx.shadowX) + 'px ' + (fx.shadowY == null ? 8 : fx.shadowY) + 'px ' + fx.shadow + 'px rgba(0,0,0,' + (fx.shadowA == null ? 0.55 : fx.shadowA) + '))');
  if (fx.glow) out.push('drop-shadow(0 0 ' + fx.glow + 'px ' + (fx.glowColor || '#ffe9a0') + ')');
  return out.join(' ');
}
function channels(tf, kf, f) {
  const T = {x: 0, y: 0, s: 1, r: 0, o: 1, fx: false, fy: false, px: 0, py: 0};
  if (tf) {
    T.x = tf.x || 0; T.y = tf.y || 0; T.s = tf.s == null ? 1 : tf.s; T.r = tf.r || 0; T.o = tf.o == null ? 1 : tf.o;
    T.fx = !!tf.fx; T.fy = !!tf.fy; T.px = tf.px || 0; T.py = tf.py || 0;
  }
  if (kf) {
    if (kf.$x) T.x = kfv(kf.$x, f, T.x);
    if (kf.$y) T.y = kfv(kf.$y, f, T.y);
    if (kf.$s) T.s = kfv(kf.$s, f, T.s);
    if (kf.$r) T.r = kfv(kf.$r, f, T.r);
    if (kf.$o) T.o = kfv(kf.$o, f, T.o);
  }
  return T;
}
const isIdent = (T, filt) => T.x === 0 && T.y === 0 && T.s === 1 && T.r === 0 && T.o === 1 && !T.fx && !T.fy && !filt;
// عناصر HTML: نغيّر خصائص CSS المنفصلة (translate/rotate/scale) حتى ما نخرب transform العنصر نفسه
function TfBox(p) {
  const ref = React.useRef(null);
  React.useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const c = p.css;
    for (const el of Array.from(box.children)) {
      el.style.translate = c.translate;
      el.style.rotate = c.rotate;
      el.style.scale = c.scale;
      el.style.filter = c.filter;
    }
  });
  return R.jsx('div', {ref, style: {display: 'contents'}, children: p.children});
}
function wrapTf(el, T, filt, inSvg) {
  if (isIdent(T, filt)) return el;
  const sx = T.s * (T.fx ? -1 : 1);
  const sy = T.s * (T.fy ? -1 : 1);
  if (inSvg) {
    const tr = 'translate(' + T.x + ' ' + T.y + ') translate(' + T.px + ' ' + T.py + ') rotate(' + T.r + ') scale(' + sx + ' ' + sy + ') translate(' + -T.px + ' ' + -T.py + ')';
    return R.jsx('g', {transform: tr, opacity: T.o !== 1 ? Math.max(0, T.o) : undefined, style: filt ? {filter: filt} : undefined, 'data-tstf': '1', children: el});
  }
  const css = {translate: T.x + 'px ' + T.y + 'px', rotate: T.r + 'deg', scale: sx + ' ' + sy, filter: (filt + (T.o !== 1 ? ' opacity(' + Math.max(0, T.o) + ')' : '')).trim()};
  return R.jsx(TfBox, {css, children: el});
}
function El(all) {
  const type = all.__tsType;
  const tag = all.__tsTag;
  const props = Object.assign({}, all);
  delete props.__tsType;
  delete props.__tsTag;
  const scope = React.useContext(ShotCtx);
  const inSvg = React.useContext(SvgCtx);
  const parentKey = React.useContext(KeyCtx);
  const inSolo = React.useContext(SoloCtx);
  if (!scope) return R.jsx(type, props);
  const base = idOf(props);
  const k = tag + (base ? ':' + base : '');
  const n = (scope.count[k] = (scope.count[k] || 0) + 1);
  const key = n > 1 ? k + '#' + n : k;
  const ov = scope.ov ? scope.ov[key] : null;
  const f = scope.f;
  const merged = ov && ov.props ? Object.assign({}, props, ov.props) : Object.assign({}, props);
  const kf = (ov && ov.kf) || null;
  if (kf) for (const name in kf) if (name.charAt(0) !== '$' && typeof merged[name] === 'number') merged[name] = kfv(kf[name], f, merged[name]);
  const from = ov && ov.from != null ? ov.from : null;
  const to = ov && ov.to != null ? ov.to : null;
  const outTime = (from != null && f < from) || (to != null && f >= to);
  scope.seen.push({
    key, tag, parent: parentKey, props: summarize(merged), orig: summarize(props), hidden: !!(ov && ov.hidden), dupes: ov && ov.dupes ? ov.dupes.length : 0,
    enums: type.__tsEnums || null, svg: !!inSvg, locked: !!(ov && ov.locked), from, to, kf: kf ? Object.keys(kf) : [], out: outTime, add: tag === 'Add',
  });
  const solo = scope.solo;
  let soloSelf = false;
  if (solo && solo.key) {
    if (key === solo.key || key.split('+')[0] === solo.key) soloSelf = true;
    else if (!inSolo && !(solo.chain || []).includes(key)) return null;
  }
  if ((ov && ov.hidden) || outTime) return null;
  const T = channels(ov && ov.tf, kf, f);
  if (ov && ov.anIn) applyAnim(ov.anIn, EASE.out(clamp01((f - (from || 0)) / Math.max(1, ov.anIn.dur || 15))), T, merged);
  const end = to != null ? to : scope.dur;
  if (ov && ov.anOut && end != null) applyAnim(ov.anOut, EASE.out(clamp01((end - f) / Math.max(1, ov.anOut.dur || 15))), T, merged);
  const filt = fxFilter(ov && ov.fx);
  let inner = wrapTf(R.jsx(type, merged), T, filt, inSvg);
  if (soloSelf) inner = R.jsx(SoloCtx.Provider, {value: true, children: inner});
  const main = R.jsx(KeyCtx.Provider, {value: key, children: inner});
  if (!ov || !ov.dupes || !ov.dupes.length) return main;
  const kids = [main];
  ov.dupes.forEach((d, i) => {
    if (d && d.hidden) return;
    const dp = Object.assign({}, merged, (d && d.props) || {});
    // النسخة تاخذ uid خاص بيها، حتى معرّفات SVG (clipPath والتدرجات) ما تتصادم مع الأصل
    if (merged.uid != null && !(d && d.props && 'uid' in d.props)) dp.uid = String(merged.uid) + '-d' + (i + 1);
    if (d && d.kf) for (const name in d.kf) if (name.charAt(0) !== '$' && typeof dp[name] === 'number') dp[name] = kfv(d.kf[name], f, dp[name]);
    const DT = channels(d && d.tf, d && d.kf, f);
    kids.push(R.jsx(KeyCtx.Provider, {value: key + '+' + (i + 1), children: wrapTf(R.jsx(type, dp), DT, fxFilter(d && d.fx), inSvg)}, 'tsd' + i));
  });
  return R.jsxs(R.Fragment, {children: kids});
}
// عناصر TinyStudio المضافة داخل اللقطة (نص، شكل، سهم، صورة، وسم) بإحداثيات الصورة 1920×1080
function AddEl(p) {
  const scope = React.useContext(ShotCtx);
  const k = p.kind || 'text';
  const x = p.x == null ? 960 : p.x;
  const y = p.y == null ? 540 : p.y;
  const op = p.opacity == null ? 1 : p.opacity;
  if (k === 'text' || k === 'tag') {
    const tg = k === 'tag';
    return R.jsx('div', {
      style: {
        position: 'absolute', left: x, top: y, transform: 'translate(-50%,-50%)', maxWidth: p.w || 1500, width: 'max-content',
        fontFamily: p.font ? '"' + p.font + '", "Segoe UI", Tahoma, sans-serif' : '"Segoe UI", Tahoma, sans-serif',
        fontSize: p.size || (tg ? 46 : 80), fontWeight: p.weight || 700, color: p.color || (tg ? '#2a1a0a' : '#ffffff'),
        background: p.bg || (tg ? '#fff6e3' : 'transparent'), padding: p.bg || tg ? '0.16em 0.6em' : 0,
        borderRadius: p.radius == null ? (tg ? 14 : 0) : p.radius, border: tg ? (p.borderW == null ? 4 : p.borderW) + 'px solid ' + (p.border || '#2a1a0a') : undefined,
        WebkitTextStroke: p.stroke ? (p.strokeW || 3) + 'px ' + p.stroke : undefined, paintOrder: 'stroke fill',
        textShadow: p.shadow ? '0 6px 20px rgba(0,0,0,0.5)' : undefined, direction: 'rtl', textAlign: p.align || 'center',
        lineHeight: 1.35, whiteSpace: 'pre-wrap', opacity: op,
      },
      children: p.text == null ? 'نص' : String(p.text),
    });
  }
  if (k === 'shape') {
    const w = p.w || 300;
    const h = p.h || 200;
    return R.jsx('div', {
      style: {
        position: 'absolute', left: x - w / 2, top: y - h / 2, width: w, height: h, background: p.fill == null ? 'rgba(255,214,10,0.25)' : p.fill,
        border: (p.strokeW == null ? 6 : p.strokeW) + 'px ' + (p.dash ? 'dashed' : 'solid') + ' ' + (p.stroke || '#ffd60a'),
        borderRadius: p.shape === 'ellipse' ? '50%' : p.radius || 0, opacity: op, boxSizing: 'border-box',
      },
    });
  }
  if (k === 'arrow') {
    const x2 = p.x2 == null ? x + 400 : p.x2;
    const y2 = p.y2 == null ? y : p.y2;
    const c = p.curve || 0;
    const mx = (x + x2) / 2 - ((y2 - y) / Math.max(1, Math.hypot(x2 - x, y2 - y))) * c;
    const my = (y + y2) / 2 + ((x2 - x) / Math.max(1, Math.hypot(x2 - x, y2 - y))) * c;
    const d = 'M ' + x + ' ' + y + ' Q ' + mx + ' ' + my + ' ' + x2 + ' ' + y2;
    const pr = p.progress == null ? 1 : clamp01(p.progress);
    const col = p.color || '#ffd60a';
    const w = p.width || 10;
    const ang = Math.atan2(y2 - my, x2 - mx);
    const hs = p.head == null ? w * 3.2 : p.head;
    const hx = x2 - Math.cos(ang) * hs;
    const hy = y2 - Math.sin(ang) * hs;
    const pts = x2 + ',' + y2 + ' ' + (hx + Math.sin(ang) * hs * 0.6) + ',' + (hy - Math.cos(ang) * hs * 0.6) + ' ' + (hx - Math.sin(ang) * hs * 0.6) + ',' + (hy + Math.cos(ang) * hs * 0.6);
    return R.jsx('svg', {
      width: 1920, height: 1080, viewBox: '0 0 1920 1080', style: {position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none', opacity: op},
      children: [
        R.jsx('path', {d, fill: 'none', stroke: 'transparent', strokeWidth: Math.max(30, w * 3), style: {pointerEvents: 'stroke'}}, 'hit'),
        R.jsx('path', Object.assign({d, fill: 'none', stroke: col, strokeWidth: w, strokeLinecap: 'round', style: {pointerEvents: 'stroke'}}, p.dash ? {strokeDasharray: w * 2 + ' ' + w * 1.6} : {pathLength: 1, strokeDasharray: 1, strokeDashoffset: 1 - pr}), 'line'),
        pr > 0.97 && hs > 0 ? R.jsx('polygon', {points: pts, fill: col, style: {pointerEvents: 'fill'}}, 'head') : null,
      ],
    });
  }
  if (k === 'image') {
    const w = p.w || 640;
    const h = p.h || 360;
    const Img = (scope && scope.Img) || 'img';
    const src = scope && scope.url && p.src ? scope.url(p.src) : p.src;
    return R.jsx('div', {
      style: {position: 'absolute', left: x - w / 2, top: y - h / 2, width: w, height: h, borderRadius: p.radius || 0, overflow: 'hidden', opacity: op, border: p.borderW ? p.borderW + 'px solid ' + (p.border || '#fff') : undefined, boxSizing: 'border-box', background: src ? undefined : 'rgba(255,255,255,0.1)'},
      children: src ? R.jsx(Img, {src, style: {width: '100%', height: '100%', objectFit: p.fit || 'cover', display: 'block'}}) : null,
    });
  }
  return null;
}
Object.defineProperty(AddEl, '__tsEl', {value: 'Add'});
function AddLayer(p) {
  return R.jsx('div', {
    style: {position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', pointerEvents: 'none', overflow: 'hidden'},
    children: p.adds.map((a) => R.jsx(El, Object.assign({}, a, {__tsType: AddEl, __tsTag: 'Add'}), a.uid)),
  });
}
const SKIP = [Symbol.for('react.context'), Symbol.for('react.provider'), Symbol.for('react.consumer')];
function wrap(type, props, key) {
  if (type === 'svg') return R.jsx(SvgCtx.Provider, {value: true, children: R.jsx('svg', props)}, key);
  if (type === 'foreignObject') return R.jsx('foreignObject', Object.assign({}, props, {children: R.jsx(SvgCtx.Provider, {value: false, children: props.children})}), key);
  if (type && (typeof type === 'function' || (typeof type === 'object' && !SKIP.includes(type.$$typeof))) && type.__tsEl) return R.jsx(El, Object.assign({}, props, {__tsType: type, __tsTag: type.__tsEl}), key);
  return null;
}
export function jsx(type, props, key) { return wrap(type, props, key) || R.jsx(type, props, key); }
export function jsxs(type, props, key) { return wrap(type, props, key) || R.jsxs(type, props, key); }
export function jsxDEV(type, props, key, a, b, c) { return wrap(type, props, key) || (R.jsxDEV ? R.jsxDEV(type, props, key, a, b, c) : R.jsx(type, props, key)); }
export default {jsx, jsxs, jsxDEV, Fragment};
export function ShotScope(p) {
  const ov = p.ov || null;
  const value = {
    ref: p.refId, ov, count: {}, seen: [], f: Math.round((p.t || 0) * (p.fps || 30)), fps: p.fps || 30, dur: p.dur || null,
    url: p.url || null, Img: p.img || null, solo: ov && ov.__solo ? ov.__solo : null,
  };
  if (typeof window !== 'undefined') (window.__tsSeen = window.__tsSeen || {})[p.refId] = value.seen;
  const adds = ov && ov.__adds && ov.__adds.length ? ov.__adds : null;
  const children = adds ? R.jsxs(R.Fragment, {children: [R.jsx(R.Fragment, {children: p.children}, 'shot'), R.jsx(AddLayer, {adds}, 'adds')]}) : p.children;
  return R.jsx(ShotCtx.Provider, {value, children});
}
