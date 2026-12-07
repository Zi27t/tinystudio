// أدوات صغيرة مشتركة
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
export const sleep = (ms) => new Promise((r) => setTimeout(r, reduced ? Math.min(ms, 60) : ms));
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// يشتغل مرة وحدة لما العنصر يدخل الشاشة
export function onView(el, fn, threshold = 0.35) {
  const io = new IntersectionObserver(
    (es) => {
      if (es.some((e) => e.isIntersecting)) {
        io.disconnect();
        fn();
      }
    },
    { threshold },
  );
  io.observe(el);
}

// يتابع هل العنصر ظاهر (للحلقات اللي لازم توقف لما ما تبين)
export function watchView(el, fn, threshold = 0.2) {
  const io = new IntersectionObserver((es) => fn(es[es.length - 1].isIntersecting), { threshold });
  io.observe(el);
  return io;
}
