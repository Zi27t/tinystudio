// صفحة تفعيل الاشتراك: تنفتح بدل البرنامج إذا ماكو اشتراك فعّال على هذا الجهاز
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICON = {
  warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 8v5M12 16.5v.01"/><circle cx="12" cy="12" r="9"/></svg>',
  wifi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M2 8.5a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16.3a5 5 0 0 1 6 0M12 20h.01"/></svg>',
  tick: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
};
const ERR = {
  bad_code: 'الكود غلط. تأكد منه وجرّب مرة ثانية.',
  in_use: 'هذا الكود مفعّل على جهاز ثاني. إذا غيّرت حاسبتك، اطلب من صاحب البرنامج يشيل الجهاز القديم من الكود.',
  expired: 'هذا الكود منتهي.',
  revoked: 'هذا الكود متوقف.',
  device_removed: 'هذا الجهاز انشال من الكود.',
  too_many: 'محاولات هواية. انتظر شوية وجرّب مرة ثانية.',
  network: 'ما گدرت أوصل لسيرفر الاشتراكات. تأكد من النت وجرّب.',
  no_server: 'هذي النسخة ما بيها سيرفر اشتراكات.',
};
const errText = (e) => ERR[e] || 'صار خطأ بالسيرفر. جرّب بعد شوية.';
const pad = (n) => String(n).padStart(2, '0');
const date = (t) => { const d = new Date(t); return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`; };
let ST = null;
let INFO = null;
let busy = false;

// 12 حرف بعد TS-، بمجاميع من 4
function fmt(v) {
  let r = String(v).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (r.length > 12 && r.startsWith('TS')) r = r.slice(2);
  return (r.slice(0, 12).match(/.{1,4}/g) || []).join('-');
}

function codeBox(btnText = 'تفعيل', primary = true) {
  return `<div class="code-in"><b>TS-</b><input id="g-code" placeholder="XXXX-XXXX-XXXX" spellcheck="false" autocomplete="off" /></div>
    <details class="ref-in"><summary>عندك كود دعوة من صديق؟</summary><input id="g-ref" placeholder="R......" spellcheck="false" autocomplete="off" maxlength="12" /></details>
    <button class="${primary ? 'primary ' : ''}go" id="g-go">${btnText}</button>`;
}
function contactBox() {
  if (!INFO || !INFO.contact) return '';
  const parts = String(INFO.contact).split(/(https?:\/\/[^\s]+)/g);
  const html = parts.map((p, i) => (i % 2 ? `<a data-url="${esc(p)}">${esc(p.replace(/^https?:\/\//, ''))}</a>` : esc(p))).join('');
  return `<div class="contact"><b>ما عندك كود؟</b>${html}</div>`;
}

// صاحب البرنامج طلب نسخة أحدث: نعرض حالة التحديث التلقائي
let UPD = null;
function updText(u) {
  if (!u) return 'نفحص التحديثات…';
  if (u.state === 'downloading') return `ينزل التحديث ${u.next || ''}: ${u.percent || 0}%`;
  if (u.state === 'ready') return `التحديث ${u.next || ''} جاهز. أعد التشغيل حتى يتثبت.`;
  if (u.state === 'available') return `لگينا التحديث ${u.next || ''}، ينزل هسه…`;
  if (u.state === 'checking') return 'نفحص التحديثات…';
  if (u.state === 'error') return 'ما گدرنا نفحص التحديثات. تأكد من النت وجرّب.';
  return 'ما لگينا التحديث بعد. جرّب بعد شوية، أو نزّله من رابط التحميل.';
}
function renderUpdate() {
  const s = ST;
  const u = UPD;
  const ready = u && u.state === 'ready';
  const busy = u && ['checking', 'available', 'downloading'].includes(u.state);
  $('#g-body').innerHTML = `<h1><span class="ic warn">${ICON.warn}</span>لازم تحدّث البرنامج</h1>
    <p class="lead">صاحب البرنامج طلب نسخة <span class="mono">${esc(s.minVersion)}</span> أو أحدث، ونسختك <span class="mono">${esc(s.version)}</span>. التحديث ينزل تلقائياً، وإعداداتك وحلقاتك تبقى مثل ما هي.</p>
    <div class="upd-line">${busy ? '<span class="spin"></span>' : ''}<span>${esc(updText(u))}</span></div>
    ${u && u.state === 'downloading' ? `<div class="upd-bar"><i style="width:${u.percent || 0}%"></i></div>` : ''}
    <div class="alt"><button class="primary" id="g-upd" ${busy ? 'disabled' : ''}>${ready ? 'أعد التشغيل وثبّت' : 'افحص التحديث'}</button></div>
    ${INFO && INFO.download ? `<div class="contact"><b>أو نزّله بنفسك</b><a data-url="${esc(INFO.download)}">${esc(INFO.download.replace(/^https?:\/\//, ''))}</a></div>` : ''}`;
  $('#g-upd').onclick = () => (ready ? ts.installUpdate() : ts.checkUpdate());
  document.querySelectorAll('.contact a').forEach((a) => (a.onclick = () => ts.openExternal(a.dataset.url)));
}

function render(note = '') {
  const s = ST || { state: 'none' };
  if (s.updateRequired) return renderUpdate();
  let h = '';
  const same = s.code ? `<span class="mono">${esc(s.masked)}</span>` : '';
  if (s.state === 'expired') {
    h = `<h1><span class="ic warn">${ICON.warn}</span>انتهى اشتراكك</h1>
      <p class="lead">اشتراكك ${same} انتهى${s.expires ? ' بتاريخ ' + date(s.expires) : ''}. إذا جددته ويه صاحب البرنامج، اضغط «تحقق». أو اكتب كود جديد.</p>
      <div class="alt"><button class="primary" id="g-retry">تحقق من التجديد</button></div>
      <div class="or">أو كود جديد</div>${codeBox('تفعيل الكود الجديد', false)}`;
  } else if (s.state === 'revoked' || s.state === 'bad_code') {
    h = `<h1><span class="ic bad">${ICON.warn}</span>الاشتراك متوقف</h1>
      <p class="lead">الكود ${same} متوقف. تواصل ويه صاحب البرنامج، أو اكتب كود جديد.</p>
      <div class="alt"><button id="g-retry">تحقق مرة ثانية</button></div>
      <div class="or">أو كود جديد</div>${codeBox('تفعيل الكود الجديد', false)}`;
  } else if (s.state === 'device_removed') {
    h = `<h1><span class="ic warn">${ICON.warn}</span>فعّل هذا الجهاز من جديد</h1>
      <p class="lead">هذا الجهاز انشال من الكود ${same}. إذا بيه مكان فارغ، يرجع ينفعل بضغطة.</p>
      <div class="alt"><button class="primary" id="g-retry">فعّل من جديد</button></div>
      <div class="or">أو كود جديد</div>${codeBox('تفعيل الكود الجديد', false)}`;
  } else if (s.state === 'offline') {
    h = `<h1><span class="ic warn">${ICON.wifi}</span>نحتاج نت حتى نتحقق</h1>
      <p class="lead">صار أكثر من 3 أيام من آخر تحقق من اشتراكك ${same}. اتصل بالنت واضغط «تحقق».</p>
      <div class="alt"><button class="primary" id="g-check">تحقق</button></div>`;
  } else {
    h = `<h1>فعّل اشتراكك</h1>
      <p class="lead">اكتب كود الاشتراك الي وصلك حتى تفتح البرنامج. الكود ينفعل على هذا الجهاز.</p>${codeBox()}`;
  }
  $('#g-body').innerHTML = h + `<div class="err" id="g-err">${esc(note)}</div>` + contactBox();
  bind();
}

function bind() {
  const inp = $('#g-code');
  if (inp) {
    inp.addEventListener('input', () => {
      const pos = inp.value.length === inp.selectionStart;
      inp.value = fmt(inp.value);
      if (pos) inp.selectionStart = inp.selectionEnd = inp.value.length;
      $('#g-err').textContent = '';
    });
    inp.addEventListener('keydown', (e) => e.key === 'Enter' && go());
    if (ST && ST.state === 'none') setTimeout(() => inp.focus(), 60);
  }
  const g = $('#g-go');
  if (g) g.onclick = go;
  const r = $('#g-retry');
  if (r) r.onclick = () => run(r, () => ts.licenseActivate(ST.code));
  const c = $('#g-check');
  if (c) c.onclick = () => run(c, () => ts.licenseCheck());
  document.querySelectorAll('.contact a').forEach((a) => (a.onclick = () => ts.openExternal(a.dataset.url)));
}

function go() {
  const raw = fmt($('#g-code').value);
  if (raw.length !== 14) {
    $('#g-err').textContent = 'الكود 12 حرف ورقم بعد TS-';
    $('#g-code').focus();
    return;
  }
  const ref = $('#g-ref') ? $('#g-ref').value.trim() : '';
  run($('#g-go'), () => ts.licenseActivate('TS-' + raw, ref || undefined));
}

async function run(btn, fn) {
  if (busy) return;
  busy = true;
  const label = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<span class="spin"></span>';
  let r;
  try {
    r = await fn();
  } catch {
    r = { result: 'error', error: 'server_error' };
  }
  busy = false;
  if (r && r.ok) return success(r);
  ST = r || ST;
  const typed = $('#g-code') ? $('#g-code').value : '';
  render(r && r.error ? errText(r.error) : r && r.state === 'offline' ? ERR.network : '');
  if (typed && $('#g-code')) $('#g-code').value = typed;
  if (btn.isConnected) (btn.disabled = false), (btn.innerHTML = label);
}

function success(s) {
  const until = s.expires ? `لحد ${date(s.expires)}` : 'مدى الحياة';
  const gift = s.referral && s.referral.applied && s.referral.days ? `<p class="lead gift">🎁 انضافت ${s.referral.days} أيام هدية من دعوة صديقك.</p>` : '';
  $('#g-body').innerHTML = `<div class="done"><div class="tick">${ICON.tick}</div><h1>تم التفعيل</h1>
    <p class="lead">اشتراك ${esc(s.plan || '')}، ${until}.</p>${gift}</div>`;
  setTimeout(() => ts.licenseContinue(), 1400);
}

(async () => {
  ST = await ts.licenseStatus();
  $('#g-ver').textContent = 'نسخة ' + ST.version;
  $('#g-foot').textContent = `هذا الجهاز: ${ST.device} · ${ST.machine}`;
  if (ST.ok) return ts.licenseContinue();
  render();
  INFO = await ts.licenseInfo();
  if (INFO && INFO.contact) {
    const typed = $('#g-code') ? $('#g-code').value : '';
    const note = $('#g-err') ? $('#g-err').textContent : '';
    render(note);
    if (typed && $('#g-code')) $('#g-code').value = typed;
  }
})();
ts.on('license:status', (s) => {
  if (busy) return;
  ST = s;
  if (s.ok) return ts.licenseContinue();
  render();
});
ts.on('update:status', (u) => {
  UPD = u;
  if (ST && ST.updateRequired) renderUpdate();
});
ts.updateState().then((u) => {
  UPD = u;
  if (ST && ST.updateRequired) {
    renderUpdate();
    if (!u || ['idle', 'none', 'error'].includes(u.state)) ts.checkUpdate();
  }
});
