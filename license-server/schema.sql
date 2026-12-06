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
  expires_at INTEGER                   -- NULL = ما انفعل بعد أو مدى الحياة
);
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
