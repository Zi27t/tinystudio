// طبقة المونتاج: مكوّن React يرسم edit.json (مسارات ومقاطع) فوق كود الحلقة
// نفس الكود يشتغل بالمعاينة (Player) وبالتصدير (renderMedia)
const path = require('path');
const fs = require('fs');

const EDIT_TSX = `
import React from 'react';
import {AbsoluteFill, Audio, Img, Sequence, Video, OffthreadVideo, useCurrentFrame, getRemotionEnvironment, delayRender, continueRender} from 'remotion';

const DEF: any = {x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, brightness: 1, contrast: 1, saturate: 1, blur: 0};
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const EASE: any = {
  linear: (t: number) => t,
  ease,
  in: (t: number) => t * t * t,
  out: (t: number) => 1 - Math.pow(1 - t, 3),
  back: (t: number) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2),
  hold: () => 0,
};

function kfValue(keys: any[], f: number, base: number) {
  if (!keys || !keys.length) return base;
  if (f <= keys[0].f) return keys[0].v;
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1];
    const b = keys[i];
    if (f <= b.f) {
      const t = (f - a.f) / Math.max(1, b.f - a.f);
      return a.v + (b.v - a.v) * (EASE[b.e] || ease)(t);
    }
  }
  return keys[keys.length - 1].v;
}

function applyTr(p: any, type: string, k: number, entering: boolean) {
  const d = 1 - k;
  if (type === 'fade') p.opacity *= k;
  else if (type === 'zoom') { p.scale *= 0.8 + 0.2 * k; p.opacity *= k; }
  else if (type === 'zoomout') { p.scale *= 1.2 - 0.2 * k; p.opacity *= k; }
  else if (type === 'slide-left') p.tx = d * (entering ? 100 : -100);
  else if (type === 'slide-right') p.tx = d * (entering ? -100 : 100);
  else if (type === 'slide-up') p.ty = d * (entering ? 100 : -100);
  else if (type === 'slide-down') p.ty = d * (entering ? -100 : 100);
  else if (type === 'blur') { p.blur += d * 24; p.opacity *= k; }
  else if (type === 'wipe') p.wipe = k;
}

// انتقالات بين لقطتين متجاورتين: اللقطتين تتداخلان بنافذة الانتقال
function trEffect(p: any, type: string, k: number, role: string) {
  const inn = role === 'in';
  if (type === 'dissolve') { if (inn) p.opacity *= k; }
  else if (type === 'fade') p.opacity *= inn ? k : 1 - k;
  else if (type === 'wipe') { if (inn) p.wipe = k; }
  else if (type === 'slide') p.tx = inn ? (1 - k) * 100 : -k * 100;
  else if (type === 'slide-right') p.tx = inn ? -(1 - k) * 100 : k * 100;
  else if (type === 'zoom') { if (inn) { p.scale *= 0.75 + 0.25 * k; p.opacity *= k; } else p.scale *= 1 + 0.25 * k; }
  else if (type === 'blur') { if (inn) { p.blur += (1 - k) * 30; p.opacity *= k; } else p.blur += k * 30; }
}

export function expandTransitions(edl: any) {
  const clips = (edl.clips || []).map((c: any) => ({...c}));
  const byId: any = {};
  for (const c of clips) byId[c.id] = c;
  for (const tr of edl.transitions || []) {
    const a = byId[tr.a];
    const b = byId[tr.b];
    if (!a || !b || a.track !== b.track) continue;
    const d = Math.max(2, Math.round(tr.dur || 0));
    const h = Math.floor(d / 2);
    if (tr.type === 'dip') {
      a.trOut = {type: 'fade', start: a.dur - h, dur: Math.max(1, h)};
      b.trIn = {type: 'fade', dur: Math.max(1, d - h)};
      a.dip = true;
      continue;
    }
    const ext = d - h;
    a.dur += ext;
    a.trOut = {type: tr.type, start: a.dur - d, dur: d};
    b.start -= h;
    b.dur += h;
    b.in = (b.in || 0) - h * (b.speed || 1);
    b.trIn = {type: tr.type, dur: d};
  }
  return clips;
}

export function propsAt(c: any, local: number) {
  const p: any = {...DEF, ...(c.props || {})};
  const kf = c.kf || {};
  for (const key of Object.keys(kf)) p[key] = kfValue(kf[key], local, p[key]);
  const tin = c.tin;
  const tout = c.tout;
  if (tin && tin.type && tin.type !== 'none' && tin.dur > 0 && local < tin.dur) applyTr(p, tin.type, ease(clamp01(local / tin.dur)), true);
  if (tout && tout.type && tout.type !== 'none' && tout.dur > 0 && local > c.dur - tout.dur) applyTr(p, tout.type, ease(clamp01((c.dur - local) / tout.dur)), false);
  if (c.trIn && local < c.trIn.dur) trEffect(p, c.trIn.type, ease(clamp01(local / c.trIn.dur)), 'in');
  if (c.trOut && local >= c.trOut.start) trEffect(p, c.trOut.type, ease(clamp01((local - c.trOut.start) / c.trOut.dur)), 'out');
  return p;
}

export function edlDuration(edl: any) {
  if (!edl) return 30;
  let end = 0;
  for (const c of edl.clips || []) end = Math.max(end, Math.round(c.start) + Math.round(c.dur));
  return Math.max(edl.fps || 30, end);
}

const db = (v: number) => Math.pow(10, (v || 0) / 20);
function gain(c: any, f: number) {
  const v = c.kf && c.kf.volume && c.kf.volume.length ? kfValue(c.kf.volume, f, c.volume || 0) : c.volume;
  let g = db(v);
  if (c.fadeIn > 0) g *= clamp01(f / c.fadeIn);
  if (c.fadeOut > 0) g *= clamp01((c.dur - f) / c.fadeOut);
  return Math.max(0, Math.min(4, g));
}

let fontsLoaded = false;
export function useFonts(fonts: any[]) {
  const [handle] = React.useState(() => (fontsLoaded || !fonts || !fonts.length ? null : delayRender('tinystudio-fonts')));
  React.useEffect(() => {
    if (!handle) return;
    Promise.all(fonts.map((f) => new FontFace(f.family, 'url(' + f.url + ')').load().then((ff) => (document as any).fonts.add(ff)).catch(() => null))).then(() => {
      fontsLoaded = true;
      continueRender(handle);
    });
  }, [handle]);
}

const Text = ({c}: any) => {
  const s = c.style || {};
  const v = s.valign === 'top' ? 'flex-start' : s.valign === 'bottom' ? 'flex-end' : 'center';
  const h = s.align === 'right' ? 'flex-end' : s.align === 'left' ? 'flex-start' : 'center';
  return (
    <AbsoluteFill style={{display: 'flex', flexDirection: 'row', alignItems: v, justifyContent: h, padding: s.pad == null ? 90 : s.pad}}>
      <div style={{
        fontFamily: s.font ? '"' + s.font + '", "Segoe UI", Tahoma, sans-serif' : '"Segoe UI", Tahoma, sans-serif',
        fontSize: s.size || 72, fontWeight: s.weight || 700, color: s.color || '#ffffff',
        background: s.bg || 'transparent', padding: s.bg ? '0.22em 0.6em' : 0, borderRadius: s.radius || 0,
        direction: 'rtl', textAlign: 'center', lineHeight: 1.4, whiteSpace: 'pre-wrap', maxWidth: '100%',
        WebkitTextStroke: s.stroke ? (s.strokeW || 3) + 'px ' + s.stroke : undefined,
        paintOrder: 'stroke fill',
        textShadow: s.shadow ? '0 6px 24px rgba(0,0,0,0.55)' : undefined,
      } as any}>{c.text}</div>
    </AbsoluteFill>
  );
};

const Layer = ({c, ctx}: any) => {
  const local = useCurrentFrame();
  const p = propsAt(c, local);
  const fx = c.fx || {};
  const fl = [p.brightness !== 1 ? 'brightness(' + p.brightness + ')' : '', p.contrast !== 1 ? 'contrast(' + p.contrast + ')' : '', p.saturate !== 1 ? 'saturate(' + p.saturate + ')' : '', p.blur > 0 ? 'blur(' + p.blur + 'px)' : ''];
  if (fx.hue) fl.push('hue-rotate(' + (fx.hue.deg || 0) + 'deg)');
  if (fx.gray) fl.push('grayscale(' + (fx.gray.a == null ? 1 : fx.gray.a) + ')');
  if (fx.sepia) fl.push('sepia(' + (fx.sepia.a == null ? 0.8 : fx.sepia.a) + ')');
  if (fx.invert) fl.push('invert(' + (fx.invert.a == null ? 1 : fx.invert.a) + ')');
  if (fx.shadow) fl.push('drop-shadow(' + (fx.shadow.x || 0) + 'px ' + (fx.shadow.y == null ? 10 : fx.shadow.y) + 'px ' + (fx.shadow.blur == null ? 18 : fx.shadow.blur) + 'px rgba(0,0,0,' + (fx.shadow.a == null ? 0.5 : fx.shadow.a) + '))');
  if (fx.glow) fl.push('drop-shadow(0 0 ' + (fx.glow.r || 20) + 'px ' + (fx.glow.color || '#ffe9a0') + ') drop-shadow(0 0 ' + (fx.glow.r || 20) / 2 + 'px ' + (fx.glow.color || '#ffe9a0') + ')');
  const filter = fl.filter(Boolean).join(' ');
  let extra = '';
  if (fx.shake && fx.shake.amp) {
    const w = ((fx.shake.freq || 6) / (ctx.fps || 30)) * Math.PI * 2;
    const a = fx.shake.amp;
    extra += ' translate(' + (Math.sin(local * w) * 0.6 + Math.sin(local * w * 1.7 + 1.3) * 0.4) * a + 'px,' + (Math.sin(local * w * 1.3 + 2.1) * 0.6 + Math.sin(local * w * 2.3 + 0.4) * 0.4) * a + 'px)';
  }
  if (fx.kenburns) {
    const k = clamp01(local / Math.max(1, c.dur - 1));
    const kb = (fx.kenburns.from == null ? 1 : fx.kenburns.from) + ((fx.kenburns.to == null ? 1.15 : fx.kenburns.to) - (fx.kenburns.from == null ? 1 : fx.kenburns.from)) * k;
    extra += ' translate(' + (fx.kenburns.x || 0) * k + 'px,' + (fx.kenburns.y || 0) * k + 'px) scale(' + kb + ')';
  }
  if (fx.flip) extra += ' scale(' + (fx.flip.h ? -1 : 1) + ',' + (fx.flip.v ? -1 : 1) + ')';
  const cr = fx.crop || {};
  const crop = [cr.t || 0, cr.r || 0, cr.b || 0, cr.l || 0];
  if (p.wipe != null) crop[1] = Math.max(crop[1], (1 - p.wipe) * 100);
  const style: any = {
    position: 'absolute', inset: 0, transformOrigin: '50% 50%', opacity: p.opacity, filter: filter || undefined,
    transform: 'translate(' + p.x + 'px,' + p.y + 'px) translate(' + (p.tx || 0) + '%,' + (p.ty || 0) + '%) rotate(' + p.rotation + 'deg) scale(' + p.scale + ')' + extra,
    clipPath: crop.some((v) => v > 0) ? 'inset(' + crop.map((v) => v + '%').join(' ') + ')' : undefined,
  };
  let inner: any = null;
  if (c.type === 'shot') inner = ctx.renderShot(c, local, ctx);
  else if (c.type === 'solid') inner = <AbsoluteFill style={{background: c.color || '#000'}} />;
  else if (c.type === 'image') inner = <Img src={ctx.url(c.src)} style={{width: '100%', height: '100%', objectFit: c.fit || 'contain'}} />;
  else if (c.type === 'text') inner = <Text c={c} />;
  else if (c.type === 'video') {
    const V: any = getRemotionEnvironment().isRendering ? OffthreadVideo : Video;
    inner = <V src={ctx.url(c.src)} startFrom={Math.max(0, Math.round(c.in || 0))} playbackRate={c.speed || 1} muted={!!c.mute || ctx.mutedTrack(c.track)} volume={(f: number) => gain(c, f) * (ctx.trackGain ? ctx.trackGain(c.track) : 1)} style={{width: '100%', height: '100%', objectFit: c.fit || 'contain'}} />;
  }
  const lb = fx.letterbox ? fx.letterbox.pct || 12 : 0;
  return (
    <div style={style}>
      {inner}
      {fx.tint ? <AbsoluteFill style={{background: fx.tint.color || '#3a6aa8', mixBlendMode: (fx.tint.mode || 'color') as any, opacity: fx.tint.a == null ? 0.35 : fx.tint.a}} /> : null}
      {fx.vignette ? <AbsoluteFill style={{background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) ' + (fx.vignette.size == null ? 60 : fx.vignette.size * 100) + '%, rgba(0,0,0,' + (fx.vignette.a == null ? 0.65 : fx.vignette.a) + ') 100%)'}} /> : null}
      {lb ? <><div style={{position: 'absolute', left: 0, right: 0, top: 0, height: lb + '%', background: '#000'}} /><div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: lb + '%', background: '#000'}} /></> : null}
    </div>
  );
};

// تعديلات العناصر على مستوى الحلقة كلها ('*') تندمج ويا تعديلات كل لقطة
function mergeEl(g: any, s: any) {
  if (!g) return s || null;
  const out: any = {...(s || {})};
  for (const k of Object.keys(g)) {
    if (k.startsWith('__')) continue;
    const a = g[k];
    const b = out[k];
    out[k] = b ? {...a, ...b, props: {...(a.props || {}), ...(b.props || {})}, fx: a.fx || b.fx ? {...(a.fx || {}), ...(b.fx || {})} : undefined} : a;
  }
  return out;
}

export const EditComp = ({edl, ctx}: any) => {
  useFonts(ctx.fonts);
  if (!edl) return <AbsoluteFill style={{background: '#000'}} />;
  const tracks = edl.tracks || [];
  const clips = edl.clips || [];
  const solo = tracks.some((t: any) => t.kind === 'audio' && t.solo);
  const muted = new Set(tracks.filter((t: any) => t.muted || (solo && t.kind === 'audio' && !t.solo)).map((t: any) => t.id));
  const els = edl.elements || {};
  const tgain: any = Object.fromEntries(tracks.map((t: any) => [t.id, db(t.vol || 0)]));
  const full = {...ctx, mutedTrack: (id: string) => muted.has(id), trackGain: (id: string) => (tgain[id] == null ? 1 : tgain[id]), elements: els, elementsFor: (ref: string) => mergeEl(els['*'], els[ref])};
  const expanded = expandTransitions({...edl, clips: clips.filter((c: any) => !c.disabled)});
  const vids = tracks.filter((t: any) => t.kind === 'video' && !t.hidden).slice().reverse();
  const auds = tracks.filter((t: any) => t.kind === 'audio' && !muted.has(t.id));
  const seq = (c: any, child: any) => (
    <Sequence key={c.id} from={Math.round(c.start)} durationInFrames={Math.max(1, Math.round(c.dur))} layout="none">{child}</Sequence>
  );
  return (
    <AbsoluteFill style={{background: edl.background || '#000', overflow: 'hidden'}}>
      {vids.map((t: any) => (
        <React.Fragment key={t.id}>{expanded.filter((c: any) => c.track === t.id && c.type !== 'audio').sort((a: any, b: any) => a.start - b.start).map((c: any) => seq(c, <Layer c={c} ctx={full} />))}</React.Fragment>
      ))}
      {auds.map((t: any) => (
        <React.Fragment key={t.id}>{clips.filter((c: any) => c.track === t.id && c.type === 'audio' && !c.disabled).map((c: any) => seq(c, <Audio src={ctx.url(c.src)} startFrom={Math.round(c.in || 0)} playbackRate={c.speed || 1} volume={(f: number) => gain(c, f) * full.trackGain(c.track)} />))}</React.Fragment>
      ))}
    </AbsoluteFill>
  );
};
`;

const imp = (p) => JSON.stringify(p.replace(/\\/g, '/'));

// كود يعرّف: FPS, W, H, BASE (لقطات الكود الأصلية), renderShot(c, local)
function sourceBlock(target) {
  if (target.kind === 'film') {
    const src = path.join(target.engineDir, 'src');
    const gate = target.fontGate ? `import {FontGate} from ${imp(target.fontGate)};` : 'const FontGate: any = null;';
    return `
import {ShotScope} from './tsjsx';
import {FILMS} from ${imp(path.join(src, 'films', 'index.ts'))};
import {filmFrames, shotTable} from ${imp(path.join(src, 'kit', 'film.tsx'))};
import * as STYLE from ${imp(path.join(src, 'kit', 'style.ts'))};
${gate}
const SLUG = ${JSON.stringify(target.slug)};
const S: any = STYLE;
export const FILM: any = (FILMS as any[]).find((f) => f.id === SLUG || f.id.replace(/_/g, '-') === SLUG) || null;
export const FPS = S.FPS || 60, W = S.W || 1920, H = S.H || 1080;
export const MISSING = FILM ? '' : 'الفيلم «' + SLUG + '» لسه مو مسجّل بمحرك القناة. يظهر هنا أول ما Claude يسجّله (fork_film.py --register).';
export const BASE = FILM ? shotTable(FILM).map((s: any) => ({id: s.id, dur: s.to - s.from + 1})) : [];
const MAP: any = FILM ? Object.fromEntries(FILM.shots.map((s: any) => [s.id, s])) : {};
export function renderShot(c: any, local: number, ctx: any) {
  const s = MAP[c.ref];
  if (!s) return <AbsoluteFill style={{background: '#1a1013', color: '#ff9b9b', fontSize: 48, display: 'grid', placeItems: 'center'}}>{'لقطة مفقودة: ' + c.ref}</AbsoluteFill>;
  const C = s.C;
  const lf = c.reverse ? Math.max(0, c.dur - 1 - local) : local;
  const t = Math.max(0, (c.in || 0) + lf * (c.speed || 1)) / FPS;
  const ov = ctx && ctx.elementsFor ? ctx.elementsFor(c.ref) : ctx && ctx.elements ? ctx.elements[c.ref] : null;
  const el = <ShotScope refId={c.ref} ov={ov} t={t} fps={FPS} dur={s.to - s.from + 1} url={ctx && ctx.url} img={Img}><C t={t} /></ShotScope>;
  return FontGate ? <FontGate>{el}</FontGate> : el;
}
`;
  }
  return `
import {shots as SHOTS} from ${imp(path.join(target.projectDir, 'src', 'shots', 'index.ts'))};
import {Placeholder} from ${imp(path.join(target.projectDir, 'src', 'components', 'Placeholder.tsx'))};
import manifest from ${imp(path.join(target.projectDir, 'tinystudio.json'))};
const M: any = manifest;
export const FPS = M.fps || 30, W = M.width || 1920, H = M.height || 1080;
export const MISSING = '';
export const BASE = (M.shots || []).map((s: any) => ({id: s.id, dur: s.durationInFrames, title: s.title, status: s.status}));
const BYID: any = Object.fromEntries((M.shots || []).map((s: any) => [s.id, s]));
export function renderShot(c: any, local: number, ctx: any) {
  const meta = BYID[c.ref] || {id: c.ref, title: c.label || c.ref, status: 'pending'};
  const Comp: any = SHOTS[meta.component || c.ref];
  if (!Comp) return <Placeholder shot={meta} />;
  return <Sequence from={-Math.max(0, Math.round(c.in || 0))} layout="none"><Comp /></Sequence>;
}
`;
}

function writeWork(work, target) {
  fs.mkdirSync(work, { recursive: true });
  require('./tagger').writeRuntime(work, target.engineDir);
  fs.writeFileSync(path.join(work, 'edit.tsx'), EDIT_TSX);
  fs.writeFileSync(
    path.join(work, 'source.tsx'),
    `import React from 'react';\nimport {AbsoluteFill, Sequence, Img} from 'remotion';\n${sourceBlock(target)}`,
  );
}

// مدخل التصدير: Composition وحدة اسمها TinyEdit مدتها من edit.json
const RENDER_ENTRY = `
import React from 'react';
import {Composition, registerRoot} from 'remotion';
import {EditComp, edlDuration} from './edit';
import {FPS, W, H, renderShot} from './source';

const Wrapper = ({edl, mediaBase, fonts}: any) => (
  <EditComp edl={edl} ctx={{fps: FPS, fonts: fonts || [], url: (p: string) => mediaBase + '/__f/' + encodeURIComponent(p), renderShot}} />
);
const Root = () => (
  <Composition
    id="TinyEdit"
    component={Wrapper as any}
    durationInFrames={FPS}
    fps={FPS}
    width={W}
    height={H}
    defaultProps={{edl: null, mediaBase: '', fonts: []}}
    calculateMetadata={({props}: any) => ({durationInFrames: edlDuration(props.edl), fps: (props.edl && props.edl.fps) || FPS, width: (props.edl && props.edl.width) || W, height: (props.edl && props.edl.height) || H})}
  />
);
registerRoot(Root);
`;

module.exports = { writeWork, RENDER_ENTRY };
