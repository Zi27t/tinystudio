// الشكل ينطبق قبل أول رسم حتى ما يومض: الثيم (أسود، رصاصي، أبيض)، والواجهة (كلاسيكي أو زجاجي)، ووضع التوفير
(() => {
  const r = document.documentElement;
  const ls = (k, d) => localStorage.getItem(k) || d;
  r.dataset.theme = ls('ts5-theme', 'gray');
  r.dataset.ui = ls('ts5-ui', 'classic');
  // زجاج ويندوز الحقيقي يحتاج ويندوز 11؛ إذا ما متوفر نرسم خلفية بديلة
  r.dataset.glass = ls('ts5-glass', 'native');
  if (localStorage.getItem('ts5-eco') === '1') r.dataset.eco = '1';
})();
