// مهام Claude السريعة (حزمة النشر، اختيار مقاطع الشورتس): سؤال واحد وجواب JSON
// بأقل توكنز ممكنة: موديل أخف، بدون أدوات، بدون تعليمات Claude Code ولا ملفات المشروع، وبدون جلسة محفوظة
const os = require('os');
const { loadSdk, authEnv } = require('./claude');
const { resolveClaudeExecutable } = require('./env');

const QUICK_MODEL = 'claude-sonnet-5-6';

function parseJson(text) {
  const t = String(text || '');
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('Claude ما رجّع JSON');
  return JSON.parse(t.slice(a, b + 1));
}

async function askJson({ system, prompt, settings, model, effort = 'medium' }) {
  const { query } = await loadSdk();
  const options = {
    cwd: os.tmpdir(),
    tools: [],
    allowedTools: [],
    settingSources: [],
    systemPrompt: system,
    model: model || QUICK_MODEL,
    effort,
    maxTurns: 1,
    persistSession: false,
    env: authEnv(settings),
    pathToClaudeCodeExecutable: resolveClaudeExecutable(),
    stderr: () => {},
  };
  let text = '';
  let usage = null;
  for await (const m of query({ prompt, options })) {
    if (m.type === 'assistant' && m.message && Array.isArray(m.message.content)) for (const b of m.message.content) if (b.type === 'text') text += b.text;
    if (m.type === 'result') {
      usage = { input: (m.usage && (m.usage.input_tokens || 0) + (m.usage.cache_read_input_tokens || 0) + (m.usage.cache_creation_input_tokens || 0)) || 0, output: (m.usage && m.usage.output_tokens) || 0 };
      if (m.is_error) throw new Error(String(m.result || 'خطأ من Claude').slice(0, 300));
      if (!text && typeof m.result === 'string') text = m.result;
    }
  }
  return { data: parseJson(text), usage };
}

module.exports = { askJson, QUICK_MODEL };
