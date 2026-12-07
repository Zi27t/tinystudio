# موقع wadih.pro

موقع TinyStudio من واضح برو. صفحات ثابتة على Cloudflare Pages (المشروع `wadih-pro`)، ووظيفتين صغيرة:

- `/download`: ينزّل ملف التثبيت لآخر نسخة من صفحة الإصدارات على GitHub ويمرّره من wadih.pro نفسه.
- `/download/info`: رقم آخر نسخة وحجمها (الموقع يعرضها على الأزرار).

التحديثات داخل البرنامج تبقى من GitHub كالعادة. كل إصدار جديد ينشر على `Zi27t/tinystudio-releases` يظهر بالموقع تلقائياً خلال 5 دقايق، بدون إعادة نشر.

## البناء

```
python build.py <node_modules فيه three و esbuild و @fontsource> <مجلد لقطات البرنامج PNG>
```

يجهّز الخطوط والصور وصورة المشاركة، ويبني المشهد ثلاثي الأبعاد (`src/hero3d.js`)، ويولّد صفحتي الخصوصية والشروط من `src/legal` بالبرنامج، ويضيف أرقام نسخ للملفات.

## النشر

```
wrangler pages deploy public --project-name wadih-pro --branch main
```

من داخل هذا المجلد (حتى تنرفع `functions` ويا الصفحات).
