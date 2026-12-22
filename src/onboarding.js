// TinyStudio 1.0: شاشة «أهلاً بـ 1.0»، الجولة التعريفية، مركز المساعدة، حول البرنامج والشروط والخصوصية

// ================= شاشة «أهلاً بـ TinyStudio 1.0» =================
// تطلع مرة وحدة لكل مستخدم بعد التحديث (بدون نت: كلها داخل البرنامج)
const W10_CARDS = [
  { icon: 'film', color: '#ff375f', title: 'صانع الشورتس', text: 'حلقتك الطويلة تصير شورتس عمودية بنفس الستايل، ويه ترجمة كبيرة كلمة كلمة. Claude يختار أقوى اللحظات.' },
  { icon: 'upload', color: '#0a84ff', title: 'حزمة النشر', text: 'صور مصغّرة من لقطات الحلقة، وعناوين، ووصف، وتاغات، وفصول يوتيوب بضغطة وحدة.' },
  { icon: 'music', color: '#30d158', title: 'مكتبة صوتيات مجانية', text: 'موسيقى ومؤثرات صوتية برخص تسمح بالاستخدام التجاري. تسمع، وتسحب للتايملاين، وتنضاف حقوقها للوصف.' },
  { icon: 'layers', color: '#bf5af2', title: 'طابور الإنتاج بالليل', text: 'حط كذا حلقة بالطابور، وClaude يبنيهن ورا بعض وأنت نايم. الصبح يوصلك تنبيه إنهن جاهزات.' },
  { icon: 'tag', color: '#ff9f0a', title: 'هوية القناة', text: 'شعارك كعلامة مائية، ومقدمتك وخاتمتك، وأشرطة الأسماء. تنضاف تلقائياً لكل تصدير إذا تريد.' },
  { icon: 'sparkle', color: '#40c8ff', title: 'حدود Claude قدامك', text: 'تشوف كم مستخدم من حد الجلسة (5 ساعات) والأسبوع، داخل الإعدادات وداخل الحلقة. والمحادثة تتلخص تلقائياً حتى توفر توكنز.' },
  { icon: 'file', color: '#64d2ff', title: 'انقل حلقاتك', text: 'صدّر أي حلقة كملف واحد .tinystudio وافتحه بحاسبة ثانية أو دزه لمونتير.' },
  { icon: 'check', color: '#e5a84f', title: 'ادعُ أصدقائك', text: 'كل صديق يشترك بكود دعوتك تاخذ أيام مجانية، وهو ياخذ هدية. تلگاه بالإعدادات ← الاشتراك.' },
];
const W10 = { i: 0, timer: null };
function paintW10() {
  const n = W10_CARDS.length;
  $('#w10-track').style.transform = `translateX(${W10.i * 100}%)`;
  $$('#w10-dots button').forEach((d, k) => d.classList.toggle('on', k === W10.i));
  $('#w10-prev').disabled = W10.i === 0;
  const last = W10.i === n - 1;
  $('#w10-next').classList.toggle('gone', last);
  $('#w10-go').classList.toggle('pulse', last);
}
function openWhatsNew() {
  const el = $('#w10');
  $('#w10-track').innerHTML = W10_CARDS.map(
    (c) => `<div class="w10-card"><div class="w10-cic" style="--c:${c.color}">${icon(c.icon)}</div><h3>${esc(c.title)}</h3><p>${esc(c.text)}</p></div>`,
  ).join('');
  $('#w10-dots').innerHTML = W10_CARDS.map((_, k) => `<button type="button" data-k="${k}" aria-label="${k + 1}"></button>`).join('');
  W10.i = 0;
  paintW10();
  show(el, true);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => $('#w10-go').focus(), 400);
}
function closeWhatsNew() {
  const el = $('#w10');
  el.classList.remove('in');
  el.classList.add('out');
  setTimeout(() => (show(el, false), el.classList.remove('out')), 420);
  localStorage.setItem('ts-seen-1.0', '1');
  // شاشة 1.0 الكبيرة تغطي الجديد لحد هسه
  const cur = NEWS.cur || '1.0';
  localStorage.setItem('ts-news', cur);
  ts.setSettings({ seenWelcome: '1.0', lastNews: cur }).catch(() => {});
  // أول مرة بالمونتاج: الجولة
  setTimeout(maybeTour, 700);
}
const w10Step = (d) => {
  W10.i = Math.max(0, Math.min(W10_CARDS.length - 1, W10.i + d));
  paintW10();
};
$('#w10-next').onclick = () => w10Step(1);
$('#w10-prev').onclick = () => w10Step(-1);
$('#w10-go').onclick = closeWhatsNew;
$('#w10-skip').onclick = closeWhatsNew;
$('#w10-dots').addEventListener('click', (e) => {
  const b = e.target.closest('[data-k]');
  if (b) (W10.i = +b.dataset.k), paintW10();
});
document.addEventListener(
  'keydown',
  (e) => {
    if ($('#w10').classList.contains('hidden')) return;
    // الواجهة من اليمين لليسار: السهم الأيسر = التالي
    if (e.key === 'ArrowLeft') w10Step(1), e.preventDefault(), e.stopPropagation();
    else if (e.key === 'ArrowRight') w10Step(-1), e.preventDefault(), e.stopPropagation();
    else if (e.key === 'Escape' || e.key === 'Enter') closeWhatsNew(), e.preventDefault(), e.stopPropagation();
  },
  true,
);
// سحب البطاقات بالماوس
(() => {
  let x0 = null;
  $('#w10-stage').addEventListener('pointerdown', (e) => (x0 = e.clientX));
  window.addEventListener('pointerup', (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 50) w10Step(dx > 0 ? 1 : -1);
  });
})();
// نعرضها مرة وحدة: بعد تحديث لـ 1.x، أو أول تشغيل بعد معالج البداية
const ONB = { seenTour: false };
// ================= «شنو الجديد» لكل تحديث (1.1 وبعدها) =================
const WHATS_NEW = {
  '1.1': [
    { icon: 'sparkle', color: '#d97757', title: 'شريط Claude مثل Claude Code', text: 'تشوف شنو جاي يفكر بيه، وخطة عمله والخطوة الحالية، وكل أداة وحالتها، وكم صارله يشتغل. وEsc يوگّفه.' },
    { icon: 'layers', color: '#0a84ff', title: 'سياق مليون توكن', text: 'Claude يتذكر كل المحادثة ويلخّصها بس لما تمتلي. وتختار الموديل ومستوى التفكير من شريط الكتابة.' },
    { icon: 'pointer', color: '#bf5af2', title: 'مؤشر مثل ماك', text: 'من الإعدادات ← عام: سهم ماك وتمييز ناعم ينزلق بين الأزرار.' },
    { icon: 'check', color: '#30d158', title: 'إصلاحات', text: 'الكتابة بملاحظات Claude، والنسخ واللصق وقائمة كلك يمين، والأزرار الي ما كانت تشتغل بحلقات الاستوديو.' },
  ],
  '1.2': [
    { icon: 'mic', color: '#ff375f', title: 'ملاحظة بالصوت', text: 'اضغط المايكروفون بشريط Claude واحچي، وتنكتب ملاحظتك بالعربي على جهازك بدون توكنز.' },
    { icon: 'layers', color: '#ff9f0a', title: 'طابور رسائل', text: 'اكتب وClaude شغال: رسالتك تنتظر دورها، وتگدر تعدّلها أو تحذفها أو ترسلها هسه.' },
    { icon: 'text', color: '#0a84ff', title: 'أوامر «/» و«@»', text: '/كمّل، /وين وصلت، /خطة، /لخّص، /جلسة جديدة… و@ تذكر لقطة أو ملف بالاسم.' },
    { icon: 'lock', color: '#30d158', title: 'اسألني قبل', text: 'Claude يطلب موافقتك قبل الحذف وGit والتثبيت والأوامر الطويلة، ويه «اسمح دائماً لهذا النوع».' },
    { icon: 'copy', color: '#64d2ff', title: 'نسخ وتعديل وبحث', text: 'زر نسخ على كل رسالة، وعدّل وأرسل رسائلك، وبحث بكل محادثة الحلقة (Ctrl+F).' },
    { icon: 'tag', color: '#bf5af2', title: 'ميزانية توكنز (اختيارية)', text: 'حدد سقف لكل حلقة، والشريط يبين كم صرفت وينبهك قبل ما توصل.' },
  ],
  '1.3': [
    { icon: 'camera', color: '#0a84ff', title: '«شوف شاشتي»', text: 'زر الكاميرا بشريط Claude يرفق الفريم الي على شاشتك ويه ملاحظتك، فClaude يشوف نفس الي تشوفه بدل ما يخمّن.' },
    { icon: 'pen', color: '#ff375f', title: 'ارسم على الشاشة', text: 'زر القلم: دائرة أو سهم أو خط فوق المعاينة على الي تقصده، والرسم يروح ويه الفريم.' },
    { icon: 'film', color: '#ff9f0a', title: 'صور اللقطات بالتايملاين', text: 'كل لقطة تبين صورتها، ونقطة لحالتها: تنبني هسه، خلصت، أو بيها خطأ. ومرّر عليها تطلع بطاقة بالعنوان وكلام السكربت.' },
    { icon: 'note', color: '#30d158', title: 'دبابيس الملاحظات', text: 'كل ملاحظة على لقطة تصير دبوس فوق التايملاين: برتقالي ينتظر، أصفر Claude يشتغل عليه، أخضر خلص. كلك عليه يوديك للرد.' },
    { icon: 'sparkle', color: '#bf5af2', title: 'شنو تغيّر بهذا الدور', text: 'بنهاية كل رد، صور اللقطات الي Claude عدّلها. كلك على وحدة تشتغل اللقطة.' },
    { icon: 'layers', color: '#64d2ff', title: '3 نسخ للقطة', text: 'شغّل «3 نسخ» ويه ملاحظتك: Claude يسوي 3 أشكال، تبدّل بينهن من الشريط تحت المعاينة وتعتمد وحدة.' },
    { icon: 'palette', color: '#ffd60a', title: 'ثيمك الخاص وقطّارة الألوان', text: 'الإعدادات ← عام ← «خصّص الثيم»: كل ألوان البرنامج على كيفك، وتحفظ ثيماتك. ومرّر على أي خانة لون تطلع قطّارة تاخذ اللون من الشاشة.' },
    { icon: 'check', color: '#30d158', title: 'إصلاحات', text: 'أخطاء Claude صارت بالعربي ويه إعادة محاولة تلقائية، والإعدادات والاشتراك وسجل المحادثة ما تضيع إذا انطفت الحاسبة، وClaude ما يتأثر بإعدادات برامج ثانية مثل Cherry Studio.' },
  ],
  '1.4': [
    { icon: 'sparkle', color: '#d97757', title: 'Opus 5.6 وSonnet 5.6', text: 'أحدث موديلات Claude صارت بالبرنامج. اختارها من قائمة الموديل بشريط الكتابة أو من الإعدادات.' },
  ],
};
const NEWS = { cur: null };
const verKey = (v) => String(v || '').split('.').slice(0, 2).join('.');
const verNum = (k) => String(k || '0.0').split('.').map(Number).reduce((a, b) => a * 1000 + (b || 0), 0);
function openNews(fromKey) {
  const cur = NEWS.cur || Object.keys(WHATS_NEW).pop();
  const keys = Object.keys(WHATS_NEW)
    .filter((k) => verNum(k) > verNum(fromKey || '1.0') && verNum(k) <= verNum(cur))
    .sort((a, b) => verNum(b) - verNum(a));
  if (!keys.length) return false;
  $('#nw-title').textContent = `شنو الجديد بـ TinyStudio ${keys[0]}`;
  $('#nw-list').innerHTML = keys
    .map((k, i) => `${keys.length > 1 ? `<div class="nw-ver">${i ? 'وقبلها ' : ''}${k}</div>` : ''}${WHATS_NEW[k].map((c) => `<div class="nw-item"><div class="w10-cic nw-ic" style="--c:${c.color}">${icon(c.icon)}</div><div><b>${esc(c.title)}</b><p>${esc(c.text)}</p></div></div>`).join('')}`)
    .join('');
  $('#dlg-news').showModal();
  T('news');
  return true;
}
function closeNews() {
  $('#dlg-news').close();
  const cur = NEWS.cur || Object.keys(WHATS_NEW).pop();
  localStorage.setItem('ts-news', cur);
  ts.setSettings({ lastNews: cur }).catch(() => {});
}
$('#nw-ok').onclick = closeNews;
$('#nw-10').onclick = () => (closeNews(), openWhatsNew());
// من القائمة: كل الجديد بعد 1.0
function openWhatsNewMenu() {
  if (!openNews('1.0')) openWhatsNew();
}

async function maybeWhatsNew() {
  try {
    const st = await ts.appState();
    ONB.seenTour = !!(st.settings && st.settings.seenTour);
    NEWS.cur = verKey(st.version);
    const major = +(String(st.version).split('.')[0] || 0);
    if (major < 1) return;
    if (localStorage.getItem('ts-seen-1.0') || (st.settings && st.settings.seenWelcome === '1.0')) {
      // شاف ترحيب 1.0: نعرض بس الجديد من آخر نسخة شافها
      const last = (st.settings && st.settings.lastNews) || localStorage.getItem('ts-news') || '1.0';
      if (verNum(NEWS.cur) > verNum(last) && !$('#dlg-welcome').open) setTimeout(() => openNews(last), 300);
      return;
    }
    // معالج البداية مفتوح (مستخدم جديد): ننتظره يخلص
    if ($('#dlg-welcome').open) {
      $('#dlg-welcome').addEventListener('close', () => setTimeout(openWhatsNew, 500), { once: true });
      return;
    }
    openWhatsNew();
  } catch {}
}
setTimeout(maybeWhatsNew, 900);

// ================= الجولة التعريفية =================
const TOUR = [
  { sel: '#viewport', title: 'الشاشة', text: 'هنا تشوف الحلقة. أي تعديل تسويه، أنت أو Claude، يبين فوراً. اضغط مسافة للتشغيل.' },
  { sel: '#tl-scroll, .timeline', title: 'التايملاين', text: 'اللقطات والنصوص والصوت. اسحب المقاطع، قص بـ C، وغيّر مدتها من الأطراف. كل شي ينحفظ تلقائياً.' },
  { sel: '#tl-tools', title: 'أدوات المونتاج', text: 'نفس أدوات بريمير واختصاراته. وقّف الماوس على أي أداة حتى تشوف اسمها واختصارها.' },
  { sel: '.side', title: 'الخصائص وClaude', text: 'اختار مقطع حتى تعدّل خصائصه هنا. وبتبويب Claude اكتب أي ملاحظة («كبّر العنوان»، «بدّل اللقطة 3») وهو يعدّلها.' },
  { sel: '.lib', title: 'المكتبة', text: 'الوسائط والعناصر والانتقالات والمؤثرات، ومكتبة الصوتيات المجانية. اسحب أي شي للتايملاين.' },
  { sel: '#btn-export', title: 'التصدير والنشر', text: 'صدّر الفيديو، أو سوّي حزمة النشر (صور مصغّرة وعناوين ووصف)، أو حوّل الحلقة لشورتس.' },
  { sel: '#menubar', title: 'كل الأوامر هنا', text: 'وأي سؤال، افتح «مساعدة ← مركز المساعدة» أو اضغط F1.' },
];
const TR = { i: 0, on: false };
function tourTarget(step) {
  for (const s of step.sel.split(',')) {
    const el = $(s.trim());
    if (el && el.offsetParent !== null) return el;
  }
  return null;
}
function paintTour() {
  const step = TOUR[TR.i];
  const el = tourTarget(step);
  const spot = $('#tour-spot');
  const tip = $('#tour-tip');
  if (!el) return tourNext(1);
  const r = el.getBoundingClientRect();
  const pad = 6;
  Object.assign(spot.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
  // التعتيم: طبقة وحدة بيها فتحة بمكان العنصر (نفس شكل الأوامر حتى تتحرك بنعومة)
  {
    const W = innerWidth, H = innerHeight, k = 12;
    const x = Math.round(r.left - pad), y = Math.round(r.top - pad), w = Math.round(r.width + pad * 2), h = Math.round(r.height + pad * 2);
    $('#tour-dim').style.clipPath = `path(evenodd, "M0 0H${W}V${H}H0Z M${x + k} ${y}H${x + w - k}A${k} ${k} 0 0 1 ${x + w} ${y + k}V${y + h - k}A${k} ${k} 0 0 1 ${x + w - k} ${y + h}H${x + k}A${k} ${k} 0 0 1 ${x} ${y + h - k}V${y + k}A${k} ${k} 0 0 1 ${x + k} ${y}Z")`;
  }
  $('#tour-title').textContent = step.title;
  $('#tour-text').textContent = step.text;
  $('#tour-n').textContent = `${TR.i + 1} من ${TOUR.length}`;
  $('#tour-back').disabled = TR.i === 0;
  $('#tour-next').textContent = TR.i === TOUR.length - 1 ? 'خلصت' : 'التالي';
  // البطاقة جنب العنصر، بالمكان الي بيه مساحة
  const tw = 320;
  const th = tip.offsetHeight || 150;
  let x = r.left + r.width / 2 - tw / 2;
  let y = r.bottom + 14;
  if (y + th > innerHeight - 10) y = r.top - th - 14;
  if (y < 10) y = Math.min(innerHeight - th - 10, r.top + 20), (x = r.left - tw - 16 > 10 ? r.left - tw - 16 : r.right + 16);
  Object.assign(tip.style, { left: `${Math.max(10, Math.min(innerWidth - tw - 10, x))}px`, top: `${Math.max(10, y)}px`, width: `${tw}px` });
}
function tourNext(d) {
  TR.i += d;
  if (TR.i >= TOUR.length || TR.i < 0) return endTour();
  paintTour();
}
function startTour() {
  if (S.view !== 'studio') return toast('افتح حلقة حتى تبدي الجولة', true);
  TR.i = 0;
  TR.on = true;
  show($('#tour'), true);
  paintTour();
  T('tour');
}
function endTour() {
  TR.on = false;
  show($('#tour'), false);
  localStorage.setItem('ts-tour-1', '1');
  ONB.seenTour = true;
  ts.setSettings({ seenTour: 1 }).catch(() => {});
}
$('#tour-next').onclick = () => tourNext(1);
$('#tour-back').onclick = () => tourNext(-1);
$('#tour-skip').onclick = endTour;
window.addEventListener('resize', () => TR.on && paintTour());
document.addEventListener('keydown', (e) => TR.on && e.key === 'Escape' && endTour());
// أول مرة يفتح المشترك المونتاج (وبعد شاشة 1.0)
const tourSeen = () => ONB.seenTour || !!localStorage.getItem('ts-tour-1');
const tourOk = () => S.view === 'studio' && E.edl && !TR.on && $('#w10').classList.contains('hidden') && !document.querySelector('dialog[open]');
function maybeTour() {
  if (tourSeen() || !tourOk()) return;
  setTimeout(() => !tourSeen() && tourOk() && startTour(), 1200);
}
const tourTimer = setInterval(() => (tourSeen() ? clearInterval(tourTimer) : maybeTour()), 4000);

// ================= مركز المساعدة =================
const HELP = [
  { id: 'start', title: 'البداية', body: 'TinyStudio يبني حلقات الفيديو بالكود ويه Claude، وبعدين تعدّلها بمونتاج مثل بريمير.\n\n1. اختار قناتك (أو سوّي قناة جديدة) من الصفحة الرئيسية.\n2. اضغط «حلقة جديدة»، واكتب العنوان والنص، وضيف صوت التعليق والملفات.\n3. افتح الحلقة واضغط «ابدأ الإنتاج». Claude يكتب خطة اللقطات أول، تراجعها وتوافق، وبعدين يبني اللقطات وحدة وحدة.\n4. عدّل بالتايملاين أو اكتب ملاحظات لـ Claude، وبالأخير صدّر.' },
  { id: 'channels', title: 'القنوات', body: 'ثلاث أنواع:\n• استوديو كامل: مجلد قناة بيه محرك وخط إنتاج خاص، TinyStudio يشتغل داخله.\n• قناة ستايل: أي مجلد بيه تعليمات القناة (CLAUDE.md أو STYLE.md) وخطوطها وصورها وسكلزها. الحلقات تنبني بستايلها.\n• بدون قناة: ستايل وثائقي نظيف.\n\nتبدّل القناة من الإعدادات ← القناة. أكثر من قناة ميزة احترافية.' },
  { id: 'claude', title: 'Claude والملاحظات', body: 'تبويب Claude بالجنب، بشكل مثل Claude Code:\n• اكتب أي ملاحظة بالعربي وهو يعدّل الحلقة (Ctrl+Enter للإرسال، وEnter سطر جديد).\n• «تفكير»: ملخص شنو جاي يفكر بيه، تفتحه بكلك.\n• «خطة العمل»: الخطوات الي كتبها Claude، والخطوة الحالية، وكم خلص منها.\n• الأدوات: كل ملف يقراه أو يعدّله وكل أمر يشغّله، بنقطة صفرة وهو شغال، وخضرة لما يخلص، وحمرة إذا فشل. كلك عليها تشوف التفاصيل.\n• سطر الحالة: شنو يسوي هسه وكم صارله، وEsc يوگّفه.\n• فوق: حجم المحادثة من المليون توكن. وتحت: الموديل ومستوى التفكير.\n• حدد لقطة أو مقطع زمني قبل ما تكتب، والملاحظة تروح لهذا الجزء بس.\n• 🎤 المايكروفون: اضغط واحچي، وتنكتب ملاحظتك بالعربي على جهازك (بدون توكنز). Esc يلغي التسجيل.\n• «/» للأوامر: /كمّل، /وين وصلت، /خطة، /لخّص، /جلسة جديدة، /ميزانية… و«@» تذكر لقطة (@03) أو ملف (@script.md).\n• تكتب وClaude شغال: رسالتك تنتظر بالطابور فوق الكتابة، وتعدّلها أو تحذفها أو ترسلها هسه.\n• مرّر على أي رسالة: نسخ، وعلى رسائلك: عدّل وأرسل، أو أرسلها مرة ثانية. والبحث بالعدسة فوق (Ctrl+F).\n• «اسألني قبل» (تحت جنب الموديل): Claude يطلب موافقتك قبل الحذف وGit والتثبيت والأوامر الطويلة.\n• «ميزانية» فوق: سقف توكنز اختياري للحلقة، وينبهك قبل ما توصل.\n• 📷 «شوف شاشتي»: يرفق الفريم الي على الشاشة ويه ملاحظتك (حوالي 1500 توكن).\n• ✏️ «ارسم على الشاشة»: قلم وسهم ودائرة فوق المعاينة، و«أرفق ويه الملاحظة» يصوّر الفريم ويه رسمك.\n• «3 نسخ»: Claude يسوي 3 أشكال للقطة، وتبدّل بينهن من الشريط تحت المعاينة، وبعدين «اعتمد هذي» أو «رجّع الأصلية». كلفتها تقريباً مثل 3 تعديلات.\n• بنهاية كل دور: صور اللقطات الي تغيّرت، كلك تشغّلها.\n• الملاحظات على لقطة أو مقطع تصير دبابيس فوق التايملاين (برتقالي ينتظر، أصفر يشتغل، أخضر خلص). كلك عليها توديك للرد، وكلك يمين تعلّمها أو تحذفها.\n• إذا انقطع النت أو سيرفر Claude مزدحم، يعيد المحاولة وحده 3 مرات ويه عداد.\n\nالتعديلات البسيطة (توقيت، نصوص، صوت، انتقالات) تصير بملف المونتاج بدل الكود، فتوفر توكنز.' },
  { id: 'limits', title: 'حدود الاستخدام والسياق', body: 'بالإعدادات ← حساب Claude تشوف حدود حسابك: الجلسة (تتجدد كل 5 ساعات) والأسبوع، ومتى تتجدد. ونفس النسب تطلع بشريط Claude داخل الحلقة.\n\nنافذة السياق (بنفس الصفحة):\n• مليون توكن (الافتراضي): Claude يتذكر كل المحادثة، ويلخّصها بس لما تقرب تمتلي.\n• موفّر: يلخّص عند 140 ألف. أوفر لحدود حسابك، والشغل نفسه محفوظ بالملفات.\n\nحتى توفر: خفّف مستوى التفكير أو استخدم Sonnet للتعديلات البسيطة من شريط الكتابة، وعدّل بالتايملاين بنفسك بدل ما تطلب من Claude الأشياء الصغيرة.' },
  { id: 'shotsview', title: 'صور اللقطات وحالتها', body: 'كل لقطة بالتايملاين تبين صورة منها، وتتحدث وحدها لما Claude يعدّلها.\n\nالنقطة بزاوية اللقطة:\n• خضرة: خلصت.\n• صفرة تنبض: Claude يبنيها هسه.\n• حمرة: بكودها خطأ (المعاينة تبين التفاصيل).\n• دائرة فاضية: بعدها ما انبنت.\n\nمرّر الماوس على لقطة تطلع بطاقة: صورة أكبر، والعنوان، وكلام السكربت الي تغطيه، والمدة، وعدد ملاحظاتك عليها.' },
  { id: 'edit', title: 'المونتاج والأدوات', body: 'التايملاين مثل بريمير: مسارات فيديو وصوت، أدوات (تحديد، قص C، تموّج، دحرجة، سرعة، انزلاق، قلم، يد، زوم)، In/Out، علامات، مجموعات، ونسخ ولصق الخصائص.\n\n• Ctrl+Z تراجع، وسجل التراجع بتبويب «السجل».\n• جودة المعاينة (كاملة، نص، ربع) بشريط الشاشة، ووضع توفير الطاقة بالإعدادات.' },
  { id: 'advanced', title: 'التعديل المتقدم للعناصر', body: 'دبل كلك على لقطة (أو زر «تعديل متقدم») حتى تعدّل العناصر داخلها: الشخصيات، والوسوم، والنصوص.\nحرّك، وكبّر، ودوّر، وضيف كيفريمات وحركات دخول وخروج ومؤثرات، أو ضيف عناصر جديدة. كله بدون ما ينكتب كود.' },
  { id: 'captions', title: 'الترجمة التلقائية', body: 'من قائمة تسلسل ← «ترجمة تلقائية من الصوت». تنكتب على جهازك بـ faster-whisper بدون توكنز، وتنضاف كنصوص على التايملاين. يحتاج Python (يتثبت من الإعدادات ← البيئة).' },
  { id: 'export', title: 'التصدير والطابور', body: 'زر «تصدير»: يوتيوب 1080p، و4K (احترافية)، وشورتس 1080×1920، ومسودة، وProRes، وصوت، وصورة.\n\n• «أضف للطابور» يحط التصدير بطابور يشتغل بالخلفية حتى لو فتحت حلقة ثانية، وويندوز ينبهك لما يخلص.\n• الحلقة الأفقية تطلع بصيغة الشورتس عمودية بخلفية مضببة.' },
  { id: 'publish', title: 'حزمة النشر', body: 'زر «حزمة النشر» فوق الحلقة: Claude يكتب 3 عناوين ووصف وتاغات وفصول يوتيوب، ويختار 3 لحظات للصور المصغّرة. عدّل نص الصور ولونها ومكانه، واحفظ الحزمة بمجلد (صور PNG وملف youtube.txt). تكلف تقريباً 3 آلاف توكن.' },
  { id: 'shorts', title: 'صانع الشورتس', body: 'زر «شورتس» فوق الحلقة: يكتب كلام الحلقة على جهازك، وClaude يختار أقوى المقاطع. كل مقطع تختاره يصير حلقة عمودية جديدة بصوتها وترجمة كلمة كلمة، تفتحها وتضغط «ابدأ الإنتاج» حتى Claude يبنيها بنفس ستايل الحلقة الأصلية.' },
  { id: 'library', title: 'مكتبة الصوتيات', body: 'بالمكتبة ← تبويب «صوتيات»: ابحث عن موسيقى أو مؤثرات (مثلاً whoosh، piano، applause). كلها برخص تسمح بالاستخدام التجاري والتعديل (CC0 وCC BY وCC BY-SA)، من Jamendo وFreesound وغيرها.\n• ▶ تسمع قبل.\n• + تضيفها للتايملاين عند المؤشر (الموسيقى لمسار الموسيقى)، وتگدر تسحبها.\n• الأعمال الي تطلب ذكر صاحبها تنضاف حقوقها تلقائياً لوصف حزمة النشر.' },
  { id: 'brand', title: 'هوية القناة', body: 'بالإعدادات ← القناة ← هوية القناة: اختار الشعار (PNG) ومكانه وحجمه وشفافيته، والمقدمة والخاتمة (فيديو أو صورة)، ولون أشرطة الأسماء. شغّل «أضفها تلقائياً للتصدير» وتنضاف لكل تصدير، أو بدّلها من نافذة التصدير.\nأشرطة الأسماء الجاهزة تلگاها بالمكتبة ← عناصر.' },
  { id: 'autoprod', title: 'طابور الإنتاج بالليل', body: 'بالصفحة الرئيسية اضغط «طابور الإنتاج» واختار الحلقات (أو كلك يمين على حلقة ← «أضف لطابور الإنتاج»)، وبعدين «ابدأ». Claude يبني الحلقات ورا بعض بدون ما يوقف للموافقة على الخطة، والحاسبة ما تنام أثناءها، والصبح يوصلك تنبيه بكل حلقة خلصت. إذا خلص حد Claude، ينتظر لحد ما يتجدد ويكمّل وحده. وإذا فتحت حلقة وهي تنبني، تشوف Claude يشتغل بيها مباشرة.\n(للحلقات المستقلة وقنوات الستايل. خلي البرنامج مفتوح، تگدر تصغّره.)' },
  { id: 'transfer', title: 'نقل الحلقات', body: 'من «ملف ← تصدير الحلقة كملف» (أو كلك يمين على الحلقة بالصفحة الرئيسية): الحلقة كلها (اللقطات، والمونتاج، والصوت، والصور، والخطوط) تصير ملف واحد .tinystudio.\nبالحاسبة الثانية: زر «استيراد حلقة» بالصفحة الرئيسية، أو دبل كلك على الملف. الملفات الخارجية الي بالتايملاين تنضاف ويه الحلقة.\n(لحلقات TinyStudio المستقلة وقنوات الستايل، مو أفلام الاستوديو الكامل.)' },
  { id: 'subscription', title: 'الاشتراك والدعوات', body: 'بالإعدادات ← الاشتراك: باقتك، والميزات المفتوحة، ومتى ينتهي، وزر «شيل الاشتراك من هذا الجهاز» قبل ما تغيّر حاسبتك.\n\nكود دعوتك ورابطه هناك هم: كل صديق يشترك بيه تاخذ أيام مجانية، وهو ياخذ هدية.' },
  { id: 'look', title: 'الشكل والمؤشر', body: 'من الإعدادات ← عام:\n• الثيم: أسود، رصاصي، أبيض، أو ثيمك الخاص: «خصّص الثيم» يفتح كل ألوان البرنامج (الأساسية والفرعية وكلها بالمتقدم)، وتشوف التغيير مباشرة، وتحفظ أكثر من ثيم وتنسخه لصديق.\n• قطّارة الألوان: مرّر على أي خانة لون وتطلع قطّارة تاخذ اللون من أي مكان بالشاشة.\n• شكل الواجهة: كلاسيكي، أو حديث مثل ماك، ولون التمييز.\n• مؤشر الماوس: عادي مال ويندوز، أو مثل ماك: سهم ومؤشر كتابة مثل الماكبوك، وتمييز ناعم ينزلق بين الأزرار وأنت تمرر عليها.\n• وضع توفير الطاقة: يطفي الحركات والتضبيب (والتمييز التفاعلي) للابتوب.' },
  { id: 'trouble', title: 'إذا صار خلل', body: '• النسخ واللصق: Ctrl+C وCtrl+V، أو كلك يمين على أي نص أو خانة كتابة.\n• المعاينة واكفة: اضغط F5، أو سكّر الحلقة وافتحها.\n• البرنامج انطفى: أول ما تفتحه يعرض يرجعك لنفس الحلقة ونفس الثانية.\n• Claude ما يرد: تأكد من تسجيل الدخول بالإعدادات ← حساب Claude، ومن حدود الاستخدام. الخطأ يطلع بالعربي ويه «تفاصيل الخطأ»، والأخطاء المؤقتة (انقطاع النت، سيرفر مزدحم) تنعاد وحدها.\n• نسخ احتياطية للمونتاج: «ملف ← النسخ الاحتياطية».\n• إذا تكرر خطأ، خلي «تقارير الأخطاء» شغالة حتى يوصل لصاحب البرنامج.' },
];
function helpShortcuts() {
  const groups = {};
  for (const a of ACTIONS) {
    const k = keyOf(a.id);
    if (!k) continue;
    (groups[a.g] = groups[a.g] || []).push(`<div class="hk"><span>${esc(a.label.replace(/…$/, ''))}</span><kbd>${esc(k)}</kbd></div>`);
  }
  const G = { file: 'ملف', edit: 'تعديل', clip: 'مقطع', seq: 'تسلسل', mark: 'علامات', play: 'تشغيل', tool: 'أدوات', view: 'عرض' };
  return Object.entries(groups)
    .map(([g, rows]) => `<h4>${G[g] || g}</h4><div class="hk-grid">${rows.join('')}</div>`)
    .join('');
}
const LEGAL = {
  terms: { title: 'شروط الاستخدام', body: '' },
  privacy: { title: 'سياسة الخصوصية', body: '' },
};
// النص من src/legal/*.md (أول سطر عنوان)
for (const k of Object.keys(LEGAL))
  ts.legal(k)
    .then((t) => (LEGAL[k].body = String(t || '').replace(/^[^\n]*\n+/, '').trim()))
    .catch(() => {});
let HELP_CUR = 'start';
function paintHelp() {
  const q = $('#help-q').value.trim().toLowerCase();
  const all = [...HELP, { id: 'keys', title: 'اختصارات الكيبورد', body: '' }, { id: 'terms', title: LEGAL.terms.title, body: LEGAL.terms.body }, { id: 'privacy', title: LEGAL.privacy.title, body: LEGAL.privacy.body }];
  const list = q ? all.filter((h) => (h.title + ' ' + h.body).toLowerCase().includes(q) || (h.id === 'keys' && ACTIONS.some((a) => a.label.toLowerCase().includes(q)))) : all;
  $('#help-nav').innerHTML = list.map((h) => `<button type="button" class="${h.id === HELP_CUR ? 'on' : ''}" data-h="${h.id}">${esc(h.title)}</button>`).join('') || '<div class="muted small" style="padding:10px">ما لگيت شي.</div>';
  const cur = all.find((h) => h.id === HELP_CUR) || list[0];
  if (!cur) return ($('#help-body').innerHTML = '');
  const mark = (t) => (q ? esc(t).replace(new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (m) => `<mark>${m}</mark>`) : esc(t));
  $('#help-body').innerHTML = `<h2>${esc(cur.title)}</h2>${cur.id === 'keys' ? helpShortcuts() : `<div class="help-text">${mark(cur.body).replace(/\n/g, '<br>')}</div>`}`;
}
function openHelp(id) {
  if (id) HELP_CUR = id;
  $('#help-q').value = '';
  paintHelp();
  $('#dlg-help').showModal();
  setTimeout(() => $('#help-q').focus(), 50);
  T('help');
}
$('#help-q').addEventListener('input', () => {
  const q = $('#help-q').value.trim().toLowerCase();
  if (q) {
    const first = HELP.find((h) => h.title.toLowerCase().includes(q)) || HELP.find((h) => h.body.toLowerCase().includes(q));
    if (first) HELP_CUR = first.id;
  }
  paintHelp();
});
$('#help-nav').addEventListener('click', (e) => {
  const b = e.target.closest('[data-h]');
  if (b) (HELP_CUR = b.dataset.h), paintHelp();
});
$('#help-close').onclick = () => $('#dlg-help').close();
// F1 بالصفحة الرئيسية (داخل الحلقة يمسكه نظام الاختصارات)
window.addEventListener('keydown', (e) => {
  if (e.key !== 'F1' || e.ctrlKey || e.altKey || e.shiftKey) return;
  if (S.view === 'studio' && !document.querySelector('dialog[open]')) return;
  e.preventDefault();
  if (!$('#dlg-help').open && !document.querySelector('dialog[open]')) openHelp();
});
$('#help-tour').onclick = () => ($('#dlg-help').close(), startTour());

// ================= حول TinyStudio =================
async function openAbout() {
  const st = await ts.appState();
  let lic = null;
  try {
    lic = await ts.licenseStatus();
  } catch {}
  $('#about-ver').textContent = `النسخة ${st.version}`;
  $('#about-lic').innerHTML = lic && lic.enforced ? `الباقة ${lic.tier === 'basic' ? 'العادية' : 'الاحترافية'} · ${esc(lic.plan || '')} · ${lic.expires ? 'ينتهي ' + new Date(lic.expires).toLocaleDateString('en-GB') : 'مدى الحياة'}` : 'نسخة التطوير';
  $('#dlg-about').showModal();
}
$('#about-close').onclick = () => $('#dlg-about').close();
$('#about-terms').onclick = () => ($('#dlg-about').close(), openHelp('terms'));
$('#about-privacy').onclick = () => ($('#dlg-about').close(), openHelp('privacy'));
$('#about-help').onclick = () => ($('#dlg-about').close(), openHelp('start'));
$('#about-updates').onclick = () => ($('#dlg-about').close(), openSettings('updates'));
