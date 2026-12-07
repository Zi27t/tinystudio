# TinyStudio 1.2: ملاحظة بالصوت. عامل يبقى شغال، يحمّل faster-whisper مرة وحدة، ويكتب كل تسجيل يوصله
# المدخل: سطر JSON لكل طلب {"id", "src"} — المخرج: سطر JSON {"id", "msg"} للتقدم و{"id", "done", "text"} بالأخير
import json
import os
import subprocess
import sys
import tempfile
import wave

MODEL = os.environ.get("TS_DICTATE_MODEL", "large-v3-turbo")
# كلمات المونتاج تساعد الموديل يفهم اللهجة والمصطلحات
PROMPT = "ملاحظة عن مونتاج حلقة فيديو: اللقطة، العنوان، الخريطة، الشخصية، كبّر، صغّر، سرّع، بطّئ، كمّل، احذف، بدّل، الترجمة، الموسيقى."

model = None
device = None


def say(**k):
    print(json.dumps(k, ensure_ascii=False), flush=True)


def load(dev):
    global model, device
    from faster_whisper import WhisperModel

    model = WhisperModel(MODEL, device=dev, compute_type="int8_float32" if dev == "cuda" else "int8")
    device = dev


def read_audio(src):
    import numpy as np

    tmp = os.path.join(tempfile.gettempdir(), "ts_dictate_%d.wav" % os.getpid())
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-ac", "1", "-ar", "16000", tmp], check=True)
    with wave.open(tmp, "rb") as wf:
        pcm = wf.readframes(wf.getnframes())
    try:
        os.remove(tmp)
    except OSError:
        pass
    return np.frombuffer(pcm, dtype=np.int16).astype(np.float32) / 32768.0


def transcribe(audio):
    segs, _ = model.transcribe(audio, language="ar", vad_filter=True, beam_size=5, initial_prompt=PROMPT)
    return " ".join(s.text.strip() for s in segs).strip()


def handle(req):
    rid = req.get("id")
    # تسخين: نحمّل الموديل وأنت بعدك تحچي، حتى الكتابة تكون فورية
    if req.get("warm"):
        if model is None:
            try:
                load("cuda")
            except Exception:
                load("cpu")
        say(id=rid, done=True, text="", device=device)
        return
    audio = read_audio(req["src"])
    if model is None:
        say(id=rid, msg="تحميل موديل الكتابة (أول مرة بس)…")
        try:
            load("cuda")
        except Exception:
            load("cpu")
    say(id=rid, msg="يكتب كلامك…")
    try:
        text = transcribe(audio)
    except Exception:
        # كرت الشاشة حمّل بس ما اشتغل: نرجع للمعالج
        if device != "cuda":
            raise
        load("cpu")
        text = transcribe(audio)
    say(id=rid, done=True, text=text, device=device)


def main():
    say(ready=True)
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except Exception:
            continue
        try:
            handle(req)
        except Exception as e:
            say(id=req.get("id"), error=str(e)[:300])


if __name__ == "__main__":
    main()
