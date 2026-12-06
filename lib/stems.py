"""A film's or a track's sound split into its four Demucs stems (htdemucs: drums, bass, other, vocals), each written as a
stereo 16-bit WAV at 44.1 kHz into the output folder: python stems.py <file> <out dir>. lib/hearing.js runs it (the
hearing reads them mono; the mix plays a music track's in its stem strips, lib/mix.js, so they keep the track's image); it prints
"missing: <what>" and exits 3 when Demucs or torch is not installed. python stems.py --check loads the model only
(fetching its weights the first time): the make's preflight, so no make downloads them mid-run."""
import subprocess, sys, wave

try:
    import numpy as np
    import torch
    from demucs.apply import apply_model
    from demucs.pretrained import get_model
except ImportError as e:
    print(f"missing: {e.name}")
    sys.exit(3)

if sys.argv[1:] == ["--check"]:
    get_model("htdemucs")
    print("ok")
    sys.exit(0)

SR = 44100
film, out = sys.argv[1], sys.argv[2]
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", film, "-vn", "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
x = torch.tensor(np.frombuffer(raw, np.float32).reshape(-1, 2).T.copy())[None]
model = get_model("htdemucs")
device = "cuda" if torch.cuda.is_available() else "cpu"
model.to(device).eval()
ref, sd = x.mean(), x.std() + 1e-8
with torch.no_grad():
    s = apply_model(model, ((x - ref) / sd).to(device), split=True, overlap=0.25)[0].cpu() * sd + ref
for i, name in enumerate(model.sources):
    y = np.clip(s[i].numpy().T, -1, 1)
    with wave.open(f"{out}/{name}.wav", "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((y * 32767).astype("<i2").tobytes())
print("ok")
