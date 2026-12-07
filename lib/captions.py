# TinyStudio: ترجمة تلقائية بـ faster-whisper
# المدخل: JSON (src, from, to, lang, model, words) — المخرج: سطور JSON للتقدم، وبالأخير {"done": true, "segments": [...]}
import json
import os
import subprocess
import sys
import tempfile


def say(**k):
    print(json.dumps(k, ensure_ascii=False), flush=True)


def main():
    args = json.loads(sys.argv[1])
    src = args["src"]
    a = float(args.get("from") or 0)
    b = float(args.get("to") or 0)
    tmp = os.path.join(tempfile.gettempdir(), "ts_cap_%d.wav" % os.getpid())
    say(msg="قص الصوت…")
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-ss", "%.3f" % a]
    if b > a:
        cmd += ["-t", "%.3f" % (b - a)]
    cmd += ["-i", src, "-ac", "1", "-ar", "16000", tmp]
    subprocess.run(cmd, check=True)

    import wave

    import numpy as np
    from faster_whisper import WhisperModel

    # نقرا الصوت بأنفسنا (16kHz أحادي): بعض نسخ PyAV ما تتوافق ويا قارئ faster-whisper
    with wave.open(tmp, "rb") as wf:
        pcm = wf.readframes(wf.getnframes())
    audio = np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0

    def run(device, ctype):
        say(msg="تحميل الموديل %s (%s)…" % (args.get("model", "large-v3-turbo"), "كرت الشاشة" if device == "cuda" else "المعالج"))
        m = WhisperModel(args.get("model", "large-v3-turbo"), device=device, compute_type=ctype)
        segs, info = m.transcribe(audio, language=args.get("lang") or None, word_timestamps=True, vad_filter=True, beam_size=5)
        total = info.duration or 1
        words = []
        for s in segs:
            for w in s.words or []:
                words.append((w.start, w.end, w.word.strip()))
            pct = min(99, s.end / total * 100)
            say(p=pct, msg="يكتب الكلام… %d%%" % int(pct))
        return words

    try:
        words = run("cuda", "int8_float32")
    except Exception:
        say(msg="كرت الشاشة ما اشتغل ويا whisper، أكمّل بالمعالج (أبطأ)…")
        words = run("cpu", "int8")

    maxw = max(2, int(args.get("words") or 7))
    lines, cur = [], []
    for st, en, w in words:
        if not w:
            continue
        if cur and (len(cur) >= maxw or st - cur[-1][1] > 0.7):
            lines.append(cur)
            cur = []
        cur.append((st, en, w))
        if w[-1:] in ".!?؟،,:؛" and len(cur) >= max(2, maxw // 2):
            lines.append(cur)
            cur = []
    if cur:
        lines.append(cur)
    out = [{"start": l[0][0] + a, "end": l[-1][1] + a, "text": " ".join(x[2] for x in l)} for l in lines]
    try:
        os.remove(tmp)
    except OSError:
        pass
    res = {"done": True, "segments": out}
    # كلمة كلمة بأوقاتها (لترجمة الشورتس المتزامنة)
    if args.get("wordlist"):
        res["words"] = [{"start": round(st + a, 3), "end": round(en + a, 3), "text": w} for st, en, w in words if w]
    say(**res)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:  # noqa: BLE001
        say(error=str(e))
        sys.exit(1)
