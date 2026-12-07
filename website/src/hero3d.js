// واضح برو · المشهد ثلاثي الأبعاد بواجهة الموقع: الشاشة تقوم ويا السكرول وتبدأ جولة على أجزاء واجهة TinyStudio الحقيقية
// ينبني بـ esbuild إلى public/assets/js/hero3d.js
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const FONT = '"Plex Arabic", "Segoe UI", Tahoma, sans-serif';
const INK = '#17171a';
const GOLD = '#e5a84f';
const CLAY = '#d97757';

// ---------- رسم البطاقات على canvas (نص عربي من اليمين) ----------
function canvasTex(w, h, draw, renderer) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.direction = 'rtl';
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
function roundMask(w, h, r) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff';
  rr(g, 0, 0, w, h, r);
  g.fill();
  return new THREE.CanvasTexture(c);
}

function drawClaude(g, w, h) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, h);
  const pad = 64;
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  // الرأس
  g.fillStyle = CLAY;
  g.font = `600 46px ${FONT}`;
  g.fillText('✻', w - pad, 88);
  g.fillStyle = INK;
  g.font = `600 44px ${FONT}`;
  g.fillText('Claude', w - pad - 52, 90);
  g.fillStyle = '#8c887f';
  g.font = `500 30px ${FONT}`;
  g.textAlign = 'left';
  g.fillText('السياق 184K / 1M', pad, 90);
  g.textAlign = 'right';
  // رسالة المستخدم
  g.fillStyle = '#f3f1ec';
  rr(g, pad + 150, 150, w - pad * 2 - 150, 92, 26);
  g.fill();
  g.fillStyle = INK;
  g.font = `500 34px ${FONT}`;
  g.fillText('كبّر فقاعة الكلام قليلًا', w - pad - 30, 197);
  // التفكير
  g.fillStyle = CLAY;
  g.font = `500 30px ${FONT}`;
  g.fillText('✻', w - pad, 296);
  g.fillStyle = '#8c887f';
  g.font = `italic 500 30px ${FONT}`;
  g.fillText('يقرأ كود اللقطة ليعرف الحجم الحالي…', w - pad - 40, 298);
  // الخطة
  g.strokeStyle = 'rgba(23,23,26,0.1)';
  g.lineWidth = 3;
  g.fillStyle = '#fbfaf7';
  rr(g, pad, 352, w - pad * 2, 250, 26);
  g.fill();
  g.stroke();
  const items = [
    ['قراءة كود اللقطة 03', 'done'],
    ['دخول المؤرخ من اليمين', 'done'],
    ['تكبير فقاعة الكلام', 'now'],
  ];
  items.forEach(([t, st], i) => {
    const y = 410 + i * 66;
    const bx = w - pad - 34 - 32;
    if (st === 'done') {
      g.fillStyle = '#34a86a';
      rr(g, bx, y - 16, 32, 32, 9);
      g.fill();
      g.strokeStyle = '#fff';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(bx + 8, y);
      g.lineTo(bx + 14, y + 7);
      g.lineTo(bx + 25, y - 7);
      g.stroke();
      g.fillStyle = '#9b978e';
      g.font = `500 32px ${FONT}`;
    } else {
      g.strokeStyle = GOLD;
      g.lineWidth = 4;
      rr(g, bx, y - 16, 32, 32, 9);
      g.stroke();
      g.fillStyle = GOLD;
      g.beginPath();
      g.arc(bx + 16, y, 7, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = INK;
      g.font = `600 32px ${FONT}`;
    }
    g.fillText(t, bx - 22, y + 2);
    if (st === 'done') {
      const tw = g.measureText(t).width;
      g.strokeStyle = 'rgba(23,23,26,0.28)';
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(bx - 22, y + 3);
      g.lineTo(bx - 22 - tw, y + 3);
      g.stroke();
    }
  });
  // سطر الحالة
  g.fillStyle = CLAY;
  g.font = `600 32px ${FONT}`;
  g.fillText('✻ يكبّر فقاعة الكلام', w - pad, 662);
  g.fillStyle = '#a19d94';
  g.font = `500 28px ${FONT}`;
  g.textAlign = 'left';
  g.fillText('8ث · Esc للإيقاف', pad, 664);
}

function drawTimeline(g, w, h) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, h);
  g.direction = 'ltr';
  const pad = 40;
  // المسطرة
  g.fillStyle = '#b5b1a8';
  g.font = `500 22px "Jakarta", ${FONT}`;
  g.textAlign = 'left';
  for (let i = 0; i < 6; i++) g.fillText(`00:0${i * 2}`, pad + i * ((w - pad * 2) / 5) - 4, 40);
  // اللقطات
  const shots = [0.0, 0.21, 0.39, 0.62];
  const ws = [0.2, 0.17, 0.22, 0.2];
  const tw = w - pad * 2;
  shots.forEach((s, i) => {
    g.fillStyle = ['#dfe6ff', '#e3e9ff', '#dce4ff', '#e6ebff'][i];
    rr(g, pad + s * tw, 70, ws[i] * tw - 8, 78, 14);
    g.fill();
    g.fillStyle = '#4a63c8';
    g.font = `600 24px "Jakarta", ${FONT}`;
    g.fillText(`0${i + 1}`, pad + s * tw + 16, 100);
  });
  // الصوت
  g.fillStyle = '#e4f3ea';
  rr(g, pad, 164, tw, 74, 14);
  g.fill();
  g.fillStyle = '#3f9a67';
  for (let x = pad + 14; x < pad + tw - 14; x += 7) {
    const a = Math.abs(Math.sin(x * 0.045) * Math.cos(x * 0.013)) * 26 + 4;
    g.fillRect(x, 201 - a, 3, a * 2);
  }
  // المؤشر
  g.fillStyle = '#e0483e';
  g.fillRect(pad + tw * 0.46, 54, 3.5, 196);
  g.beginPath();
  g.arc(pad + tw * 0.46 + 1.75, 54, 9, 0, Math.PI * 2);
  g.fill();
}

function drawVoice(g, w, h) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, h);
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  // دائرة المايكروفون
  g.fillStyle = '#e0483e';
  g.beginPath();
  g.arc(w - 70, h / 2, 40, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#fff';
  g.lineWidth = 5;
  g.lineCap = 'round';
  rr(g, w - 80, h / 2 - 24, 20, 32, 10);
  g.stroke();
  g.beginPath();
  g.arc(w - 70, h / 2 + 2, 16, 0.15 * Math.PI, 0.85 * Math.PI);
  g.stroke();
  g.fillStyle = INK;
  g.font = `600 34px ${FONT}`;
  g.fillText('ملاحظة بالصوت', w - 130, h / 2 - 2);
  // موجة
  g.fillStyle = '#e0483e';
  for (let i = 0; i < 16; i++) {
    const a = 8 + Math.abs(Math.sin(i * 1.3)) * 22;
    rr(g, 40 + i * 13, h / 2 - a / 2, 6, a, 3);
    g.fill();
  }
}

function shadowTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(60,45,20,0.55)');
  gr.addColorStop(0.5, 'rgba(60,45,20,0.18)');
  gr.addColorStop(1, 'rgba(60,45,20,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

// بطاقة: جسم مستدير + وجه عليه الرسم
function card(w, h, d, tex, bodyMat, r = 0.06) {
  const grp = new THREE.Group();
  const body = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 5, r), bodyMat);
  grp.add(body);
  if (tex) {
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(w - r * 0.9, h - r * 0.9),
      new THREE.MeshBasicMaterial({ map: tex, alphaMap: roundMask(512, Math.round((512 * (h - r)) / (w - r)), Math.round(512 * (r / w)) * 0.9 + 6), transparent: true, toneMapped: false }),
    );
    face.position.z = d / 2 + 0.002;
    grp.add(face);
  }
  return grp;
}

// ---------- الجولة: مناطق الواجهة على الشاشة (u,v من 0 إلى 1، من اليسار والأعلى) ----------
const REG = {
  full: [0, 0, 1, 1],
  preview: [0.004, 0.103, 0.634, 0.694],
  claude: [0.636, 0.103, 0.999, 0.694],
  timeline: [0.0, 0.698, 0.634, 0.999],
  media: [0.636, 0.698, 0.999, 0.999],
};
// نقاط ثابتة على السكرول: وين تكون الكاميرا
const KF = [
  [0.2, REG.full],
  [0.27, REG.full],
  [0.34, REG.preview],
  [0.43, REG.preview],
  [0.5, REG.claude],
  [0.59, REG.claude],
  [0.66, REG.timeline],
  [0.75, REG.timeline],
  [0.82, REG.media],
  [0.9, REG.media],
  [0.97, REG.full],
];
const SEGS = [
  [0.31, 0.465],
  [0.465, 0.625],
  [0.625, 0.785],
  [0.785, 0.93],
];
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - Math.pow(1 - t, 4);
const easeIn = (t) => t * t * t;

function rectAt(p, out) {
  if (p <= KF[0][0]) return out.splice(0, 4, ...KF[0][1]), out;
  for (let i = 0; i < KF.length - 1; i++) {
    const [a, ra] = KF[i];
    const [b, rb] = KF[i + 1];
    if (p >= a && p <= b) {
      const t = smoother((p - a) / (b - a));
      for (let j = 0; j < 4; j++) out[j] = lerp(ra[j], rb[j], t);
      return out;
    }
  }
  out.splice(0, 4, ...KF[KF.length - 1][1]);
  return out;
}
const segAt = (p) => SEGS.findIndex(([a, b]) => p >= a && p < b);

function glareTex() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 512, 256);
  gr.addColorStop(0, 'rgba(255,255,255,0)');
  gr.addColorStop(0.42, 'rgba(255,255,255,0)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.55)');
  gr.addColorStop(0.62, 'rgba(255,255,255,0)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 512, 256);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

export async function mount(canvas, { track, onFrame, layout, onPlay, onReady } = {}) {
  await Promise.all([document.fonts.load(`600 40px "Plex Arabic"`), document.fonts.load(`500 40px "Plex Arabic"`), document.fonts.load(`600 24px "Jakarta"`)]).catch(() => {});
  const small = Math.min(innerWidth, innerHeight) < 700;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.75 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  camera.position.set(0, 0, 10);

  const key = new THREE.DirectionalLight(0xfff8ee, 1.25);
  key.position.set(-3, 5, 7);
  scene.add(key);
  scene.add(new THREE.AmbientLight(0xfff4e2, 0.3));

  const root = new THREE.Group();
  scene.add(root);

  // ---------- الشاشة ----------
  const loader = new THREE.TextureLoader();
  const prepTex = (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  };
  const shot = prepTex(await loader.loadAsync(small ? '/assets/img/app-studio-1600.webp' : '/assets/img/app-studio-2400.webp'));
  const alu = new THREE.MeshPhysicalMaterial({ color: 0x1b1b1f, metalness: 0.6, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.18 });
  const SW = 3.4;
  const SH = SW / 1.6596;
  const monitor = new THREE.Group();
  monitor.add(new THREE.Mesh(new RoundedBoxGeometry(SW + 0.12, SH + 0.12, 0.1, 6, 0.09), alu));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), new THREE.MeshBasicMaterial({ map: shot, alphaMap: roundMask(1024, Math.round(1024 / 1.6596), 22), transparent: true, toneMapped: false }));
  screen.position.z = 0.052;
  monitor.add(screen);
  const glare = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), new THREE.MeshBasicMaterial({ map: glareTex(), transparent: true, depthWrite: false, opacity: 0.2, toneMapped: false }));
  glare.position.z = 0.056;
  monitor.add(glare);
  root.add(monitor);

  // ---------- البطاقات العائمة ----------
  const white = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.4, sheen: 0.2 });
  const claude = card(1.5, 1.08, 0.06, canvasTex(1500, 1080, (g, w) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, 1080); g.translate(0, 180); drawClaude(g, w, 720); }, renderer), white);
  const timeline = card(2.4, 0.42, 0.05, canvasTex(1600, 280, drawTimeline, renderer), white, 0.05);
  const voice = card(1.1, 0.34, 0.05, canvasTex(1100, 340, drawVoice, renderer), white, 0.06);
  const play = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.13, 72, 1), new THREE.MeshPhysicalMaterial({ color: new THREE.Color(GOLD), metalness: 0.25, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 }));
  disc.rotation.x = Math.PI / 2;
  play.add(disc);
  const tri = new THREE.Shape();
  tri.moveTo(-0.09, -0.13);
  tri.lineTo(0.15, 0);
  tri.lineTo(-0.09, 0.13);
  tri.closePath();
  const triMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(tri, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 3 }), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.3, clearcoat: 0.6 }));
  triMesh.position.z = 0.066;
  play.add(triMesh);
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.43, 72), new THREE.MeshBasicMaterial({ color: new THREE.Color(GOLD), transparent: true, opacity: 0, depthWrite: false }));
  play.add(halo);
  const pearl = new THREE.MeshPhysicalMaterial({ color: 0xf4efe6, roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 0.6, sheenColor: new THREE.Color('#ffe9c4'), iridescence: 0.25, iridescenceIOR: 1.3 });
  const goldBall = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(GOLD), metalness: 0.55, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 });
  const s1 = new THREE.Mesh(new THREE.SphereGeometry(0.17, 64, 40), pearl);
  const s2 = new THREE.Mesh(new THREE.SphereGeometry(0.11, 64, 40), goldBall);
  const items = [claude, voice, play, timeline, s1, s2];
  items.forEach((o, i) => {
    o.userData = { i, base: new THREE.Vector3(), rot: new THREE.Euler(), s: 1, show: true, phase: i * 1.7, amp: [0.07, 0.08, 0.09, 0.06, 0.1, 0.12][i], delay: [0.2, 0.3, 0.38, 0.26, 0.46, 0.52][i], hv: 0 };
    root.add(o);
  });

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false, opacity: 0.4 }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);

  // ---------- الحجم والتوزيع ----------
  let W = 1;
  let H = 1;
  let VW = 1;
  let VH = 1;
  let L = { introTop: 500, capH: 180, navH: 86 };
  const F = { x: 0, y: 0, s: 1 };
  const I = { x: 0, y: 0, s: 1, rx: -0.5 };
  const T = { x: 0, y: 0, s: 1 };
  const R = [0, 0, 1, 1];

  function fitRect(r, out) {
    const [u0, v0, u1, v1] = r;
    const full = u1 - u0 > 0.99 && v1 - v0 > 0.99;
    const pad = full ? 0.08 : 0.025;
    const rw = (u1 - u0) * SW + pad * 2;
    const rh = (v1 - v0) * SH + pad * 2;
    const cx = ((u0 + u1) / 2 - 0.5) * SW;
    const cy = (0.5 - (v0 + v1) / 2) * SH;
    const k = VH / H;
    const top = (L.navH + 6) * k;
    const bottom = (L.capH + 6) * k;
    const side = (W < 700 ? 12 : 44) * k;
    const s = Math.min((VW - side * 2) / rw, (VH - top - bottom) / rh);
    out.s = s;
    out.x = -cx * s;
    out.y = (bottom - top) / 2 - cy * s;
    return out;
  }

  function place(o, x, y, z, rx, ry, rz, s, show = true) {
    const u = o.userData;
    u.base.set(x, y, z);
    u.rot.set(rx, ry, rz);
    u.s = s;
    u.show = show;
  }

  function resize() {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    W = r.width;
    H = r.height;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    VH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    VW = VH * camera.aspect;
    L = layout ? layout() : L;
    fitRect(REG.full, F);
    // البداية: الشاشة مايلة لورا وتطلّ من تحت النص
    I.s = F.s * (W / H > 1.2 ? 0.98 : 1.04);
    I.rx = W / H > 1.2 ? -0.52 : -0.42;
    const k = VH / H;
    const topY = VH / 2 - L.introTop * k;
    I.y = topY - (SH / 2 + 0.06) * I.s * Math.cos(I.rx);
    I.x = 0;

    // البطاقات على جانبي النص (إذا أكو مكان)
    const textHalf = Math.min(400, W * 0.36);
    const avail = W / 2 - textHalf - 28;
    const side = avail >= 150 && W / H > 1.15;
    if (side) {
      const cw = Math.min(avail - 30, 300);
      place(claude, (W / 2 - 64 - cw / 2) * k, VH * 0.03, 0.8, -0.02, -0.34, 0.02, (cw * k) / 1.5);
      const vw = Math.min(avail * 0.85, 230);
      place(voice, -(W / 2 - 66 - vw / 2) * k, VH * 0.17, 0.5, 0, 0.32, -0.03, (vw * k) / 1.1);
      const pr = Math.min(avail * 0.3, 62);
      place(play, -(W / 2 - 70 - pr) * k, -VH * 0.08, 1.0, 0.1, 0.38, 0, (pr * k) / 0.36);
      const tw = Math.min(avail * 1.7, 440);
      place(timeline, (W / 2 - 40 - tw / 2) * k, -VH * 0.31, 1.3, 0.04, -0.26, 0.015, (tw * k) / 2.4);
      place(s1, -(W / 2 - avail * 0.55) * k, VH * 0.36, 0.3, 0, 0, 0, 1);
      place(s2, (W / 2 - avail * 0.3) * k, -VH * 0.13, 0.2, 0, 0, 0, 1);
    } else {
      // شاشة ضيقة: زر التشغيل على زاوية الشاشة وكرة وحدة
      const mTop = I.y + (SH / 2) * I.s * Math.cos(I.rx);
      const pr = Math.min(W * 0.09, 40);
      place(play, -(SW / 2) * I.s * 0.78, mTop + 0.05, 1.4, 0.1, 0.38, 0, (pr * k) / 0.36);
      place(s1, (SW / 2) * I.s * 0.8, mTop + 0.3, 0.6, 0, 0, 0, 0.8);
      place(claude, 0, 0, 0, 0, 0, 0, 1, false);
      place(voice, 0, 0, 0, 0, 0, 0, 1, false);
      place(timeline, 0, 0, 0, 0, 0, 0, 1, false);
      place(s2, 0, 0, 0, 0, 0, 0, 1, false);
    }
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  // ---------- التفاعل ----------
  const target = { x: 0, y: 0 };
  const cur = { x: 0, y: 0 };
  const mouse = new THREE.Vector2(-9, -9);
  let hasMouse = false;
  window.addEventListener(
    'pointermove',
    (e) => {
      target.x = (e.clientX / innerWidth) * 2 - 1;
      target.y = (e.clientY / innerHeight) * 2 - 1;
      if (e.pointerType === 'mouse') {
        const r = canvas.getBoundingClientRect();
        mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        hasMouse = true;
      }
    },
    { passive: true },
  );
  const ray = new THREE.Raycaster();
  let hovered = null;
  canvas.addEventListener('click', () => hovered === play && onPlay && onPlay());

  // ---------- الحركة ----------
  const t0 = performance.now();
  let last = t0;
  let visible = true;
  let raf = 0;
  let ps = -1;
  let k = 0;
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !raf) raf = requestAnimationFrame(frame);
  }).observe(track);
  document.addEventListener('visibilitychange', () => !document.hidden && visible && !raf && (raf = requestAnimationFrame(frame)));

  const v3 = new THREE.Vector3();
  const corners = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ];
  function projRect(r) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [a, b] of corners) {
      v3.set((lerp(r[0], r[2], a) - 0.5) * SW, (0.5 - lerp(r[1], r[3], b)) * SH, 0.053);
      v3.applyMatrix4(screen.matrixWorld).project(camera);
      const x = ((v3.x + 1) / 2) * W;
      const y = ((1 - v3.y) / 2) * H;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  const state = { p: 0, seg: -1, rect: null };
  let ready = false;
  function frame(now) {
    raf = 0;
    const t = (now - t0) / 1000;
    const dt = Math.min(0.25, (now - last) / 1000); // أجهزة بطيئة: التنعيم ما يتأخر
    last = now;
    // مكان السكرول داخل المقطع المثبّت (ويا تنعيم خفيف)
    const tr = track.getBoundingClientRect();
    const pt = clamp01(-tr.top / Math.max(1, tr.height - innerHeight));
    ps = ps < 0 ? pt : ps + (pt - ps) * (1 - Math.exp(-dt * 9));
    if (Math.abs(pt - ps) < 0.0004) ps = pt;
    k = smooth(0, 0.2, ps);
    cur.x += (target.x - cur.x) * (1 - Math.exp(-dt * 3));
    cur.y += (target.y - cur.y) * (1 - Math.exp(-dt * 3));

    root.rotation.y = cur.x * (0.1 * (1 - k) + 0.012);
    root.rotation.x = cur.y * (0.045 * (1 - k) + 0.008);

    // الشاشة: من مايلة إلى مواجهة، ثم الكاميرا تمر على أجزائها
    fitRect(rectAt(ps, R), T);
    const enter = easeOut(clamp01((t - 0.05) / 1.6));
    const ke = smoother(k);
    monitor.scale.setScalar(lerp(I.s, T.s, ke) * (0.94 + 0.06 * enter));
    monitor.position.set(lerp(I.x, T.x, ke), lerp(I.y, T.y, ke) - (1 - enter) * 0.9 + Math.sin(t * 0.8) * 0.03 * (1 - k), lerp(0, 0, ke));
    monitor.rotation.set(lerp(I.rx, 0, ke) - (1 - enter) * 0.2, 0, 0);
    glare.material.opacity = 0.2 * (1 - k);
    glare.material.map.offset.x = -cur.x * 0.18 + 0.1;
    // ظل تحت الشاشة بالبداية فقط
    const sh = monitor.scale.x;
    shadow.position.set(monitor.position.x, monitor.position.y - (SH / 2) * sh * Math.cos(monitor.rotation.x) - 0.15, 0.4);
    shadow.scale.set(SW * sh * 1.25, 1.6 * sh, 1);
    shadow.material.opacity = 0.42 * (1 - k) * enter;
    shadow.visible = k < 0.99;

    // تحويم الماوس على البطاقات
    let hit = null;
    if (hasMouse && k < 0.4) {
      ray.setFromCamera(mouse, camera);
      const hits = ray.intersectObjects(items.filter((o) => o.visible), true);
      if (hits.length) {
        let o = hits[0].object;
        while (o && !items.includes(o)) o = o.parent;
        hit = o;
      }
    }
    if (hit !== hovered) {
      hovered = hit;
      canvas.classList.toggle('pointer', hovered === play);
    }

    // البطاقات: تدخل بالبداية، وتطير قدّام الكاميرا ويا السكرول
    for (const o of items) {
      const u = o.userData;
      if (!u.show) {
        o.visible = false;
        continue;
      }
      const e = easeOut(clamp01((t - u.delay) / 1.4));
      const kc = easeIn(smooth(0.004 + u.i * 0.012, 0.17 + u.i * 0.012, ps));
      o.visible = kc < 0.999;
      if (!o.visible) continue;
      u.hv += ((hovered === o ? 1 : 0) - u.hv) * (1 - Math.exp(-dt * 10));
      const bob = Math.sin(t * 0.9 + u.phase) * u.amp;
      const dir = Math.sign(u.base.x) || 1;
      o.position.set(
        u.base.x + kc * (dir * VW * 0.45 + u.base.x * 0.6),
        u.base.y + bob - (1 - e) * 0.7 + kc * VH * 0.35,
        u.base.z - (1 - e) * 2 + kc * 6 + u.hv * 0.35,
      );
      o.rotation.set(u.rot.x + Math.sin(t * 0.6 + u.phase) * 0.025 - u.hv * cur.y * 0.15, u.rot.y + (1 - e) * 0.6 + kc * dir * 0.8 + u.hv * cur.x * 0.2, u.rot.z + kc * dir * 0.4);
      o.scale.setScalar(u.s * (0.86 + 0.14 * e) * (1 + u.hv * 0.05));
    }
    // زر التشغيل ينبض حتى ينضغط
    const pulse = (Math.sin(t * 2.4) + 1) / 2;
    halo.material.opacity = (0.15 + 0.35 * pulse + play.userData.hv * 0.4) * (1 - k);
    halo.scale.setScalar(1 + pulse * 0.12 + play.userData.hv * 0.1);

    renderer.render(scene, camera);

    // للصفحة: وين وصلنا، وأي جزء من الواجهة عليه الضوء
    state.p = ps;
    state.seg = segAt(ps);
    state.rect = state.seg >= 0 ? projRect(R) : null;
    onFrame && onFrame(state);
    if (!ready) {
      ready = true;
      onReady && onReady();
      // صورة أوضح للجولة بعد ما يستقر المشهد
      if (!small)
        setTimeout(() => {
          loader.loadAsync('/assets/img/app-studio-3120.webp').then((t2) => {
            screen.material.map = prepTex(t2);
            screen.material.needsUpdate = true;
            shot.dispose();
          }, () => {});
        }, 1800);
    }
    if (visible && !document.hidden) raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
}
