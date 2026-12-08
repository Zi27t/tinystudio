-- 1.5: الموقع wadih.pro يكتب بنفس القاعدة
-- عدّاد تحميلات ملف التثبيت من الموقع، لكل يوم ونسخة
CREATE TABLE IF NOT EXISTS downloads_daily (
  day TEXT NOT NULL,                   -- YYYY-MM-DD (UTC)
  version TEXT NOT NULL DEFAULT '',
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, version)
);

-- طلبات «اطلب كود» من صفحة الأسعار
CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  name TEXT NOT NULL,
  contact TEXT NOT NULL,               -- رقم أو تلغرام أو بريد
  tier TEXT NOT NULL DEFAULT '',       -- basic | pro
  plan TEXT NOT NULL DEFAULT '',       -- 1 | 3 | 12 (أشهر)
  currency TEXT NOT NULL DEFAULT '',   -- IQD | USD | SAR
  note TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  ip_hash TEXT NOT NULL DEFAULT '',    -- بصمة يومية للاتصال (مو الـ IP نفسه)
  status TEXT NOT NULL DEFAULT 'new'   -- new | done
);
CREATE INDEX IF NOT EXISTS leads_at ON leads (at);
CREATE INDEX IF NOT EXISTS leads_ip ON leads (ip_hash, at);
