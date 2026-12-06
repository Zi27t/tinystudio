// edit.json: وصف المونتاج (مسارات ومقاطع) لكل حلقة
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TRACKS = () => [
  { id: 'V3', kind: 'video', name: 'نصوص' },
  { id: 'V2', kind: 'video', name: 'طبقات' },
  { id: 'V1', kind: 'video', name: 'اللقطات', main: true },
  { id: 'A1', kind: 'audio', name: 'الصوت' },
  { id: 'A2', kind: 'audio', name: 'موسيقى' },
  { id: 'A3', kind: 'audio', name: 'مؤثرات' },
];

const uid = () => crypto.randomBytes(4).toString('hex');
const signature = (base) => crypto.createHash('sha1').update(JSON.stringify((base || []).map((s) => [s.id, s.dur]))).digest('hex').slice(0, 16);

function shotClips(base) {
  let a = 0;
  return base.map((s) => {
    const c = { id: uid(), track: 'V1', type: 'shot', ref: s.id, label: s.title || s.id, start: a, dur: s.dur, in: 0, speed: 1, srcDur: s.dur };
    a += s.dur;
    return c;
  });
}

// audio: [{file, from (frames), dur (frames)}]
function generate({ fps, width, height, base, audio }) {
  const clips = shotClips(base);
  for (const a of audio || []) {
    clips.push({ id: uid(), track: 'A1', type: 'audio', src: a.file, label: path.basename(a.file), start: a.from || 0, dur: a.dur, in: 0, speed: 1, srcDur: a.dur, volume: 0 });
  }
  return { version: 1, fps, width, height, tracks: TRACKS(), clips, markers: [], base: { sig: signature(base), shots: base.map(({ id, dur }) => ({ id, dur })) }, edited: false };
}

// يبني مسار اللقطات من الكود الجديد ويحافظ على تعديلات كل لقطة (الخصائص والكيفريمات والانتقالات) وعلى باقي المسارات
function rebase(edl, base) {
  const old = new Map();
  for (const c of edl.clips) if (c.track === 'V1' && c.type === 'shot' && !old.has(c.ref)) old.set(c.ref, c);
  const v1 = shotClips(base).map((c) => {
    const o = old.get(c.ref);
    return o ? { ...c, props: o.props, kf: o.kf, tin: o.tin, tout: o.tout } : c;
  });
  return { ...edl, clips: [...edl.clips.filter((c) => !(c.track === 'V1' && c.type === 'shot')), ...v1], base: { sig: signature(base), shots: base.map(({ id, dur }) => ({ id, dur })) } };
}

function load(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function save(file, edl) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(edl, null, 1));
  fs.renameSync(tmp, file);
}

const mediaOf = (edl) => (edl.clips || []).filter((c) => c.src).map((c) => c.src);

module.exports = { generate, rebase, load, save, signature, mediaOf, TRACKS };
