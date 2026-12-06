// نشر نسخة جديدة من TinyStudio لكل الأصدقاء:
// 1) يسأل عن رقم النسخة الجديدة والجديد بيها  2) يبني ملف التثبيت  3) يرفعه لـ GitHub Releases
// النسخ المثبتة عندهم تلگاه خلال ساعات (أو فوراً بإعادة التشغيل) وتنزّله وتثبّته
const fs = require('fs');
const path = require('path');
const https = require('https');
const readline = require('readline');
const { spawnSync } = require('child_process');

const root = path.join(__dirname, '..');
const cfgFile = path.join(root, 'release-config.json');
const pkgFile = path.join(root, 'package.json');
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((r) => rl.question(q, (a) => r(a.trim())));

function gh(method, url, token, body) {
  return new Promise((resolve) => {
    const req = https.request(
      url,
      { method, headers: { 'User-Agent': 'tinystudio-release', Authorization: `token ${token}`, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' } },
      (res) => {
        let d = '';
        res.on('data', (c) => (d += c));
        res.on('end', () => resolve({ status: res.statusCode, body: d }));
      },
    );
    req.on('error', (e) => resolve({ status: 0, body: String(e) }));
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

(async () => {
  if (root.length > 120) {
    console.log(`\nمسار المشروع طويل (${root.length} حرف). انقل مجلد TinyStudio لمسار قصير مثل C:\\TinyStudio قبل البناء.\n`);
    process.exit(1);
  }
  let cfg = fs.existsSync(cfgFile) ? JSON.parse(fs.readFileSync(cfgFile, 'utf8')) : {};
  if (!cfg.owner) {
    cfg.owner = await ask('اسم حسابك بـ GitHub: ');
    cfg.repo = (await ask('اسم مستودع الإصدارات (Enter = tinystudio-releases): ')) || 'tinystudio-releases';
    fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2) + '\n');
  }
  cfg.repo = cfg.repo || 'tinystudio-releases';

  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  const [ma, mi] = pkg.version.split('.').map(Number);
  const suggest = `${ma}.${mi + 1}.0`;
  const v = (await ask(`النسخة الحالية ${pkg.version}. رقم النسخة الجديدة (Enter = ${suggest}، أو اكتب ${pkg.version} حتى تنشر نفس النسخة): `)) || suggest;
  if (!/^\d+\.\d+\.\d+$/.test(v)) {
    console.log('رقم النسخة لازم يكون مثل 0.7.0');
    process.exit(1);
  }
  const notes = await ask('شنو الجديد بهاي النسخة؟ (سطر واحد، يطلع للأصدقاء بالتحديث): ');
  const token = process.env.GH_TOKEN || (await ask('توكن GitHub (ينسخ من github.com/settings/tokens، صلاحية repo أو Contents: write). ما ينحفظ: '));
  rl.close();
  if (!token) {
    console.log('لازم توكن GitHub حتى يرفع النسخة.');
    process.exit(1);
  }

  // المستودع: إذا مو موجود نسويه (عام، بس للإصدارات، بدون كود)
  const repo = await gh('GET', `https://api.github.com/repos/${cfg.owner}/${cfg.repo}`, token);
  if (repo.status === 404) {
    console.log(`أسوي المستودع ${cfg.owner}/${cfg.repo} (عام، للإصدارات بس)…`);
    const c = await gh('POST', 'https://api.github.com/user/repos', token, { name: cfg.repo, description: 'TinyStudio: ملفات التثبيت والتحديثات', private: false, has_issues: false, has_wiki: false, auto_init: true });
    if (c.status >= 300) {
      console.log(`ما گدرت أسوي المستودع (${c.status}): ${c.body.slice(0, 300)}`);
      process.exit(1);
    }
  } else if (repo.status >= 300) {
    console.log(`ما گدرت أوصل لـ GitHub (${repo.status}). تأكد من التوكن.`);
    process.exit(1);
  }

  pkg.version = v;
  fs.writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + '\n');
  if (notes) fs.writeFileSync(path.join(root, 'RELEASE_NOTES.md'), notes + '\n');
  console.log(`\nبناء TinyStudio ${v} ورفعه على github.com/${cfg.owner}/${cfg.repo}/releases …\n`);
  const r = spawnSync('npx', ['electron-builder', '--config', 'electron-builder.config.js', '--win', '--publish', 'always'], { cwd: root, stdio: 'inherit', shell: true, env: { ...process.env, GH_TOKEN: token } });
  if (r.status === 0) console.log(`\nخلص: النسخة ${v} انرفعت. الأصدقاء تجيهم تلقائياً، والرابط: https://github.com/${cfg.owner}/${cfg.repo}/releases/latest\n`);
  process.exit(r.status || 0);
})();
