# بناء موقع واضح برو: الصور، والخطوط، والأعلام، والسكربتات، وكل الصفحات من src/pages بقالب مشترك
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
for w in (600, 700):
    shutil.copy(os.path.join(fs, "alexandria", "files", f"alexandria-arabic-{w}-normal.woff2"), A("fonts", f"alexandria-ar-{w}.woff2"))
    shutil.copy(os.path.join(fs, "alexandria", "files", f"alexandria-latin-{w}-normal.woff2"), A("fonts", f"alexandria-la-{w}.woff2"))

# أعلام العملات (flag-icons، رخصة MIT)
os.makedirs(A("img", "flags"), exist_ok=True)
for c in ("iq", "us", "sa"):
    shutil.copy(os.path.join(DEPS, "flag-icons", "flags", "4x3", f"{c}.svg"), A("img", "flags", f"{c}.svg"))
shutil.copy(os.path.join(DEPS, "flag-icons", "LICENSE"), A("img", "flags", "LICENSE.txt"))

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

# ---------- الصفحات: كل صفحة = قالب مشترك (الرأس والشريط والتذييل) + محتواها من src/pages ----------
SRC = os.path.join(HERE, "src")
NAV = open(os.path.join(SRC, "partials", "nav.html"), encoding="utf8").read()
FOOTER = open(os.path.join(SRC, "partials", "footer.html"), encoding="utf8").read()
SITE = "https://wadih.pro"
JSONLD = '{"@context":"https://schema.org","@type":"SoftwareApplication","name":"TinyStudio","operatingSystem":"Windows 10, Windows 11","applicationCategory":"MultimediaApplication","inLanguage":"ar","publisher":{"@type":"Organization","name":"واضح برو","alternateName":"Wadih Pro","url":"https://wadih.pro","email":"support@wadih.pro","founder":{"@type":"Person","name":"الحمزة"}},"downloadUrl":"https://wadih.pro/download"}'


def shell(page, title, desc, slug, body, nav="", noindex=False, head_extra=""):
    canonical = f"{SITE}/{slug + '/' if slug else ''}"
    robots = '\n  <meta name="robots" content="noindex" />' if noindex else ""
    return f"""<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>{html.escape(title)}</title>
  <meta name="description" content="{html.escape(desc)}" />
  <meta name="theme-color" content="#F6F4EF" />{robots}
  <link rel="canonical" href="{canonical}" />
  <link rel="icon" href="/assets/img/icon-64.png" />
  <link rel="apple-touch-icon" href="/assets/img/icon-256.png" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="واضح برو" />
  <meta property="og:locale" content="ar_IQ" />
  <meta property="og:title" content="{html.escape(title)}" />
  <meta property="og:description" content="{html.escape(desc)}" />
  <meta property="og:image" content="{SITE}/assets/img/og.jpg" />
  <meta property="og:url" content="{canonical}" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="preload" href="/assets/fonts/plex-arabic-400.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="preload" href="/assets/fonts/alexandria-ar-600.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="stylesheet" href="/assets/css/site.css" />{head_extra}
</head>
<body data-page="{page}" data-nav="{nav}">
{NAV}
  <main id="main">
{body.rstrip()}
  </main>

{FOOTER}
  <script type="module" src="/assets/js/site.js"></script>
</body>
</html>
"""


def write(rel, text):
    path = os.path.join(PUB, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "w", encoding="utf8").write(text)
    return path


def page_src(name):
    return open(os.path.join(SRC, "pages", name), encoding="utf8").read()


# مقالات مركز المساعدة: نفس مقالات البرنامج (HELP بـ src/onboarding.js)
def help_parts():
    js = os.path.join(APP, "src", "onboarding.js")
    code = (
        "const s=require('fs').readFileSync(process.argv[1],'utf8');"
        "const m=s.match(/const HELP = (\\[[\\s\\S]*?\\r?\\n\\]);/);"
        "process.stdout.write(JSON.stringify(eval(m[1])));"
    )
    out = subprocess.run(["node", "-e", code, js], capture_output=True, check=True)
    import json as _json

    arts = _json.loads(out.stdout.decode("utf8"))
    toc, body = [], []
    for a in arts:
        aid = re.sub(r"[^a-z0-9-]", "", a["id"].lower()) or "a"
        blocks, cur_list = [], None
        for block in a["body"].split("\n\n"):
            items = []
            for ln in block.split("\n"):
                t = ln.strip()
                if not t:
                    continue
                if t.startswith("•"):
                    kind, text = "ul", t.lstrip("• ").strip()
                elif re.match(r"^\d+\.\s", t):
                    kind, text = "ol", re.sub(r"^\d+\.\s*", "", t)
                else:
                    kind, text = "p", t
                items.append((kind, html.escape(text)))
            i = 0
            while i < len(items):
                kind = items[i][0]
                if kind == "p":
                    blocks.append(f"<p>{items[i][1]}</p>")
                    i += 1
                    continue
                group = []
                while i < len(items) and items[i][0] == kind:
                    group.append(f"<li>{items[i][1]}</li>")
                    i += 1
                blocks.append(f"<{kind}>{''.join(group)}</{kind}>")
        toc.append(f'<a href="#{aid}">{html.escape(a["title"])}</a>')
        body.append(f'<article class="hp-art" id="{aid}"><h2>{html.escape(a["title"])}<a href="#{aid}" aria-label="رابط هذا الموضوع">#</a></h2>{"".join(blocks)}</article>')
    return "\n        ".join(toc), "\n        ".join(body)


PAGES = [
    # (المسار، الملف، الصفحة، الشريط، العنوان، الوصف)
    ("", "home.html", "home", "", "TinyStudio · استوديو فيديو يبنيه Claude معك | واضح برو", "TinyStudio برنامج ويندوز عربي لصناعة حلقات الفيديو: Claude يخطط اللقطات ويبنيها، وأنت تعدّل بمونتاج احترافي وتصدّر ليوتيوب والشورتس. من واضح برو."),
    ("pricing", "pricing.html", "pricing", "pricing", "الأسعار والباقات · TinyStudio | واضح برو", "أسعار TinyStudio: الباقة العادية والاحترافية، شهريًا أو لثلاثة أشهر أو سنويًا، بالدينار العراقي أو الدولار أو الريال."),
    ("install", "install.html", "install", "", "دليل التثبيت والتفعيل · TinyStudio | واضح برو", "خطوات تثبيت TinyStudio على ويندوز وتفعيله، وكيف تتخطى رسالة «حماية Windows»."),
    ("changelog", "changelog.html", "changelog", "changelog", "سجل التحديثات · TinyStudio | واضح برو", "كل إصدارات TinyStudio وما الجديد في كل إصدار."),
    ("help", "help.html", "help", "help", "مركز المساعدة · TinyStudio | واضح برو", "شرح كل جزء من TinyStudio: البداية، Claude والملاحظات، المونتاج، التصدير، الشورتس، حزمة النشر، والمزيد."),
    ("about", "about.html", "about", "about", "عن واضح برو · الشركة المطوّرة لـ TinyStudio", "واضح برو شركة تصنع أدوات عربية لصنّاع المحتوى، أسّسها الحمزة، ومنتجها الأول TinyStudio."),
    ("showcase", "showcase.html", "showcase", "", "الأعمال · مصنوعة بـ TinyStudio | واضح برو", "حلقات وشورتس حقيقية مصنوعة ببرنامج TinyStudio."),
]
help_toc, help_arts = help_parts()
written = []
for slug, src_name, page, nav_key, title, desc in PAGES:
    body = page_src(src_name).replace("{{help_toc}}", help_toc).replace("{{help_articles}}", help_arts)
    extra = f'\n  <script type="application/ld+json">{JSONLD}</script>' if page == "home" else ""
    written.append(write(os.path.join(slug, "index.html") if slug else "index.html", shell(page, title, desc, slug, body, nav_key, head_extra=extra)))
written.append(write("404.html", shell("404", "الصفحة غير موجودة · TinyStudio | واضح برو", "هذه الصفحة غير موجودة.", "", page_src("404.html"), noindex=True)))


# الخصوصية والشروط (من نصوص البرنامج نفسه)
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
    body_html = f"""    <article class="doc">
      <span class="label"><b>✦</b>TinyStudio</span>
      <h1>{html.escape(head)}</h1>
      <p class="updated">{html.escape(updated)}</p>
      {chr(10).join("      " + x for x in out).strip()}
    </article>"""
    written.append(write(os.path.join(slug, "index.html"), shell("doc", f"{title} · TinyStudio | واضح برو", desc, slug, body_html)))


md_doc(os.path.join(APP, "src", "legal", "privacy.md"), "privacy", "سياسة الخصوصية", "كيف يتعامل TinyStudio مع بياناتك: ما الذي يبقى على جهازك، وما الذي يصل إلى خادم الاشتراكات.")
md_doc(os.path.join(APP, "src", "legal", "terms.md"), "terms", "شروط الاستخدام", "شروط استخدام برنامج TinyStudio من واضح برو.")

# خريطة الموقع وملف الروبوتات
slugs = ["", "pricing", "install", "help", "changelog", "about", "showcase", "privacy", "terms"]
today = __import__("datetime").date.today().isoformat()
write("sitemap.xml", '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "".join(f"  <url><loc>{SITE}/{s + '/' if s else ''}</loc><lastmod>{today}</lastmod></url>\n" for s in slugs) + "</urlset>\n")
write("robots.txt", f"User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: {SITE}/sitemap.xml\n")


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
for pg in written:
    stamp(pg, "/assets/css/site.css", ver(A("css", "site.css")))
    stamp(pg, "/assets/js/site.js", ver(A("js", "site.js")))
print("build ok:", len(written), "pages")
