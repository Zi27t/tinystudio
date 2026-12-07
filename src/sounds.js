// TinyStudio 1.0: مكتبة الصوتيات المجانية (موسيقى ومؤثرات برخص تسمح بالاستخدام التجاري)
// البحث عن طريق سيرفر TinyStudio (Openverse: Jamendo وFreesound وغيرها)، والملفات تنزل وتنحفظ بجهازك
const SND = { type: 'music', q: '', page: 1, pages: 0, items: [], loading: false, opened: false, err: '', playing: null, busy: new Map(), seq: 0 };
const sndAudio = new Audio();
const SND_CHIPS = {
  music: [['هادئة', 'calm'], ['وثائقي', 'documentary'], ['ملحمية', 'epic cinematic'], ['حزينة', 'sad piano'], ['تشويق', 'suspense'], ['فرحة', 'happy'], ['شرقية', 'oriental'], ['أطفال', 'kids'], ['لوفاي', 'lofi']],
  sfx: [['ووش', 'whoosh'], ['انتقال', 'swoosh transition'], ['كلك', 'click'], ['بوب', 'pop'], ['ورق', 'paper'], ['كتابة', 'typing'], ['تصفيق', 'applause'], ['جرس', 'ding'], ['كاميرا', 'camera shutter'], ['قلب صفحة', 'page turn']],
};
const SND_LIC = { cc0: 'CC0', pdm: 'PD', by: 'CC BY', 'by-sa': 'CC BY-SA' };
const mmss = (ms) => {
  const s = Math.round((ms || 0) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const sndErr = (e) => {
  const m = String((e && e.message) || e);
  return /offline|fetch|net::/i.test(m) ? 'ما في اتصال بالنت. المكتبة تحتاج نت للبحث والتنزيل (الي نزلتها قبل تبقى بالوسائط).' : /too_many/.test(m) ? 'بحثت هواية بوقت قصير. انتظر شوية وجرب.' : 'المصدر ما رد هسه. جرب بعد شوية.';
};

function openSounds() {
  if (SND.opened) return;
  SND.opened = true;
  paintChips();
  searchSounds();
}
function paintChips() {
  $$('#snd-type button').forEach((b) => b.classList.toggle('on', b.dataset.t === SND.type));
  $('#snd-chips').innerHTML = SND_CHIPS[SND.type].map(([ar, en]) => `<button type="button" data-q="${esc(en)}" title="${esc(en)}">${esc(ar)}</button>`).join('');
}
async function searchSounds(more) {
  const my = ++SND.seq;
  if (!more) (SND.page = 1), (SND.items = []);
  else SND.page++;
  SND.loading = true;
  SND.err = '';
  paintSounds();
  try {
    const r = await ts.searchSounds({ q: SND.q, type: SND.type, page: SND.page });
    if (my !== SND.seq) return;
    SND.items.push(...(r.results || []));
    SND.pages = r.pages || 0;
  } catch (e) {
    if (my !== SND.seq) return;
    SND.err = sndErr(e);
  }
  SND.loading = false;
  paintSounds();
}
function paintSounds() {
  const list = $('#snd-list');
  if (!list) return;
  const rows = SND.items.map((x, i) => {
    const playing = SND.playing === i;
    const busy = SND.busy.has(x.url);
    const lic = SND_LIC[x.license] || String(x.license || '').toUpperCase();
    return `<div class="snd ${playing ? 'playing' : ''}" data-i="${i}" draggable="true" title="${esc(`${x.title} — ${x.creator || ''}\n${lic} ${x.version || ''} · ${x.provider || ''}\nاسحبه للتايملاين أو اضغط +`)}">
      <button type="button" class="snd-play" data-act="play" aria-label="تشغيل">${busy && playing ? '<span class="mini-spin"></span>' : icon(playing ? 'pause' : 'play')}</button>
      <div class="snd-info"><div class="snd-title">${esc(x.title || 'بدون اسم')}</div><div class="snd-meta"><span class="lic ${x.license === 'cc0' || x.license === 'pdm' ? 'free' : ''}">${esc(lic)}</span><span>${mmss(x.duration)}</span><span>${esc(x.creator || '')}</span></div>${playing ? '<div class="snd-bar"><i id="snd-prog"></i></div>' : ''}</div>
      <button type="button" class="snd-add" data-act="add" aria-label="أضف عند المؤشر" title="أضف عند المؤشر">${busy && !playing ? '<span class="mini-spin"></span>' : icon('plus')}</button>
    </div>`;
  });
  let tail = '';
  if (SND.loading) tail = `<div class="snd-empty"><span class="mini-spin"></span> جاري البحث…</div>`;
  else if (SND.err) tail = `<div class="snd-empty">${esc(SND.err)}<br><button type="button" class="small-btn" data-act="retry">حاول مرة ثانية</button></div>`;
  else if (!SND.items.length) tail = `<div class="snd-empty">ما لگيت شي${SND.q ? ` لـ «${esc(SND.q)}»` : ''}. جرب كلمة ثانية بالإنكليزي.</div>`;
  else if (SND.page < SND.pages) tail = `<button type="button" class="small-btn snd-more" data-act="more">المزيد</button>`;
  list.innerHTML = rows.join('') + tail;
}

// يجيب الملف (من الكاش إذا نزل قبل)
async function soundFile(x) {
  if (SND.busy.has(x.url)) return SND.busy.get(x.url);
  const p = ts.getSound(x, P.fps || 30).finally(() => (SND.busy.delete(x.url), paintSounds()));
  SND.busy.set(x.url, p);
  paintSounds();
  return p;
}
const creditOf = (x) => ({ title: x.title, creator: x.creator, license: x.license, version: x.version, provider: x.provider, page: x.page });
async function soundClip(x, frame) {
  const f = await soundFile(x);
  const c = clipFromItem({ kind: 'media', mkind: 'audio', path: f.path, dur: f.dur, name: f.name }, frame);
  c.label = x.title || f.name;
  c.credit = creditOf(x);
  if (SND.type === 'music' || x.kind === 'music') c.volume = -8;
  // تنضاف للوسائط حتى تنستخدم مرة ثانية بدون نت
  edit((edl) => {
    edl.media = edl.media || [];
    if (!edl.media.some((m) => m.path === f.path)) edl.media.push({ path: f.path, kind: 'audio', dur: f.dur, name: f.name, credit: creditOf(x) });
  });
  return c;
}
// الموسيقى لمسار الموسيقى (ثاني مسار صوت)، والمؤثرات لأول مسار فاضي
function musicTrack() {
  const auds = tracks().filter((t) => t.kind === 'audio' && !t.locked);
  return auds[1] ? auds[1].id : null;
}
async function addSoundAt(x, frame, track) {
  if (!E.edl) return toast('افتح حلقة أول', true);
  try {
    const end = edlEnd();
    const c = await soundClip(x, frame);
    const isMusic = x.kind === 'music';
    // الموسيقى الطويلة تنقص على طول الحلقة (تگدر تمدها بعدين)
    if (isMusic && end - frame > (P.fps || 30) * 2 && c.dur > end - frame) c.dur = end - frame;
    addClip(c, { prefer: track || (isMusic ? musicTrack() : null) });
    renderLibrary();
    T('library_add');
    toast(isMusic ? 'انضافت الموسيقى. «خفّض الموسيقى تحت الكلام» يخليها تنزل وقت الكلام.' : 'انضاف المؤثر');
  } catch (e) {
    toast(sndErr(e), true);
  }
}
function dropSound(item, t, frame) {
  const x = item.sound;
  const okTrack = t && t.kind === 'audio' && !t.locked && !t.main ? t.id : null;
  addSoundAt(x, frame, okTrack);
}

async function togglePlay(i) {
  const x = SND.items[i];
  if (SND.playing === i) {
    sndAudio.pause();
    SND.playing = null;
    return paintSounds();
  }
  SND.playing = i;
  paintSounds();
  try {
    const f = await soundFile(x);
    if (SND.playing !== i) return;
    sndAudio.src = fileUrl(f.path);
    sndAudio.volume = 0.8;
    await sndAudio.play();
  } catch (e) {
    if (SND.playing === i) (SND.playing = null), paintSounds();
    if (e && e.name !== 'AbortError') toast(sndErr(e), true);
  }
}
sndAudio.addEventListener('timeupdate', () => {
  const bar = $('#snd-prog');
  if (bar && sndAudio.duration) bar.style.width = `${(sndAudio.currentTime / sndAudio.duration) * 100}%`;
});
sndAudio.addEventListener('ended', () => ((SND.playing = null), paintSounds()));
// يوگف إذا سكّرت الحلقة أو بدلت التبويب
function stopSoundPreview() {
  if (SND.playing == null) return;
  sndAudio.pause();
  SND.playing = null;
  paintSounds();
}

$('#snd-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'more') return searchSounds(true);
  if (b.dataset.act === 'retry') return searchSounds();
  const i = +b.closest('.snd').dataset.i;
  if (b.dataset.act === 'play') togglePlay(i);
  else if (b.dataset.act === 'add') addSoundAt({ ...SND.items[i], kind: SND.type }, P.frame);
});
$('#snd-list').addEventListener('dblclick', (e) => {
  const row = e.target.closest('.snd');
  if (row && !e.target.closest('button')) addSoundAt({ ...SND.items[+row.dataset.i], kind: SND.type }, P.frame);
});
$('#snd-list').addEventListener('dragstart', (e) => {
  const row = e.target.closest('.snd');
  if (!row) return;
  const x = { ...SND.items[+row.dataset.i], kind: SND.type };
  e.dataTransfer.setData('application/x-tinystudio', JSON.stringify({ kind: 'sound', sound: x }));
  e.dataTransfer.effectAllowed = 'copy';
  soundFile(x).catch(() => {});
});
$('#snd-type').addEventListener('click', (e) => {
  const b = e.target.closest('[data-t]');
  if (!b || b.dataset.t === SND.type) return;
  stopSoundPreview();
  SND.type = b.dataset.t;
  SND.q = $('#snd-q').value = '';
  paintChips();
  searchSounds();
});
$('#snd-chips').addEventListener('click', (e) => {
  const b = e.target.closest('[data-q]');
  if (!b) return;
  stopSoundPreview();
  SND.q = $('#snd-q').value = b.dataset.q;
  searchSounds();
});
let sndTimer = null;
$('#snd-q').addEventListener('input', () => {
  clearTimeout(sndTimer);
  sndTimer = setTimeout(() => {
    const q = $('#snd-q').value.trim();
    if (q === SND.q) return;
    stopSoundPreview();
    SND.q = q;
    searchSounds();
  }, 450);
});
$('#snd-duck').onclick = () => autoDuck();
$$('#lib-tabs .ptab').forEach((b) => b.addEventListener('click', () => b.dataset.tab !== 'audio' && stopSoundPreview()));

// حقوق الصوتيات المستخدمة بالحلقة (لوصف يوتيوب)
function soundCredits() {
  if (!E.edl) return '';
  const seen = new Set();
  const lines = [];
  for (const c of E.edl.clips || []) {
    const k = c.credit;
    if (!k || c.disabled || seen.has(k.page || k.title)) continue;
    seen.add(k.page || k.title);
    const lic = `${SND_LIC[k.license] || String(k.license || '').toUpperCase()}${k.version && k.license !== 'cc0' ? ' ' + k.version : ''}`;
    lines.push(`• "${k.title}"${k.creator ? ` - ${k.creator}` : ''}${k.provider ? ` (${k.provider})` : ''} · ${lic}${k.page ? `\n  ${k.page}` : ''}`);
  }
  return lines.length ? `🎵 الموسيقى والمؤثرات الصوتية:\n${lines.join('\n')}` : '';
}
