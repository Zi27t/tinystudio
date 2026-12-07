-- TinyStudio 1.2: وقت آخر نشاط لكل جهاز باليوم (لعرض الاستهلاك مباشرة باللوحة)
ALTER TABLE usage_daily ADD COLUMN last_at INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS usage_live ON usage_daily (day, last_at);
