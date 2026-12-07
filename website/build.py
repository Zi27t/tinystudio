# بناء موقع واضح برو: الصور، والخطوط، والمشهد ثلاثي الأبعاد، وصفحات الخصوصية والشروط
# python build.py <مجلد node_modules فيه three والخطوط> <مجلد لقطات البرنامج PNG>
import html
import os
import re
import shutil
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
PUB = os.path.join(HERE, "public")
APP = os.path.dirname(HERE)
DEPS = sys.argv[1]
SHOTS = sys.argv[2]
A = lambda *p: os.path.join(PUB, "assets", *p)
os.makedirs(A("img"), exist_ok=True)
os.makedirs(A("fonts"), exist_ok=True)
os.makedirs(A("js"), exist_ok=True)

# ---------- الخطوط ----------
fs = os.path.join(DEPS, "@fontsource")
for w in (400, 500, 600, 700):
    shutil.copy(os.path.join(fs, "ibm-plex-sans-arabic", "files", f"ibm-plex-sans-arabic-arabic-{w}-normal.woff2"), A("fonts", f"plex-arabic-{w}.woff2"))
for w in (500, 600, 700):
    shutil.copy(os.path.join(fs, "plus-jakarta-sans", "files", f"plus-jakarta-sans-latin-{w}-normal.woff2"), A("fonts", f"jakarta-{w}.woff2"))

# ---------- الأيقونة ----------
icon = Image.open(os.path.join(APP, "src", "assets", "icon.png")).convert("RGBA")
for s in (64, 256):
    icon.resize((s, s), Image.LANCZOS).save(A("img", f"icon-{s}.png"), optimize=True)

# ---------- لقطات البرنامج ----------
def clean_studio(im):
    # اسم ملف التجربة على مقطع الصوت يصير اسم طبيعي
    d = ImageDraw.Draw(im)
    d.rectangle((436, 1566, 600, 1595), fill=(38, 80, 59))
    try:
        f = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 25)
    except Exception:
        f = ImageFont.load_default()
    d.text((444, 1581), "voiceover.mp3", font=f, fill=(236, 242, 238), anchor="lm")
    return im


SHOT = {}
for name in ("studio", "audio", "sounds", "export"):
    im = Image.open(os.path.join(SHOTS, f"app-{name}.png")).convert("RGB")
    if name == "studio":
        im = clean_studio(im)
    SHOT[name] = im
    for w in (1200, 1600, 2400, 3120):
        if name != "studio" and w != 1200:
            continue
        r = im if w == im.width else im.resize((w, round(w * im.height / im.width)), Image.LANCZOS)
        r.save(A("img", f"app-{name}-{w}.webp"), quality=84 if w < 3000 else 82, method=6)
        if w == 1200:
            r.save(A("img", f"app-{name}-{w}.jpg"), quality=86, optimize=True, progressive=True)

# لقطة الخريطة وحدها (من المعاينة) لبطاقات الشورتس والهوية
SHOT["studio"].crop((161, 263, 1828, 1196)).resize((1000, 560), Image.LANCZOS).save(A("img", "scene-map-1000.webp"), quality=86, method=6)

# ---------- صورة المشاركة (1200×630) ----------
og = Image.new("RGB", (1200, 630), (246, 244, 239))
shot = SHOT["studio"].resize((900, round(900 * 940 / 1560)), Image.LANCZOS)
mask = Image.new("L", shot.size, 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, shot.size[0], shot.size[1]), 22, fill=255)
sh = Image.new("RGBA", (1200, 630), (0, 0, 0, 0))
ImageDraw.Draw(sh).rounded_rectangle((60, 210, 60 + 900, 210 + shot.size[1]), 26, fill=(40, 30, 10, 40))
og.paste(sh, (0, 6), sh)
og.paste(shot, (60, 200), mask)
d = ImageDraw.Draw(og)
og.paste(icon.resize((70, 70), Image.LANCZOS), (1070, 60), icon.resize((70, 70), Image.LANCZOS))
try:
    f1 = ImageFont.truetype(os.path.join(DEPS, "@fontsource", "plus-jakarta-sans", "files", "plus-jakarta-sans-latin-700-normal.woff2"), 52)
except Exception:
    f1 = ImageFont.load_default()
d.text((1050, 95), "TinyStudio", font=f1, fill=(23, 23, 26), anchor="rm")
og.save(A("img", "og.jpg"), quality=88, optimize=True)

# ---------- السكربتات (esbuild): المشهد ثلاثي الأبعاد + سكربت الصفحة ----------
esbuild = os.path.join(DEPS, "esbuild", "bin", "esbuild")
common = ["--bundle", "--format=esm", "--minify", "--target=es2020", "--legal-comments=none"]
subprocess.run(["node", esbuild, os.path.join(HERE, "src", "hero3d.js"), *common, f"--outfile={A('js', 'hero3d.js')}"], check=True, env={**os.environ, "NODE_PATH": DEPS})
subprocess.run(["node", esbuild, os.path.join(HERE, "src", "site", "main.js"), *common, "--external:/assets/*", f"--outfile={A('js', 'site.js')}"], check=True)

# ---------- الخصوصية والشروط (من نصوص البرنامج نفسه) ----------
HEAD = open(os.path.join(PUB, "index.html"), encoding="utf8").read()
nav = HEAD[HEAD.index('  <div class="grain"'): HEAD.index("  <main>")]
foot = HEAD[HEAD.index('  <footer class="foot">'): HEAD.index("</footer>") + len("</footer>")]
nav = nav.replace('href="#', 'href="/#')
foot = foot.replace('href="#', 'href="/#')


def md_doc(src, slug, title, desc):
    lines = open(src, encoding="utf8").read().strip().splitlines()
    head, updated, body = lines[0], lines[1], lines[2:]
    out, in_list = [], False
    for ln in body:
        s = ln.strip()
        if not s:
            if in_list:
                out.append("</ul>")
                in_list = False
            continue
        if re.match(r"^\d+\.\s", s):
            if in_list:
                out.append("</ul>")
                in_list = False
            out.append(f"<h2>{html.escape(s)}</h2>")
        elif s.startswith("•"):
            if not in_list:
                out.append("<ul>")
                in_list = True
            out.append(f"<li>{html.escape(s.lstrip('• ').strip())}</li>")
        else:
            if in_list:
                out.append("</ul>")
                in_list = False
            out.append(f"<p>{html.escape(s)}</p>")
    if in_list:
        out.append("</ul>")
    page = f"""<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>{html.escape(title)} · TinyStudio | واضح برو</title>
  <meta name="description" content="{html.escape(desc)}" />
  <meta name="theme-color" content="#F6F4EF" />
  <link rel="icon" href="/assets/img/icon-64.png" />
  <link rel="stylesheet" href="/assets/css/site.css" />
</head>
<body>
{nav}  <main class="doc">
    <span class="eyebrow reveal in"><i class="dot"></i>TinyStudio</span>
    <h1>{html.escape(head)}</h1>
    <p class="updated">{html.escape(updated)}</p>
    {chr(10).join("    " + x for x in out).strip()}
  </main>
{foot}
  <script type="module">
    const b = document.querySelector('.burger');
    b && b.addEventListener('click', () => document.body.classList.toggle('menu-open'));
    document.querySelectorAll('.menu a').forEach((a) => a.addEventListener('click', () => document.body.classList.remove('menu-open')));
  </script>
</body>
</html>
"""
    os.makedirs(os.path.join(PUB, slug), exist_ok=True)
    open(os.path.join(PUB, slug, "index.html"), "w", encoding="utf8").write(page)


md_doc(os.path.join(APP, "src", "legal", "privacy.md"), "privacy", "سياسة الخصوصية", "كيف يتعامل TinyStudio مع بياناتك: ما الذي يبقى على جهازك، وما الذي يصل إلى خادم الاشتراكات.")
md_doc(os.path.join(APP, "src", "legal", "terms.md"), "terms", "شروط الاستخدام", "شروط استخدام برنامج TinyStudio من واضح برو.")


# ---------- أرقام نسخ للملفات حتى يوصل كل تحديث للزوار فوراً ----------
def ver(path):
    import hashlib

    return hashlib.md5(open(path, "rb").read()).hexdigest()[:10]


def stamp(path, ref, v):
    s = open(path, encoding="utf8").read()
    s2 = re.sub(re.escape(ref) + r"(\?v=\w+)?", f"{ref}?v={v}", s)
    if s2 != s:
        open(path, "w", encoding="utf8").write(s2)


stamp(A("js", "site.js"), "/assets/js/hero3d.js", ver(A("js", "hero3d.js")))
pages = [os.path.join(PUB, "index.html"), os.path.join(PUB, "privacy", "index.html"), os.path.join(PUB, "terms", "index.html")]
for pg in pages:
    stamp(pg, "/assets/css/site.css", ver(A("css", "site.css")))
    stamp(pg, "/assets/js/site.js", ver(A("js", "site.js")))
print("build ok")
