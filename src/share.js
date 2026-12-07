// TinyStudio 1.0: نقل الحلقات بملف واحد .tinystudio (تصدير واستيراد)
const fmtSize = (n) => (n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} GB` : n >= 1048576 ? `${Math.round(n / 1048576)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const STUDIO_MSG = 'نقل الحلقات لحلقات TinyStudio المستقلة وقنوات الستايل، مو أفلام الاستوديو الكامل.';

async function exportEpisodeFile(id) {
  id = id || (S.ep && S.ep.id);
  if (!id) return toast('افتح حلقة أول، أو كلك يمين على حلقة بالصفحة الرئيسية', true);
  if (S.mode === 'studio' && !String(id).startsWith('ep-')) return toast(STUDIO_MSG, true);
  // آخر تعديل بالمونتاج ينحفظ قبل
  if (S.ep && S.ep.id === id && E.edl) {
    clearTimeout(saveTimer);
    await ts.saveEdl(E.edl);
  }
  const t = setTimeout(() => toast('جاري تجهيز ملف الحلقة…'), 400);
  let r;
  try {
    r = await ts.exportEpisodeFile(id);
  } catch (e) {
    clearTimeout(t);
    return toast(`ما گدرت أصدّر الحلقة: ${String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`, true);
  }
  clearTimeout(t);
  if (!r || r.canceled) return;
  const extra = r.external ? `، ويه ${r.external} ملف من برّه الحلقة` : '';
  const miss = r.missing && r.missing.length ? `. ما لگيت: ${r.missing.slice(0, 3).join('، ')}` : '';
  toast(`انحفظت الحلقة كملف (${fmtSize(r.size)})${extra}${miss}`, !!miss);
}

const IMP = { file: null };
async function importEpisodeFile(file) {
  if (S.mode === 'studio') return toast('حتى تستورد حلقة، بدّل لقناة ستايل أو «بدون قناة» من الإعدادات ← القناة', true);
  if (!file) file = await ts.pickEpisodeFile();
  if (!file) return;
  let info;
  try {
    info = await ts.peekEpisodeFile(file);
  } catch (e) {
    return toast(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), true);
  }
  IMP.file = file;
  const fmt = info.height > info.width ? 'عمودي' : info.width === info.height ? 'مربع' : 'أفقي';
  $('#imp-title').textContent = info.title || info.name;
  $('#imp-meta').textContent = [info.shots ? (info.shots === 1 ? 'لقطة وحدة' : info.shots === 2 ? 'لقطتين' : info.shots <= 10 ? `${info.shots} لقطات` : `${info.shots} لقطة`) : '', info.width ? `${fmt} ${info.width}×${info.height}` : '', fmtSize(info.size), info.version ? `من TinyStudio ${info.version}` : ''].filter(Boolean).join(' · ');
  show($('#imp-error'), false);
  $('#imp-go').disabled = false;
  $('#dlg-import').showModal();
}
$('#imp-cancel').onclick = () => $('#dlg-import').close();
$('#imp-go').onclick = async () => {
  const btn = $('#imp-go');
  btn.disabled = true;
  btn.textContent = 'جاري الاستيراد…';
  try {
    const r = await ts.importEpisodeFile(IMP.file);
    $('#dlg-import').close();
    toast(`انضافت الحلقة «${r.title}»`);
    if (S.view === 'home') renderHome();
    openEpisode(r.id);
  } catch (e) {
    const m = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    $('#imp-error').textContent = m === 'studio' ? STUDIO_MSG : `ما گدرت أستورد: ${m}`;
    show($('#imp-error'), true);
    btn.disabled = false;
  }
  btn.innerHTML = `${icon('upload')}<span>استيراد وفتح</span>`;
};
$('#btn-import-ep').onclick = () => importEpisodeFile();

// كلك يمين على حلقة بالصفحة الرئيسية
$('#episodes').addEventListener('contextmenu', (e) => {
  const c = e.target.closest('.ep');
  if (!c) return;
  e.preventDefault();
  const id = c.dataset.id;
  const items = [
    { label: 'فتح', icon: 'play', fn: () => openEpisode(id) },
    { label: 'تصدير كملف .tinystudio…', icon: 'download', fn: () => exportEpisodeFile(id), disabled: S.mode === 'studio' && !id.startsWith('ep-') },
  ];
  if (typeof episodeMenuExtra === 'function') items.push(...episodeMenuExtra(id));
  openMenu(e.clientX, e.clientY, items);
});

// ملف انفتح بدبل كلك (أو والبرنامج شغال)
async function checkPendingImport() {
  const f = await ts.pendingEpisodeFile().catch(() => null);
  if (f) setTimeout(() => importEpisodeFile(f), 300);
}
ts.on('transfer:request', checkPendingImport);
setTimeout(checkPendingImport, 1500);
