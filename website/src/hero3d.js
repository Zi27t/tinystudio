// واضح برو · المشهد ثلاثي الأبعاد بواجهة الموقع: «استوديو عائم» من واجهة TinyStudio الحقيقية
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

export async function mount(canvas, { reduced = false, onReady } = {}) {
  await Promise.all([document.fonts.load(`600 40px "Plex Arabic"`), document.fonts.load(`500 40px "Plex Arabic"`), document.fonts.load(`600 24px "Jakarta"`)]).catch(() => {});
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  camera.position.set(0, 0.2, 10);

  const key = new THREE.DirectionalLight(0xfff8ee, 1.25);
  key.position.set(-3, 5, 7);
  scene.add(key);
  scene.add(new THREE.AmbientLight(0xfff4e2, 0.3));

  const root = new THREE.Group();
  scene.add(root);

  // الشاشة: لقطة حقيقية من البرنامج على جسم ألمنيوم غامق
  const shot = await new THREE.TextureLoader().loadAsync('/assets/img/app-studio-1600.webp');
  shot.colorSpace = THREE.SRGBColorSpace;
  shot.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const alu = new THREE.MeshPhysicalMaterial({ color: 0x1b1b1f, metalness: 0.6, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.18 });
  const SW = 3.4;
  const SH = SW / 1.6596;
  const monitor = new THREE.Group();
  monitor.add(new THREE.Mesh(new RoundedBoxGeometry(SW + 0.12, SH + 0.12, 0.1, 6, 0.09), alu));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), new THREE.MeshBasicMaterial({ map: shot, alphaMap: roundMask(1024, Math.round(1024 / 1.6596), 26), transparent: true, toneMapped: false }));
  screen.position.z = 0.052;
  monitor.add(screen);
  monitor.position.set(-0.05, 0.22, 0);
  monitor.rotation.set(-0.05, 0.34, 0);

  const white = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.4, sheen: 0.2 });
  const claude = card(1.5, 1.08, 0.06, canvasTex(1500, 1080 * (1500 / 1500) - 0, (g, w, h) => drawClaude(g, w, 720), renderer), white);
  // نسبة الرسم: نرسم على 1500×720 ونمطّها للبطاقة
  claude.children[1].material.map = canvasTex(1500, 720, drawClaude, renderer);
  claude.position.set(1.55, -0.5, 0.95);
  claude.rotation.set(-0.02, 0.2, 0.02);

  const timeline = card(2.4, 0.42, 0.05, canvasTex(1600, 280, drawTimeline, renderer), white, 0.05);
  timeline.position.set(-0.85, -1.28, 0.7);
  timeline.rotation.set(0.02, 0.26, -0.015);

  const voice = card(1.1, 0.34, 0.05, canvasTex(1100, 340, drawVoice, renderer), white, 0.06);
  voice.position.set(1.75, 1.18, 0.55);
  voice.rotation.set(0, 0.18, 0.03);

  // زر التشغيل الذهبي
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
  play.position.set(-1.95, 1.2, 0.85);
  play.rotation.set(0.1, 0.38, 0);

  // كرتين صغيرة: لؤلؤية وذهبية
  const pearl = new THREE.MeshPhysicalMaterial({ color: 0xf4efe6, roughness: 0.16, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 0.6, sheenColor: new THREE.Color('#ffe9c4'), iridescence: 0.25, iridescenceIOR: 1.3 });
  const goldBall = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(GOLD), metalness: 0.55, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05 });
  const s1 = new THREE.Mesh(new THREE.SphereGeometry(0.17, 64, 40), pearl);
  s1.position.set(-2.05, -0.35, 1.25);
  const s2 = new THREE.Mesh(new THREE.SphereGeometry(0.11, 64, 40), goldBall);
  s2.position.set(2.35, -1.3, 0.35);

  // ظل ناعم تحت المشهد
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.7), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false, opacity: 0.45 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0.1, -1.85, 0.3);

  const items = [monitor, claude, timeline, voice, play, s1, s2];
  items.forEach((o, i) => {
    o.userData = { base: o.position.clone(), rot: o.rotation.clone(), phase: i * 1.7, amp: [0.05, 0.07, 0.06, 0.08, 0.09, 0.1, 0.12][i], delay: [0, 0.18, 0.28, 0.36, 0.44, 0.52, 0.58][i] };
    root.add(o);
  });
  scene.add(shadow);

  // ---------- الحجم ----------
  let W = 0;
  let H = 0;
  function resize() {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    W = r.width;
    H = r.height;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.position.z = camera.aspect < 1 ? 10 / Math.max(camera.aspect, 0.62) : 10;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  // ---------- الحركة ----------
  const target = { x: 0, y: 0 };
  const cur = { x: 0, y: 0 };
  if (!reduced)
    window.addEventListener(
      'pointermove',
      (e) => {
        target.x = (e.clientX / innerWidth) * 2 - 1;
        target.y = (e.clientY / innerHeight) * 2 - 1;
      },
      { passive: true },
    );
  const easeOut = (t) => 1 - Math.pow(1 - t, 4);
  const t0 = performance.now();
  let visible = true;
  let raf = 0;
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !raf) raf = requestAnimationFrame(frame);
  }).observe(canvas);
  document.addEventListener('visibilitychange', () => !document.hidden && visible && !raf && (raf = requestAnimationFrame(frame)));

  function frame(now) {
    raf = 0;
    const t = (now - t0) / 1000;
    cur.x += (target.x - cur.x) * 0.045;
    cur.y += (target.y - cur.y) * 0.045;
    const sy = Math.min(1.5, window.scrollY / Math.max(1, innerHeight));
    root.rotation.y = -0.05 + cur.x * 0.16 + (reduced ? 0 : Math.sin(t * 0.25) * 0.04);
    root.rotation.x = 0.04 + cur.y * 0.06 + sy * 0.12;
    root.position.y = sy * 0.9;
    for (const o of items) {
      const u = o.userData;
      const k = reduced ? 1 : easeOut(Math.min(1, Math.max(0, (t - u.delay) / 1.5)));
      const bob = reduced ? 0 : Math.sin(t * 0.9 + u.phase) * u.amp;
      o.position.set(u.base.x, u.base.y + bob - (1 - k) * 0.6, u.base.z - (1 - k) * 1.8);
      o.rotation.set(u.rot.x + (reduced ? 0 : Math.sin(t * 0.6 + u.phase) * 0.02), u.rot.y + (1 - k) * 0.5, u.rot.z);
      o.scale.setScalar(0.88 + 0.12 * k);
    }
    shadow.material.opacity = 0.42 - sy * 0.22;
    renderer.render(scene, camera);
    if (visible && !document.hidden && !(reduced && t > 0.2)) raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
  onReady && onReady();
}
