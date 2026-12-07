// TinyStudio 1.0: طابور الإنتاج: Claude يبني كذا حلقة ورا بعض (مثلاً بالليل) ويوصلك تنبيه الصبح
const APS = { st: { running: false, cur: null, jobs: [] } };
const AP_LABEL = { pending: 'بالانتظار', running: 'يشتغل هسه', waiting: 'ينتظر تجدد حد Claude', done: 'خلصت', failed: 'ما كملت', stopped: 'انوگفت' };
const apErr = (e) => {
  const m = String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  return m === 'studio' ? 'طابور الإنتاج لحلقات TinyStudio المستقلة وقنوات الستايل، مو الاستوديو الكامل.' : m === 'empty' ? 'أضف حلقات للطابور أول' : m;
};

async function openAutoprod() {
  if (!needPro('autoprod')) return;
  if (S.mode === 'studio') return toast(apErr('studio'), true);
  APS.st = await ts.autoprodState();
  paintAutoprod();
  await paintApPick();
  $('#dlg-autoprod').showModal();
}
async function apAdd(ids) {
  if (!needPro('autoprod')) return;
  if (S.mode === 'studio') return toast(apErr('studio'), true);
  try {
    const r = await ts.autoprodAdd(ids);
    APS.st = r;
    paintAutoprod();
    toast(r.added ? `انضافت ${r.added === 1 ? 'حلقة' : r.added === 2 ? 'حلقتين' : r.added + ' حلقات'} لطابور الإنتاج` : 'موجودة بالطابور من قبل');
  } catch (e) {
    toast(apErr(e), true);
  }
}
function apMeta(j) {
  const prog = j.total ? `${j.done || 0}/${j.total} لقطة` : 'بدون خطة بعد';
  const when = j.finished && (j.state === 'done' || j.state === 'failed') ? new Date(j.finished).toLocaleTimeString('ar-IQ', { hour: 'numeric', minute: '2-digit' }) : '';
  return [AP_LABEL[j.state] || j.state, prog, when].filter(Boolean).join(' · ');
}
function paintAutoprod() {
  const st = APS.st;
  const list = $('#ap-list');
  if (list) {
    list.innerHTML = st.jobs.length
      ? st.jobs
          .map((j, i) => {
            const pct = j.total ? Math.round(((j.done || 0) / j.total) * 100) : 0;
            const live = j.state === 'running' || j.state === 'waiting';
            return `<div class="ap-job ${j.state}" data-id="${esc(j.id)}">
          <div class="ap-ic">${live ? '<span class="mini-spin"></span>' : icon(j.state === 'done' ? 'check' : j.state === 'failed' ? 'alert' : j.state === 'stopped' ? 'pause' : 'film')}</div>
          <div class="ap-info"><b>${esc(j.title || j.id)}</b><div class="muted small">${esc(apMeta(j))}</div>${j.note ? `<div class="ap-note small">${esc(j.note)}</div>` : ''}${live || (j.total && j.state !== 'done') ? `<div class="ap-bar"><i style="width:${pct}%"></i></div>` : ''}</div>
          <div class="ap-acts">
            ${j.state === 'done' || j.state === 'failed' || j.state === 'stopped' ? `<button type="button" class="small-btn" data-act="open">فتح</button>` : ''}
            ${j.state === 'pending' && i > 0 ? `<button type="button" class="icon-btn sm" data-act="up" title="قدّمها">↑</button>` : ''}
            ${(j.state === 'failed' || j.state === 'stopped') ? `<button type="button" class="small-btn" data-act="retry">أعد</button>` : ''}
            <button type="button" class="icon-btn sm" data-act="remove" title="شيلها من الطابور">×</button>
          </div></div>`;
          })
          .join('')
      : '<div class="ap-empty">الطابور فاضي. أضف حلقات من تحت، أو كلك يمين على حلقة بالصفحة الرئيسية ← «أضف لطابور الإنتاج».</div>';
    const pending = st.jobs.filter((j) => j.state === 'pending').length;
    show($('#ap-run'), !st.running);
    show($('#ap-stop'), st.running);
    $('#ap-run').disabled = !pending;
    $('#ap-state').textContent = st.running ? 'شغال' : pending ? `${pending} بالانتظار` : '';
    $('#ap-state').classList.toggle('on', st.running);
  }
  // شارة بالشريط العلوي
  const cur = st.jobs.find((j) => j.id === st.cur);
  const left = st.jobs.filter((j) => j.state === 'pending').length;
  show($('#ap-pill'), st.running);
  if (st.running) $('#ap-pill-text').textContent = cur ? `Claude يبني «${(cur.title || '').slice(0, 22)}»${cur.total ? ` ${cur.done || 0}/${cur.total}` : ''}${left ? ` · باقي ${left}` : ''}` : 'طابور الإنتاج';
  const hb = $('#btn-autoprod-n');
  if (hb) (hb.textContent = left || ''), show(hb, !!left);
}
async function paintApPick() {
  const box = $('#ap-pick');
  if (!box) return;
  let list = [];
  try {
    list = (await ts.listEpisodes()).filter((e) => e.isMain && String(e.id).startsWith('ep-'));
  } catch {}
  const queued = new Set(APS.st.jobs.filter((j) => j.state === 'pending' || j.state === 'running' || j.state === 'waiting').map((j) => j.id));
  const items = list.filter((e) => !queued.has(e.id));
  box.innerHTML = items.length
    ? items
        .map((e) => {
          const done = e.shotsTotal && e.shotsDone === e.shotsTotal;
          return `<label class="ap-opt ${done ? 'done' : ''}"><input type="checkbox" value="${esc(e.id)}" ${done ? '' : ''} /><span>${esc(e.title)}</span><em class="muted small">${e.shotsTotal ? `${e.shotsDone}/${e.shotsTotal}${done ? ' · خالصة' : ''}` : 'جديدة'}</em></label>`;
        })
        .join('')
    : '<div class="muted small" style="padding:8px">كل الحلقات بالطابور، أو ما في حلقات بعد.</div>';
}
$('#ap-add-sel').onclick = async () => {
  const ids = $$('#ap-pick input:checked').map((i) => i.value);
  if (!ids.length) return toast('اختار حلقة أو أكثر', true);
  await apAdd(ids);
  paintApPick();
};
$('#ap-list').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const id = b.closest('.ap-job').dataset.id;
  try {
    if (b.dataset.act === 'remove') APS.st = await ts.autoprodRemove(id);
    else if (b.dataset.act === 'up') APS.st = await ts.autoprodMove(id, -1);
    else if (b.dataset.act === 'retry') APS.st = await ts.autoprodAdd([id]);
    else if (b.dataset.act === 'open') return $('#dlg-autoprod').close(), openEpisode(id);
  } catch (err) {
    toast(apErr(err), true);
  }
  paintAutoprod();
  paintApPick();
});
$('#ap-run').onclick = async () => {
  try {
    APS.st = await ts.autoprodRun();
    paintAutoprod();
    toast('بدأ طابور الإنتاج. تگدر تصغّر البرنامج، وراح يوصلك تنبيه بكل حلقة تخلص.');
  } catch (e) {
    toast(apErr(e), true);
  }
};
$('#ap-stop').onclick = async () => {
  APS.st = await ts.autoprodStop();
  paintAutoprod();
};
$('#ap-clear').onclick = async () => {
  APS.st = await ts.autoprodClear();
  paintAutoprod();
  paintApPick();
};
$('#ap-close').onclick = () => $('#dlg-autoprod').close();
$('#ap-pill').onclick = () => openAutoprod();
$('#btn-autoprod').onclick = () => openAutoprod();
ts.on('autoprod:status', (st) => {
  const prevDone = APS.st.jobs.filter((j) => j.state === 'done').length;
  APS.st = st;
  paintAutoprod();
  if (S.view === 'home' && st.jobs.filter((j) => j.state === 'done').length !== prevDone) renderHome();
});
// كلك يمين على حلقة: أضف لطابور الإنتاج
function episodeMenuExtra(id) {
  if (S.mode === 'studio' || !String(id).startsWith('ep-')) return [];
  return ['-', { label: 'أضف لطابور الإنتاج', icon: 'layers', fn: () => apAdd([id]) }];
}
ts.autoprodState()
  .then((st) => ((APS.st = st), paintAutoprod()))
  .catch(() => {});
