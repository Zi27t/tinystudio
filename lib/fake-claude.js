// للتجربة بس (نسخة التطوير ويه TS_FAKE_CLAUDE): جلسة Claude وهمية تبني لقطة بكل دور، بدون توكنز
// TS_FAKE_CLAUDE=1 عادي، =limit أول رد «خلص الحد»، =stall ما تتقدم
const fs = require('fs');
const path = require('path');

class FakeSession {
  constructor(opts) {
    Object.assign(this, opts);
    this.state = 'idle';
    this.closed = false;
    this.n = 0;
    this.meta = { usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, costUsd: 0, turns: 0 } };
  }
  setState(s) {
    this.state = s;
    this.onState(s);
  }
  async send() {
    this.closed = false;
    this.setState('running');
    clearTimeout(this.t);
    this.t = setTimeout(() => this.turn(), +(process.env.TS_FAKE_DELAY || 400));
  }
  turn() {
    if (this.closed || this.state === 'paused') return;
    this.n++;
    const mode = process.env.TS_FAKE_CLAUDE;
    if (mode === 'limit' && this.n === 1) {
      this.onEvent({ type: 'result', isError: true, text: "Claude AI usage limit reached. You've hit your limit", usage: this.meta.usage, turnUsage: { tin: 0, tout: 0, cr: 0, cw: 0, cost: 0 } });
      return this.setState('waiting');
    }
    const f = path.join(this.projectDir, 'tinystudio.json');
    const m = JSON.parse(fs.readFileSync(f, 'utf8'));
    m.shots = Array.isArray(m.shots) ? m.shots : [];
    if (mode !== 'stall') {
      if (!m.shots.length) m.shots = [1, 2, 3].map((i) => ({ id: String(i).padStart(2, '0'), status: 'planned', durationSec: 3 }));
      else {
        const s = m.shots.find((x) => x.status !== 'done');
        if (s) s.status = 'done';
      }
      fs.writeFileSync(f, JSON.stringify(m, null, 2));
    }
    this.onEvent({ type: 'text', text: `دور وهمي ${this.n}` });
    this.onEvent({ type: 'result', isError: false, usage: this.meta.usage, turnUsage: { tin: 1, tout: 1, cr: 0, cw: 0, cost: 0 } });
    this.setState('waiting');
  }
  async interrupt() {
    clearTimeout(this.t);
    this.setState('paused');
  }
  close() {
    this.closed = true;
    clearTimeout(this.t);
  }
  usage() {
    return this.meta.usage;
  }
  moveMeta() {}
}
module.exports = { FakeSession };
