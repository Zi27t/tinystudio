// تعليم عناصر القناة: كل مكوّن React مُصدَّر من engine/src (kit و films) ينعلّم باسمه وقت البناء،
// وبديل jsx-runtime يلف المكوّنات المعلّمة بـ El حتى نگدر نختارها ونغيّر خصائصها أو نخفيها أو نكررها
// بدون أي تعديل على كود القناة
const fs = require('fs');
const path = require('path');

const TARGET = /[\\/]src[\\/](kit|films)[\\/].*\.tsx?$/;

// القيم المحددة للخصائص من أنواع TypeScript: mood?: 'closed' | 'serious' | 'smile' (أو type Mood = ...)
function enumsOf(src) {
  const lits = (s) => [...s.matchAll(/'([^'\n]{0,40})'/g)].map((x) => x[1]);
  const aliases = {};
  for (const m of src.matchAll(/type\s+([A-Z]\w*)\s*=\s*((?:\s*\|?\s*'[^'\n]*')+)\s*;/g)) aliases[m[1]] = lits(m[2]);
  const out = {};
  for (const m of src.matchAll(/(\w+)\??\s*:\s*((?:'[^'\n]*'\s*\|\s*)+'[^'\n]*')/g)) out[m[1]] = lits(m[2]);
  for (const m of src.matchAll(/(\w+)\??\s*:\s*([A-Z]\w*)\s*[;,}\n]/g)) if (aliases[m[2]] && !out[m[1]]) out[m[1]] = aliases[m[2]];
  for (const k of Object.keys(out)) if (out[k].length < 2 || out[k].length > 30) delete out[k];
  return out;
}
function tagCode(src) {
  const names = new Set();
  for (const m of src.matchAll(/export\s+(?:const|function|class)\s+([A-Z][a-z][A-Za-z0-9_]*)/g)) names.add(m[1]);
  if (!names.size) return '';
  const en = JSON.stringify(enumsOf(src));
  const calls = [...names].map((n) => `__t(typeof ${n}!=='undefined'?${n}:null,${JSON.stringify(n)});`).join('');
  return `\n;(function(){var __e=${en};var __t=function(f,n){try{if(f&&(typeof f==='function'||typeof f==='object')&&!f.__tsEl){Object.defineProperty(f,'__tsEl',{value:n});Object.defineProperty(f,'__tsEnums',{value:__e});}}catch(e){}};${calls}})();\n`;
}

// كود البديل نفسه بملف منفصل (tsjsx-body.js)، وهنا بس نضيف مسارات React الحقيقية
const RUNTIME = (realRuntime, realReact) =>
  `import * as R from ${JSON.stringify(realRuntime.replace(/\\/g, '/'))};\nimport * as React from ${JSON.stringify(realReact.replace(/\\/g, '/'))};\n` +
  fs.readFileSync(path.join(__dirname, 'tsjsx-body.js'), 'utf8');

function writeRuntime(work, engineDir) {
  const file = path.join(work, 'tsjsx.js');
  const nm = path.join(engineDir, 'node_modules', 'react');
  fs.writeFileSync(file, RUNTIME(path.join(nm, 'jsx-runtime.js'), path.join(nm, 'index.js')));
  return file;
}

// بناء المعاينة (esbuild)
function esbuildPlugin(runtimeFile) {
  return {
    name: 'tinystudio-elements',
    setup(b) {
      b.onResolve({ filter: /^react\/jsx-(dev-)?runtime$/ }, (args) => (path.resolve(args.importer || '') === path.resolve(runtimeFile) ? undefined : { path: runtimeFile }));
      b.onLoad({ filter: TARGET }, async (args) => {
        const src = await fs.promises.readFile(args.path, 'utf8');
        return { contents: src + tagCode(src), loader: args.path.endsWith('.ts') ? 'ts' : 'tsx' };
      });
    },
  };
}

// بناء التصدير (webpack عن طريق @remotion/bundler)
function webpackPatch(config, { runtimeFile, engineDir, loaderFile }) {
  const modules = path.join(engineDir, 'node_modules');
  return {
    ...config,
    resolve: {
      ...config.resolve,
      modules: [modules, 'node_modules'],
      alias: { ...(config.resolve && config.resolve.alias), 'react/jsx-runtime': runtimeFile, 'react/jsx-dev-runtime': runtimeFile },
    },
    resolveLoader: { ...(config.resolveLoader || {}), modules: [modules, 'node_modules'] },
    module: {
      ...config.module,
      rules: [{ test: TARGET, enforce: 'pre', use: [{ loader: loaderFile }] }, ...((config.module && config.module.rules) || [])],
    },
  };
}

module.exports = { tagCode, writeRuntime, esbuildPlugin, webpackPatch, TARGET };
