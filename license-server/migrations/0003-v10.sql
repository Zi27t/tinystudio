-- ترقية قاعدة 0.9 إلى 1.0: الإحالة وإحصائيات الاستخدام
ALTER TABLE codes ADD COLUMN ref TEXT;
ALTER TABLE codes ADD COLUMN referred_by TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS codes_ref ON codes (ref);

CREATE TABLE IF NOT EXISTS referrals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  referrer TEXT NOT NULL,     -- كود صاحب الدعوة
  friend TEXT NOT NULL,       -- الكود الجديد
  ref TEXT NOT NULL,
  days_referrer INTEGER NOT NULL DEFAULT 0,
  days_friend INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS referrals_referrer ON referrals (referrer);

-- استخدام كل جهاز باليوم (يجي ويه التحقق الدوري)
CREATE TABLE IF NOT EXISTS usage_daily (
  day TEXT NOT NULL,
  device TEXT NOT NULL,
  code TEXT,
  version TEXT NOT NULL DEFAULT '',
  tin INTEGER NOT NULL DEFAULT 0,
  tout INTEGER NOT NULL DEFAULT 0,
  cr INTEGER NOT NULL DEFAULT 0,
  cw INTEGER NOT NULL DEFAULT 0,
  cost REAL NOT NULL DEFAULT 0,
  msgs INTEGER NOT NULL DEFAULT 0,
  features TEXT NOT NULL DEFAULT '{}',
  pings INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, device)
);
CREATE INDEX IF NOT EXISTS usage_code ON usage_daily (code, day);
