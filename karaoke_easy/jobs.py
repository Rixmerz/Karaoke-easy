"""Cola de trabajos del motor: cada canción se procesa en un proceso aparte
(cancelar = terminarlo al instante; un fallo no tumba la aplicación)."""
from __future__ import annotations
import threading
import time
import traceback
import uuid
from pathlib import Path

STEPS = [  # clave, nombre visible, peso aproximado en el tiempo total
    ("prepare", "Preparando", 0.06),
    ("separate", "Separando pistas", 0.40),
    ("lyrics", "Letra", 0.18),
    ("sync", "Sincronizando", 0.10),
    ("video", "Video", 0.22),
    ("finish", "Listo", 0.04),
]
KEYS = [k for k, _, _ in STEPS]


def _worker(spec, q):
    """Se ejecuta en un proceso hijo."""
    try:
        q.put(("log", "Proceso de trabajo iniciado."))
        import sys
        from . import paths
        paths.setup_offline()
        if getattr(sys, "frozen", False) and not paths.models_ready():
            raise RuntimeError("Faltan los componentes de procesamiento. Descárgalos desde Ajustes › Componentes.")
        from .downloader import download, is_url
        from .pipeline import KaraokeBuilder, Options

        def log(m):
            q.put(("log", str(m)))

        q.put(("step", "prepare"))
        src, artist, title = spec["input"], spec.get("artist", ""), spec.get("title", "")
        out_dir = spec["output_dir"]
        if is_url(src):
            from . import edition
            if edition.is_steam():
                raise RuntimeError("La versión de Steam no descarga canciones desde enlaces.")
            q.put(("dl", {"phase": "start"}))
            from .downloader import deno_path
            log(f"Descargando enlace (motor JavaScript: {'listo' if deno_path() else 'no encontrado'})…")
            from .downloader import friendly_error
            try:
                src, a, t = download(src, Path(out_dir) / "descargas", want_video=spec.get("use_source_video", True),
                                     log=log, progress=lambda p: q.put(("sub", p)), status=lambda d: q.put(("dl", d)),
                                     cookies_browser=spec.get("cookies_browser") or "")
            except Exception as e:
                log(traceback.format_exc())
                raise RuntimeError(friendly_error(str(e))) from None
            src = str(src)  # la descarga devuelve una ruta (Path); el resto del proceso usa texto
            q.put(("dl", None))
            artist, title = artist or a, title or t
            q.put(("meta", {"title": title, "artist": artist}))
        opts = Options(input_path=src, output_dir=out_dir, semitones=spec.get("semitones", 0),
                       whisper_model=spec.get("whisper_model", "small"), language=spec.get("language"),
                       use_source_video=spec.get("use_source_video", True), guide_track=spec.get("guide_track", True),
                       make_video=spec.get("export_mp4", True), device=spec.get("device", "auto"),
                       lyrics_text=spec.get("lyrics") or None, artist_hint=artist, title_hint=title)
        if spec.get("quality") == "720":
            opts.width, opts.height = 1280, 720
        b = KaraokeBuilder(opts, log=log, progress=lambda p: None, step=lambda k: q.put(("step", k)))
        video, mp3 = b.run()
        from .library import song_id
        if b.package:
            import json as _j
            m = _j.loads((b.package / "cancion.json").read_text(encoding="utf-8"))
            q.put(("meta", {"title": m.get("title"), "artist": m.get("artist")}))
        q.put(("done", {"video": str(video) if video else None, "mp3": str(mp3) if mp3 else None, "folder": str(b.out),
                        "song_id": song_id(b.package) if b.package else None}))
    except Exception as e:
        q.put(("log", traceback.format_exc()))
        q.put(("error", str(e) or e.__class__.__name__))


class Job:
    def __init__(self, spec):
        self.id = uuid.uuid4().hex[:10]
        self.spec = spec
        src = spec["input"]
        self.title, self.artist = spec.get("title") or "", spec.get("artist") or ""
        if not self.title:
            if "://" in src or src.lower().startswith("www."):
                self.title = "Descargando…"
            else:
                from .lyrics import guess_artist_title
                a, t = guess_artist_title(Path(src).stem)
                self.title, self.artist = t or Path(src).stem, self.artist or a
        self.state = "queued"  # queued | running | done | error | cancelled
        self.step = None
        self.step_started = None
        self.sub = 0.0
        self.log = []
        self.result = None
        self.error = None
        self.created = time.time()
        self.started = None
        self.finished = None
        self.proc = None
        self.dl = None  # progreso de la descarga (enlaces)
        self.engine = None  # "gpu" | "cpu": con qué motor se procesa

    def fraction(self):
        if self.state == "done":
            return 1.0
        if self.step not in KEYS:
            return 0.0
        weights = [w for _, _, w in STEPS]
        if "://" in self.spec["input"] or self.spec["input"].lower().startswith("www."):
            weights[0] = 0.20  # descargar el enlace es una parte importante del tiempo
            tot = sum(weights)
            weights = [w / tot for w in weights]
        i = KEYS.index(self.step)
        done = sum(weights[:i])
        w = weights[i]
        # avance dentro del paso: sub-progreso real si hay, si no, estimación suave por tiempo
        inside = self.sub
        if not inside and self.step_started:
            inside = min(0.9, (time.time() - self.step_started) / (60 * w * 10))
        return min(0.99, done + w * inside)

    def eta(self):
        if self.state != "running" or not self.started:
            return None
        f = self.fraction()
        el = time.time() - self.started
        if f < 0.08 or el < 10:
            return None
        return max(0, el / f - el)

    def public(self):
        return {"id": self.id, "title": self.title, "artist": self.artist, "state": self.state,
                "step": self.step, "steps": [{"key": k, "name": n} for k, n, _ in STEPS],
                "fraction": round(self.fraction(), 4), "eta": self.eta(), "error": self.error,
                "result": self.result, "created": self.created, "log": self.log[-200:], "download": self.dl,
                "engine": self.engine}


class JobManager:
    """state_file: si se da, la cola y el historial se guardan en disco. Al abrir la app, lo que
    quedó en cola o a medias se retoma solo (los pasos ya hechos —pistas separadas, transcripción—
    están en la carpeta _trabajo de la canción y se reutilizan)."""
    KEEP = ("id", "spec", "title", "artist", "state", "error", "result", "created", "started", "finished", "step")

    def __init__(self, state_file=None):
        self.jobs: list[Job] = []
        self.lock = threading.Lock()
        self.wake = threading.Event()
        self.state_file = Path(state_file) if state_file else None
        self._load()
        threading.Thread(target=self._loop, daemon=True).start()

    def _load(self):
        import json
        if not self.state_file or not self.state_file.exists():
            return
        try:
            data = json.loads(self.state_file.read_text(encoding="utf-8"))
        except Exception:
            return
        for d in data.get("jobs", []):
            try:
                j = Job(d["spec"])
            except Exception:
                continue
            for k in self.KEEP:
                if k in d:
                    setattr(j, k, d[k])
            if j.state in ("queued", "running"):
                if j.state == "running" or j.step:
                    j.log.append(f"Retomando (se había interrumpido en: {j.step or 'inicio'}). "
                                 "Los pasos ya terminados se reutilizan.")
                j.state, j.step = "queued", None
            self.jobs.append(j)

    def save(self):
        import json
        if not self.state_file:
            return
        try:
            with self.lock:
                active = [j for j in self.jobs if j.state in ("queued", "running")]
                hist = [j for j in self.jobs if j.state not in ("queued", "running")][-100:]
                data = {"jobs": [{k: getattr(j, k) for k in self.KEEP} for j in hist + active]}
            self.state_file.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.state_file.with_suffix(".tmp")
            tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            tmp.replace(self.state_file)
        except Exception as e:
            _diag(f"no se pudo guardar la cola: {e}")

    def add(self, spec) -> Job:
        j = Job(spec)
        with self.lock:
            self.jobs.append(j)
        self.save()
        self.wake.set()
        return j

    def get(self, jid):
        return next((j for j in self.jobs if j.id == jid), None)

    def cancel(self, jid):
        j = self.get(jid)
        if not j:
            return False
        if j.state == "queued":
            j.state = "cancelled"
        elif j.state == "running" and j.proc is not None:
            j.state = "cancelled"
            _kill_tree(j.proc.pid)
        self.save()
        return True

    def clear_finished(self):
        with self.lock:
            self.jobs = [j for j in self.jobs if j.state in ("queued", "running")]
        self.save()

    def list(self):
        return [j.public() for j in self.jobs]

    def _loop(self):
        while True:
            nxt = next((j for j in self.jobs if j.state == "queued"), None)
            if nxt is None:
                self.wake.wait(1.0)
                self.wake.clear()
                continue
            try:
                self._run(nxt)
            except Exception as e:  # nunca detener la cola
                nxt.state, nxt.error = "error", f"No se pudo iniciar el proceso: {e}"
                _diag(f"[{nxt.id}] no se pudo iniciar: {traceback.format_exc()}")
            if nxt.state in ("queued", "running"):  # el proceso terminó sin dar resultado
                nxt.state, nxt.error = "error", nxt.error or "El proceso terminó sin resultado."
            self.save()

    @staticmethod
    def dl_update(j, val):
        if val is None:
            j.dl = None
            return
        val = dict(val)
        val["at"] = time.time()
        j.dl = val

    def _handle(self, j, kind, val):
        if kind == "log":
            j.log.append(val)
            _diag(f"[{j.id}] {val}")
        elif kind == "step":
            if val != j.step:
                _diag(f"[{j.id}] paso: {val}")
                j.step, j.step_started, j.sub = val, time.time(), 0.0
                self.save()
        elif kind == "dl":
            self.dl_update(j, val)
        elif kind == "sub":
            j.sub = float(val)
        elif kind == "meta":
            j.title = val.get("title") or j.title
            j.artist = val.get("artist") or j.artist
        elif kind == "done":
            j.state, j.result, j.step = "done", val, "finish"
        elif kind == "error":
            if j.state != "cancelled":
                j.state, j.error = "error", val

    def _run(self, j: Job):
        """Elige motor (GPU si está instalado y pasa la autoprueba; si no, procesador) y procesa.
        Si falla en la GPU (falta de memoria, driver...), repite la canción con el procesador."""
        from . import gpu, paths
        use, why, exe = gpu.SELECTOR.choice()
        if use:
            j.engine = "gpu"
            j.log.append("Usando la tarjeta gráfica (Motor GPU NVIDIA).")
            self._spawn(j, [str(exe), "--worker"], device="cuda",
                        env={"KARAOKE_MODELS": str(paths.MODELS_DIR)})  # el pack GPU no trae modelos
            ok = j.state == "done"
            if j.state != "cancelled":
                gpu.SELECTOR.job_result(ok, j.error)
            if not gpu.should_retry_on_cpu(j.state, j.step, j.state == "cancelled"):
                return
            _diag(f"[{j.id}] falló en la GPU ({j.error}); se repite con el procesador")
            j.log.append(f"Falló en la tarjeta gráfica ({j.error}). Repitiendo con el procesador…")
            j.state, j.error, j.step, j.sub, j.dl = "queued", None, None, 0.0, None
        elif why:
            j.log.append(f"Usando el procesador ({why}).")
        j.engine = "cpu"
        self._spawn(j, None, device="auto" if not use else "cpu")

    def _spawn(self, j: Job, base_cmd, device="auto", env=None):
        """Procesa la canción en un proceso aparte: el propio motor con --worker
        (sin multiprocessing: funciona igual con o sin consola, que es como lo lanza la app)."""
        import json
        import os
        import subprocess
        import sys
        from . import paths

        jobs_dir = paths.user_cache() / "trabajos"
        jobs_dir.mkdir(parents=True, exist_ok=True)
        spec_file = jobs_dir / f"{j.id}.json"
        spec_file.write_text(json.dumps(dict(j.spec, device=device), ensure_ascii=False), encoding="utf-8")
        err_file = jobs_dir / f"{j.id}.err.txt"
        if base_cmd:
            cmd = list(base_cmd) + [str(spec_file)]
        elif getattr(sys, "frozen", False):
            cmd = [sys.executable, "--worker", str(spec_file)]
        else:
            cmd = [sys.executable, str(Path(__file__).resolve().parent.parent / "run.py"), "--worker", str(spec_file)]
        j.state, j.started = "running", time.time()
        _diag(f"[{j.id}] inicio: {j.spec.get('input')}")
        flags = 0x08000000 if sys.platform == "win32" else 0  # CREATE_NO_WINDOW
        with open(err_file, "w", encoding="utf-8", errors="replace") as err:
            j.proc = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=err,
                                      env=dict(os.environ, **(env or {})),
                                      creationflags=flags, bufsize=1, text=True, encoding="utf-8", errors="replace")
            for line in j.proc.stdout:
                if not line.startswith(MARK):
                    continue  # salida de librerías: se ignora
                try:
                    kind, val = json.loads(line[len(MARK):])
                except Exception:
                    continue
                self._handle(j, kind, val)
                if kind in ("done", "error"):
                    break
            try:
                j.proc.wait(timeout=30)
            except Exception:
                _kill_tree(j.proc.pid)
        if j.state == "running":  # terminó sin avisar: mostrar el motivo
            tail = err_file.read_text(encoding="utf-8", errors="replace")[-1500:] if err_file.exists() else ""
            j.state = "error"
            j.error = "El proceso terminó inesperadamente."
            if tail.strip():
                j.log.append(tail)
                _diag(f"[{j.id}] stderr: {tail}")
        j.finished = time.time()
        _diag(f"[{j.id}] fin: estado={j.state} paso={j.step} error={j.error}")
        for f in (spec_file, err_file):
            try:
                f.unlink()
            except OSError:
                pass


MARK = "@@KE@@"


class _LineQueue:
    """Sustituye a multiprocessing.Queue: cada mensaje es una línea JSON marcada en stdout."""
    def __init__(self, out):
        import threading as _t
        self.out, self.lock = out, _t.Lock()

    def put(self, msg):
        import json
        with self.lock:
            self.out.write(MARK + json.dumps(list(msg), ensure_ascii=False) + "\n")
            self.out.flush()


def worker_main(spec_path):
    """Punto de entrada del proceso de trabajo (KaraokeEngine.exe --worker spec.json)."""
    import json
    import os
    import sys
    spec = json.loads(open(spec_path, encoding="utf-8").read())
    # stdout queda solo para los mensajes; lo que impriman las librerías va a stderr
    out = os.fdopen(os.dup(sys.stdout.fileno()), "w", encoding="utf-8", buffering=1)
    sys.stdout = sys.stderr
    _worker(spec, _LineQueue(out))


def _diag(line):
    """Registro de diagnóstico en %LOCALAPPDATA%\\KaraokeEasy\\registro.log (máx. ~2 MB)."""
    try:
        from . import paths
        f = paths.user_cache() / "registro.log"
        if f.exists() and f.stat().st_size > 2_000_000:
            f.replace(f.with_suffix(".log.1"))
        with open(f, "a", encoding="utf-8") as fh:
            fh.write(time.strftime("%Y-%m-%d %H:%M:%S ") + str(line).rstrip() + "\n")
    except Exception:
        pass


def _kill_tree(pid):
    """Termina el proceso y sus hijos (ffmpeg, etc.)."""
    import subprocess
    import sys
    try:
        if sys.platform == "win32":
            subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True,
                           creationflags=0x08000000)
        else:
            import os
            import signal
            subprocess.run(["pkill", "-KILL", "-P", str(pid)], capture_output=True)  # hijos (ffmpeg…)
            os.kill(pid, signal.SIGKILL)
    except Exception:
        pass
