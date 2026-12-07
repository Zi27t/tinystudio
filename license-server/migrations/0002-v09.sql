-- ترقية قاعدة 0.7 إلى 0.9: الباقات، المبيعات، تقارير الأخطاء
ALTER TABLE codes ADD COLUMN tier TEXT NOT NULL DEFAULT 'pro';
ALTER TABLE codes ADD COLUMN price INTEGER NOT NULL DEFAULT 0;
ALTER TABLE codes ADD COLUMN pay TEXT NOT NULL DEFAULT '';
-- سجل المبيعات: كل بيعة أو تجديد أو ترقية
CREATE TABLE IF NOT EXISTS sales (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  code TEXT,
  amount INTEGER NOT NULL DEFAULT 0,
  pay TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'new',     -- new | renew | upgrade
  note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS sales_at ON sales (at);
CREATE INDEX IF NOT EXISTS sales_code ON sales (code);

-- تقارير الأخطاء من البرنامج (بموافقة المستخدم)
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  code TEXT,
  device TEXT,
  name TEXT NOT NULL DEFAULT '',
  version TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  stack TEXT NOT NULL DEFAULT '',
  ctx TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  seen INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS reports_at ON reports (at);
