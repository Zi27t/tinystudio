-- قاعدة بيانات اشتراكات TinyStudio (Cloudflare D1)
CREATE TABLE IF NOT EXISTS codes (
  code TEXT PRIMARY KEY,               -- TS-XXXX-XXXX-XXXX
  plan TEXT NOT NULL,                  -- اسم الباقة: شهر، سنة، مدى الحياة...
  days INTEGER NOT NULL,               -- مدة الاشتراك بالأيام، 0 = مدى الحياة
  max_devices INTEGER NOT NULL DEFAULT 1,
  note TEXT NOT NULL DEFAULT '',       -- اسم الزبون أو رقمه
  status TEXT NOT NULL DEFAULT 'active', -- active | revoked
  created_at INTEGER NOT NULL,
  activated_at INTEGER,                -- أول تفعيل: المدة تبدي من هنا
  expires_at INTEGER,                  -- NULL = ما انفعل بعد أو مدى الحياة
  tier TEXT NOT NULL DEFAULT 'pro',    -- basic | pro
  price INTEGER NOT NULL DEFAULT 0,    -- سعر البيع بالدينار
  pay TEXT NOT NULL DEFAULT '',        -- zaincash | asia | cash | transfer | free | other
  ref TEXT,                            -- كود الدعوة مال هذا المشترك
  referred_by TEXT                     -- كود الدعوة الي اشترك بيه
);
CREATE UNIQUE INDEX IF NOT EXISTS codes_ref ON codes (ref);
CREATE INDEX IF NOT EXISTS codes_created ON codes (created_at);

CREATE TABLE IF NOT EXISTS devices (
  code TEXT NOT NULL,
  device TEXT NOT NULL,                -- بصمة الجهاز (hash)
  name TEXT NOT NULL DEFAULT '',       -- اسم الحاسبة
  version TEXT NOT NULL DEFAULT '',    -- نسخة البرنامج
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  PRIMARY KEY (code, device)
);

CREATE TABLE IF NOT EXISTS log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  code TEXT,
  device TEXT,
  event TEXT NOT NULL,
  ip TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS log_rate ON log (ip, event, at);
CREATE INDEX IF NOT EXISTS log_code ON log (code, at);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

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
