import json, os, sys, time
from pathlib import Path
import numpy as np, soundfile as sf
root = Path(sys.argv[1]); root.mkdir(parents=True, exist_ok=True)
os.environ["LOCALAPPDATA"] = str(root / "appdata")
from karaoke_easy import library, server
from karaoke_easy.pipeline import run_ffmpeg
from karaoke_easy.subtitles import Word
sr = 22050
def hz(m): return 440 * 2 ** ((m - 69) / 12)
SONGS = [
 ("Luces de Neón", "Aurora Vega", 57, ["Brillan las luces de neón sobre mi piel", "canto fuerte hasta que salga el sol",
   "la ciudad entera baila junto a mí", "y esta noche nadie va a parar"]),
 ("Corazón Digital", "Los Satélites", 60, ["Tengo un corazón digital", "que late al ritmo del bajo"]),
 ("Mar de Fondo", "Clara Ríos", 55, ["Voy navegando en un mar de fondo"]),
 ("Fuego Lento", "Banda Polar", 62, ["Fuego lento en la canción"]),
 ("Verano Eterno", "Nico Sol", 59, ["Verano eterno"]),
 ("Medianoche", "Dúo Eclipse", 64, ["Medianoche"]),
]
CH = [(0, 4, 7), (-3, 0, 4), (5, 9, 12), (7, 11, 14)]
first_id = None
for i, (title, artist, root_m, lyr) in enumerate(SONGS):
    base = root / f"{artist} - {title}_karaoke"; folder = base / library.PKG
    folder.mkdir(parents=True, exist_ok=True); (base / "_trabajo").mkdir(exist_ok=True)
    D = 48 if i == 0 else 20
    t = np.arange(sr * D) / sr
    inst = np.zeros_like(t); voz = np.zeros_like(t)
    beat = 0.5
    for b in range(int(D / beat)):
        s = b * beat; m = (t >= s) & (t < s + beat); tt = t[m] - s
        ch = CH[(b // 8) % 4]
        for n in ch: inst[m] += 0.05 * np.sin(2 * np.pi * hz(root_m - 12 + n) * t[m])
        inst[m] += 0.25 * np.sin(2 * np.pi * 50 * tt) * np.exp(-14 * tt) * (b % 2 == 0)
        inst[m] += 0.05 * np.random.randn(m.sum()) * np.exp(-40 * tt) * (b % 2 == 1)
        inst[m] += 0.07 * np.sin(2 * np.pi * hz(root_m - 24 + ch[0]) * t[m])
    words = []; pos = 2.0
    scale = [0, 2, 4, 5, 7, 9, 7, 4, 2, 4, 5, 4]
    for li, line in enumerate(lyr):
        ws = line.split(); start = 2.0 + li * 8 if i == 0 else 2.0
        for j, w in enumerate(ws):
            dur = 0.55 if j < len(ws) - 1 else 1.2
            s = start + j * 0.62; e = s + dur
            note = root_m + scale[(j + li * 3) % len(scale)]
            m = (t >= s) & (t < e); tt = t[m] - s
            f = hz(note) * (1 + 0.006 * np.sin(2 * np.pi * 5.5 * tt))
            ph = 2 * np.pi * np.cumsum(f) / sr
            env = np.minimum(1, tt / 0.03) * np.minimum(1, (e - t[m]) / 0.05)
            voz[m] = 0.3 * env * (np.sin(ph) + 0.4 * np.sin(2 * ph) + 0.2 * np.sin(3 * ph))
            words.append(Word(("\n" if j == 0 and li else "") + w, s, e))
    for n, y in (("voz", voz), ("inst", inst)):
        w = root / f"{n}{i}.wav"; sf.write(w, np.stack([y, y], 1).astype(np.float32), sr)
        run_ffmpeg(["-y", "-i", str(w), "-c:a", "aac", str(folder / f"{n}.m4a")])
    meta = {"title": title, "artist": artist, "key": [root_m % 12, True], "key_name": ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"][root_m % 12],
            "duration": D, "beats": [round(beat * k, 3) for k in range(int(D / beat))], "lines": library.words_to_lines(words), "video": None}
    (folder / library.SONG).write_text(json.dumps(meta), encoding="utf-8"); library.register(folder)
    time.sleep(0.05)
httpd, url = server.start()
print(url, flush=True)
while True: time.sleep(1)
