// حفظ آمن (1.3): الملف ينكتب بملف مؤقت وبعدين ينبدل بضربة وحدة، والنسخة السابقة تبقى .bak
// قبل كانت الإعدادات والاشتراك وجلسة Claude تنكتب مباشرة: إذا انطفت الحاسبة وقت الكتابة ينخرب الملف ويرجع كلشي للافتراضي
const fs = require('fs');
const path = require('path');

function writeSafe(file, data, { backup = true } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, data);
  if (backup) {
    try {
      // النسخة السابقة تبقى بس إذا كانت سليمة (حتى ما نبدّل نسخة زينة بوحدة خربانة)
      const prev = fs.readFileSync(file, 'utf8');
      JSON.parse(prev);
      fs.writeFileSync(`${file}.bak`, prev);
    } catch {}
  }
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    // ويندوز أحياناً يرفض الاستبدال إذا برنامج ثاني فاتح الملف (مضاد فيروسات مثلاً): نكتب مباشرة
    try {
      fs.writeFileSync(file, data);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
}

function writeJsonSafe(file, obj, opts) {
  writeSafe(file, typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2), opts);
}

// يقرا JSON، وإذا الملف خربان يرجع للنسخة الاحتياطية
function readJsonSafe(file, fallback = null) {
  for (const f of [file, `${file}.bak`]) {
    try {
      const v = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (v != null) return v;
    } catch {}
  }
  return fallback;
}

module.exports = { writeSafe, writeJsonSafe, readJsonSafe };
