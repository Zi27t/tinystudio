@echo off
chcp 65001 >nul
rem نشر نسخة جديدة من TinyStudio: يبني ملف التثبيت ويرفعه لـ GitHub، والأصدقاء يتحدثون تلقائياً
cd /d "%~dp0"
if not exist node_modules call npm install
node scripts\release.js
pause
