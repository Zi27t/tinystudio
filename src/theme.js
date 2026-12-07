// الشكل ينطبق قبل أول رسم حتى ما يومض: الثيم (أسود، رصاصي، أبيض)، والواجهة (كلاسيكي أو حديث مثل ماك)، ولون التمييز، ووضع التوفير
(() => {
  const r = document.documentElement;
  const ls = (k, d) => localStorage.getItem(k) || d;
  r.dataset.theme = ls('ts5-theme', 'gray');
  let ui = ls('ts5-ui', 'classic');
  if (ui === 'glass') (ui = 'mac'), localStorage.setItem('ts5-ui', 'mac'); // الزجاجي (0.7.1) صار «حديث»
  r.dataset.ui = ui;
  // لون التمييز: ماك افتراضياً أزرق، والكلاسيكي ذهبي
  r.dataset.accent = ls('ts5-accent', ui === 'mac' ? 'blue' : 'gold');
  // خلفية Mica من ويندوز 11؛ إذا ما متوفرة نرسم الخلفية صلبة
  r.dataset.glass = ls('ts5-glass', 'native');
  if (localStorage.getItem('ts5-eco') === '1') r.dataset.eco = '1';
  // مؤشر الماوس: عادي أو مثل ماك
  r.dataset.cursor = ls('ts-cursor', 'normal');
})();
