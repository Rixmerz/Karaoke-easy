import json
import time

from karaoke_easy import jobs as jobs_mod, library


def test_cola_se_guarda_y_retoma(tmp_path, monkeypatch):
    monkeypatch.setattr(jobs_mod.JobManager, "_loop", lambda self: None)  # sin procesar de verdad
    f = tmp_path / "cola.json"
    m = jobs_mod.JobManager(f)
    a = m.add({"input": str(tmp_path / "Artista - Uno.mp3")})
    b = m.add({"input": str(tmp_path / "Artista - Dos.mp3")})
    a.state, a.step = "running", "lyrics"
    m.save()
    m2 = jobs_mod.JobManager(f)
    assert [j.id for j in m2.jobs] == [a.id, b.id]
    assert all(j.state == "queued" for j in m2.jobs)
    assert "Retomando" in m2.jobs[0].log[0]


def test_reprocesar_borra_cache_de_letra(tmp_path):
    src = tmp_path / "x.mp3"
    src.write_bytes(b"0")
    out = tmp_path / "salida" / "x_karaoke"
    pkg, work = out / library.PKG, out / "_trabajo"
    pkg.mkdir(parents=True)
    work.mkdir()
    for n in ("whisper.json", "letra_manual.json", "voz.wav", "instrumental.wav"):
        (work / n).write_text("x")
    (pkg / "inst_+1.m4a").write_text("x")
    (pkg / library.SONG).write_text(json.dumps({"source": str(src), "title": "T", "artist": "A"}))
    spec = library.prepare_reprocess(pkg)
    assert spec["output_dir"] == str(tmp_path / "salida") and spec["title"] == "T"
    assert not (work / "whisper.json").exists() and (work / "voz.wav").exists()
    library.prepare_reprocess(pkg, full=True)
    assert not (work / "voz.wav").exists() and not (pkg / "inst_+1.m4a").exists()


def test_transposicion_no_bloquea(tmp_path):
    from karaoke_easy import server
    calls = []

    def fake_ffmpeg(args):
        time.sleep(0.3)
        calls.append(args)
        open(args[-1], "wb").write(b"x" * 2048)

    (tmp_path / "inst.m4a").write_bytes(b"x")
    (tmp_path / "voz.m4a").write_bytes(b"x")

    class S:
        def all(self):
            return []
    svc = server.PitchService(S(), fake_ffmpeg)
    t = time.time()
    assert svc.request(tmp_path, 2) is None  # encolado, responde al instante
    assert time.time() - t < 0.1
    for _ in range(50):
        r = svc.request(tmp_path, 2)
        if r:
            break
        time.sleep(0.1)
    assert r == {"inst": "inst_+2.m4a", "voz": "voz_+2.m4a"}
