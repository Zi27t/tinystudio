// نموذج «اطلب كود»: يوصل لقسم طلبات الاشتراك بلوحة المطور
import { $, $$ } from './util.js';
import { getCur } from './prices.js';

let n = 0;
let tsKey = '';
let tsLoading = null;

function fields(id) {
  return `
    <div class="fld"><label for="rq-name-${id}">الاسم</label><input id="rq-name-${id}" name="name" required maxlength="60" autocomplete="name" /><span class="err" aria-live="polite"></span></div>
    <div class="fld"><label for="rq-contact-${id}">رقم الهاتف أو تلغرام أو البريد</label><input id="rq-contact-${id}" name="contact" required maxlength="80" dir="auto" autocomplete="tel" /><span class="err" aria-live="polite"></span></div>
    <div class="fld-row">
      <div class="fld"><label for="rq-tier-${id}">الباقة</label><select id="rq-tier-${id}" name="tier"><option value="pro">الاحترافية</option><option value="basic">العادية</option></select></div>
      <div class="fld"><label for="rq-plan-${id}">المدة</label><select id="rq-plan-${id}" name="plan"><option value="1">شهر</option><option value="3">3 أشهر</option><option value="12">سنة</option></select></div>
    </div>
    <div class="fld"><label for="rq-note-${id}">ملاحظة (اختياري)</label><textarea id="rq-note-${id}" name="note" rows="2" maxlength="300"></textarea></div>
    <div class="hp-field" aria-hidden="true"><label>اتركه فارغًا<input name="website" tabindex="-1" autocomplete="off" /></label></div>
    <div class="ts-box"></div>
    <button class="btn btn-ink btn-lg" type="submit"><span>اطلب كودي</span><span class="btn-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M19 12H5m0 0 6-6m-6 6 6 6" /></svg></span></button>
    <p class="rq-msg" role="status"></p>`;
}

function loadTurnstile() {
  if (!tsLoading)
    tsLoading = new Promise((ok, bad) => {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.async = true;
      s.onload = ok;
      s.onerror = bad;
      document.head.append(s);
    });
  return tsLoading;
}

export function prefill(form, { tier, plan }) {
  if (!form) return;
  if (tier) form.elements.tier.value = tier;
  if (plan) form.elements.plan.value = String(plan);
}

export function initRequestForms(turnstile) {
  tsKey = turnstile || '';
  $$('form[data-request]').forEach((form) => {
    if (form.dataset.ready) return;
    form.dataset.ready = '1';
    const id = ++n;
    form.innerHTML = fields(id);
    const t0 = Date.now();
    let token = '';
    if (tsKey)
      loadTurnstile()
        .then(() => window.turnstile.render($('.ts-box', form), { sitekey: tsKey, language: 'ar', callback: (t) => (token = t), 'expired-callback': () => (token = '') }))
        .catch(() => {});
    const msg = $('.rq-msg', form);
    const btn = $('button[type=submit]', form);
    const setErr = (name, text) => {
      const f = form.elements[name].closest('.fld');
      f.classList.toggle('bad', !!text);
      $('.err', f).textContent = text || '';
    };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const el = form.elements;
      const name = el.name.value.trim();
      const contact = el.contact.value.trim();
      setErr('name', name.length < 2 ? 'اكتب اسمك.' : '');
      setErr('contact', contact.length < 5 ? 'اكتب رقمًا أو معرّف تلغرام أو بريدًا نتواصل معك عليه.' : '');
      if (name.length < 2 || contact.length < 5) return (name.length < 2 ? el.name : el.contact).focus();
      if (tsKey && !token) {
        msg.className = 'rq-msg bad';
        msg.textContent = 'انتظر لحظة حتى يكتمل التحقق، ثم أرسل.';
        return;
      }
      btn.disabled = true;
      msg.className = 'rq-msg';
      msg.textContent = 'يرسل…';
      try {
        const r = await fetch('/api/request', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name, contact, tier: el.tier.value, plan: el.plan.value, note: el.note.value.trim(), currency: getCur(), website: el.website.value, e: Date.now() - t0, ts: token }),
        });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.ok) {
          form.innerHTML = '<div class="rq-done"><b>✓ وصل طلبك.</b><p>سنتواصل معك على الطريقة التي كتبتها أول ما تنفتح الاشتراكات.</p></div>';
          return;
        }
        msg.className = 'rq-msg bad';
        msg.textContent =
          d.error === 'rate' ? 'أرسلت طلبات كثيرة من هذا الاتصال. حاول بعد ساعة.' : d.error === 'captcha' ? 'لم يكتمل التحقق. حدّث الصفحة وحاول مرة أخرى.' : d.error === 'invalid' ? 'راجع الاسم وطريقة التواصل.' : 'تعذّر الإرسال. حاول مرة أخرى بعد قليل.';
      } catch {
        msg.className = 'rq-msg bad';
        msg.textContent = 'تعذّر الإرسال. تأكد من اتصالك بالإنترنت وحاول مرة أخرى.';
      }
      btn.disabled = false;
      if (window.turnstile && tsKey) window.turnstile.reset();
      token = '';
    });
  });
}
