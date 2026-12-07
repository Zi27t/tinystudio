// «جرّبه الآن»: شريط Claude مصغّر يفكر ويخطط ويعدّل لقطة حقيقية الشكل أمام الزائر
import { $, $$, sleep, onView, reduced } from './util.js';

const SC = {
  route: {
    say: 'ارسم سهم من بغداد إلى القاهرة على الخريطة',
    think: 'يريد مسارًا على الخريطة. أقرأ كود اللقطة أولًا حتى أعرف مكان الخريطة وأبعادها، ثم أضيف دبوسين وسهمًا يُرسم بالتدريج.',
    plan: ['قراءة كود اللقطة 03', 'دبوس لبغداد وآخر للقاهرة', 'سهم يُرسم خلال ثانية'],
    reply: 'أضفت دبوسين لبغداد والقاهرة، وسهمًا أحمر يُرسم بينهما. تشوفه الآن بالمعاينة.',
    cls: 's-route',
    words: /سهم|خريطة|خارطة|بغداد|القاهرة|مسار|دبوس/,
  },
  char: {
    say: 'خلّ الشخصية تدخل من اليمين وتقول: أهلاً بكم',
    think: 'الشخصية موجودة بمكتبة الشخصيات. أضيفها خارج الإطار من اليمين، وأحرّكها للداخل بحركة ناعمة، ثم فقاعة كلام.',
    plan: ['إضافة المؤرخ خارج الإطار', 'دخول من اليمين بـ 18 فريم', 'فقاعة: «أهلاً بكم!»'],
    reply: 'المؤرخ يدخل من اليمين ويلوّح، وبعدها تطلع فقاعة «أهلاً بكم!».',
    cls: 's-char',
    words: /شخصي|مؤرخ|المؤرخ|تدخل|يدخل|يمين|فقاعة|أهلا|اهلا/,
  },
  title: {
    say: 'أضف عنوانًا ذهبيًا بحركة كتابة: قصة الخريطة',
    think: 'عنوان بأعلى اللقطة بلون القناة الذهبي. أكتبه حرفًا حرفًا من اليمين، وأرسم خطًا تحته بعد ما يكتمل.',
    plan: ['خط العنوان من هوية القناة', 'كتابة من اليمين حرفًا حرفًا', 'خط ذهبي تحت العنوان'],
    reply: 'أضفت العنوان «قصة الخريطة» بالذهبي، يُكتب من اليمين ويظهر تحته خط.',
    cls: 's-title',
    words: /عنوان|ذهبي|كتابة|اكتب|نص/,
  },
  sunset: {
    say: 'خلّ الخلفية غروب، والألوان أدفأ شوي',
    think: 'أبدّل لون السماء إلى ألوان الغروب الفاتحة، وأدفّئ لون اليابسة، وأضيف شمسًا تنزل ببطء.',
    plan: ['ألوان غروب فاتحة للسماء', 'لون أدفأ لليابسة', 'شمس تنزل ببطء'],
    reply: 'صارت الخلفية غروبًا هادئًا بألوان دافئة، والشمس تنزل ببطء.',
    cls: 's-sunset',
    words: /غروب|خلفية|سماء|ألوان|الوان|لون|دافئ|ادفأ|أدفأ|شمس/,
  },
};

export function initDemo() {
  const root = $('.demo');
  if (!root) return;
  const dp = $('.dp', root);
  const feed = $('.dp-feed', root);
  const form = $('.dp-compose', root);
  const input = $('.dp-input', root);
  const mic = $('.dp-mic', root);
  const send = $('.dp-send', root);
  const chips = $$('.dp-chip', root);
  const svg = $('.ds-svg', root);
  const tc = $('.ds-tc', root);
  const scrub = $('.ds-scrub i', root);
  const ctxEl = $('.dp-ctx', root);
  let ctx = 184;
  let busy = false;
  let started = false;

  const el = (cls, html = '') => {
    const d = document.createElement('div');
    d.className = cls;
    d.innerHTML = html;
    feed.append(d);
    feed.scrollTo({ top: feed.scrollHeight, behavior: reduced ? 'auto' : 'smooth' });
    return d;
  };
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  async function stream(node, text, cps = 70) {
    if (reduced) return void (node.textContent = text);
    const words = text.split(' ');
    for (let i = 1; i <= words.length; i++) {
      node.textContent = words.slice(0, i).join(' ');
      if (i % 3 === 0) feed.scrollTop = feed.scrollHeight;
      await sleep(1000 / (cps / 5));
    }
  }
  const setBusy = (on) => {
    busy = on;
    dp.classList.toggle('busy', on);
    [...chips, mic, send].forEach((b) => (b.disabled = on));
    input.disabled = on;
  };
  const setCtx = () => {
    ctxEl.querySelector('b').textContent = `${ctx}K / 1M`;
    ctxEl.style.setProperty('--ctx', (ctx / 1000).toFixed(3));
  };
  const apply = (cls) => {
    svg.classList.remove(cls);
    void svg.getBoundingClientRect();
    svg.classList.add(cls);
  };

  // المعاينة: عداد وقت يمشي ويا شريط تقدّم
  let frameN = 3 * 30 + 12;
  setInterval(() => {
    if (document.hidden) return;
    frameN = (frameN + 3) % (30 * 20);
    const s = Math.floor(frameN / 30);
    const f = frameN % 30;
    tc.textContent = `00:00:${String(s).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
    scrub.style.transform = `scaleX(${(frameN / (30 * 20)).toFixed(3)})`;
  }, 100);

  const ORDER = ['title', 'char', 'sunset', 'route'];
  async function run(text, via, key) {
    if (busy || !text.trim()) return;
    setBusy(true);
    const t0 = performance.now();
    const sys = $('.m-sys', feed);
    sys && sys.remove();
    const sc = key ? SC[key] : ORDER.map((k) => SC[k]).find((x) => x.words.test(text));
    el('m-user', `${via ? '<span class="via">🎙 ملاحظة بالصوت</span>' : ''}${esc(text)}`);
    input.value = '';
    await sleep(450);
    if (!sc) {
      const th = el('m-think live', '<b>✻ يفكر</b><span></span>');
      await stream($('span', th), 'هذا العرض المصغّر يفهم أربع ملاحظات فقط.');
      th.classList.remove('live');
      const rp = el('m-reply');
      await stream(rp, 'جرّب واحدة من الاقتراحات تحت. داخل البرنامج تكتب أي ملاحظة تريدها، وClaude يعدّل اللقطة بالكود.');
      el('m-status', `<b>✓ انتهى</b> · ${((performance.now() - t0) / 1000).toFixed(1)}ث`);
      return setBusy(false);
    }
    // يفكر
    const th = el('m-think live', '<b>✻ يفكر</b><span></span>');
    await stream($('span', th), sc.think);
    th.classList.remove('live');
    await sleep(250);
    // الخطة
    const plan = el('m-plan', `<span>خطة العمل · 0/${sc.plan.length}</span>` + sc.plan.map((p) => `<div><i></i>${esc(p)}</div>`).join(''));
    const rows = $$('div', plan);
    const head = $('span', plan);
    const tick = (i) => {
      rows.forEach((r, j) => {
        r.classList.toggle('done', j < i);
        r.classList.toggle('now', j === i);
      });
      head.textContent = `خطة العمل · ${Math.min(i, rows.length)}/${rows.length}`;
    };
    tick(0);
    await sleep(500);
    // يقرأ
    const t1 = el('m-tool', '<i></i>يقرأ <code>src/shots/s03.tsx</code>');
    await sleep(800);
    t1.classList.add('ok');
    t1.childNodes[1].textContent = 'قرأ ';
    tick(1);
    await sleep(350);
    // يعدّل، واللقطة تتغيّر
    const t2 = el('m-tool', '<i></i>يعدّل <code>src/shots/s03.tsx</code>');
    await sleep(700);
    apply(sc.cls);
    t2.classList.add('ok');
    t2.childNodes[1].textContent = 'عدّل ';
    tick(2);
    await sleep(1100);
    tick(3);
    await sleep(300);
    const rp = el('m-reply');
    await stream(rp, sc.reply);
    ctx += 6 + Math.round(Math.random() * 4);
    setCtx();
    el('m-status', `<b>✓ تمّت</b> · ${((performance.now() - t0) / 1000).toFixed(1)}ث · السياق <span dir="ltr">${ctx}K</span>`);
    setBusy(false);
  }

  chips.forEach((c) => c.addEventListener('click', () => run(SC[c.dataset.sc].say, false, c.dataset.sc)));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run(input.value);
  });

  // المايك: يسمع، يكتب، ويرسل
  mic.addEventListener('click', async () => {
    if (busy) return;
    setBusy(true);
    form.classList.add('rec');
    await sleep(1900);
    form.classList.remove('rec');
    const text = SC.sunset.say;
    for (let i = 1; i <= text.length; i++) {
      input.value = text.slice(0, i);
      await sleep(22);
    }
    await sleep(350);
    setBusy(false);
    run(text, true, 'sunset');
  });

  $('.dp-reset', root).addEventListener('click', () => {
    if (busy) return;
    Object.values(SC).forEach((x) => svg.classList.remove(x.cls));
    feed.innerHTML = '<div class="m-sys">لقطة جديدة. اختر ملاحظة من الأسفل، أو اضغط المايك وتكلّم.</div>';
    ctx = 184;
    setCtx();
  });

  // أول ما يبين القسم، Claude يجرّب ملاحظة وحده
  onView(
    root.querySelector('.demo-box'),
    async () => {
      if (started) return;
      started = true;
      await sleep(900);
      if (!feed.querySelector('.m-user')) run(SC.route.say, false, 'route');
    },
    0.55,
  );
}
