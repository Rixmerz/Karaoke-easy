"""Servidor HTTP local (solo 127.0.0.1) que alimenta al reproductor propio."""
from __future__ import annotations
import json
import mimetypes
import os
import re
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from . import library, music

def _static_dir():
    from . import paths
    for c in (paths.app_dir() / "ui", Path(__file__).resolve().parent.parent / "ui"):
        if (c / "index.html").exists():
            return c
    return Path(__file__).resolve().parent / "player"


STATIC = _static_dir()
_pitch_lock = threading.Lock()
_render_lock = threading.Lock()


class Songs:
    def __init__(self, extra_dirs=()):
        self.extra_dirs = list(extra_dirs)

    def all(self):
        from . import settings
        dirs = list(self.extra_dirs)
        try:
            dirs.append(settings.load()["output_dir"])
        except Exception:
            pass
        return library.list_songs([d for d in dirs if d and Path(d).exists()])

    def folder(self, sid):
        for s in self.all():
            if s["id"] == sid:
                return Path(s["folder"])
        return None


_RB = None


def _has_rubberband():
    """¿El ffmpeg incluido trae el filtro rubberband (cambio de tono rápido y de calidad)?"""
    global _RB
    if _RB is None:
        try:
            import subprocess
            from .pipeline import ffmpeg_exe, NO_WINDOW
            p = subprocess.run([ffmpeg_exe(), "-hide_banner", "-filters"], capture_output=True,
                               encoding="utf-8", errors="replace", creationflags=NO_WINDOW, timeout=20)
            _RB = " rubberband " in p.stdout
        except Exception:
            _RB = False
    return _RB


def _pitch_filter(st: int) -> str:
    ratio = 2 ** (st / 12)
    if _has_rubberband():
        return f"rubberband=pitch={ratio:.6f}:formant=preserved"
    # Alternativa sin rubberband: cambiar la velocidad de muestreo y compensar el tempo
    return f"asetrate=44100*{ratio:.6f},aresample=44100,atempo={1 / ratio:.6f}"


def render_pitch(folder: Path, st: int, run_ffmpeg):
    """Crea inst_+N.m4a y voz_+N.m4a (transpuestos) si no existen.

    Todo lo hace ffmpeg (sin pasar por Python/numpy), las dos pistas a la vez, y escribe
    a un archivo temporal que solo se renombra al terminar: un intento cortado ya no deja
    un archivo roto que luego se tomaba como hecho."""
    from concurrent.futures import ThreadPoolExecutor

    def one(stem):
        target = folder / f"{stem}_{st:+d}.m4a"
        if not target.exists() or target.stat().st_size < 1024:
            tmp = folder / f"{stem}_{st:+d}.tmp.m4a"
            run_ffmpeg(["-i", str(folder / f"{stem}.m4a"), "-vn", "-ac", "2", "-ar", "44100",
                        "-af", _pitch_filter(st) + ",alimiter=limit=0.98",
                        "-c:a", "aac", "-b:a", "192k", "-f", "mp4", str(tmp)])
            os.replace(tmp, target)
        return stem, target.name

    with ThreadPoolExecutor(2) as ex:
        return dict(ex.map(one, ("inst", "voz")))


PRE_STEPS = (-1, 1, -2, 2)  # tonos que se dejan listos de antemano (los más usados)


def _pitch_ready(folder: Path, st: int) -> bool:
    return st == 0 or all((folder / f"{s}_{st:+d}.m4a").exists() for s in ("inst", "voz"))


class PitchService:
    """Transposición sin bloquear: lo que pide el usuario va primero (las dos pistas en paralelo);
    cuando no hay nada que hacer y no se está procesando ninguna canción, deja listos ±1 y ±2
    de cada canción de la biblioteca, para que cambiar el tono sea instantáneo."""

    def __init__(self, songs, run_ffmpeg, jobs=None):
        self.songs, self.run_ffmpeg, self.jobs = songs, run_ffmpeg, jobs
        self.cv = threading.Condition()
        self.urgent = []  # [(folder, st)]
        self.failed = {}  # (folder, st) -> error
        self.busy = None
        threading.Thread(target=self._loop, daemon=True).start()

    def request(self, folder: Path, st: int):
        """Devuelve los archivos si ya están; si no, lo encola con prioridad y devuelve None."""
        if _pitch_ready(folder, st):
            return {"inst": "inst.m4a", "voz": "voz.m4a"} if st == 0 else \
                {"inst": f"inst_{st:+d}.m4a", "voz": f"voz_{st:+d}.m4a"}
        err = self.failed.pop((str(folder), st), None)
        if err:
            raise RuntimeError(err)
        with self.cv:
            if (folder, st) not in self.urgent and self.busy != (folder, st):
                self.urgent.insert(0, (folder, st))
            self.cv.notify()
        return None

    def _processing(self):
        try:
            return any(j.state == "running" for j in (self.jobs.jobs if self.jobs else []))
        except Exception:
            return False

    def _next_background(self):
        from . import settings
        try:
            if not settings.load().get("pretranspose", True):
                return None
        except Exception:
            pass
        try:
            all_songs = self.songs.all()
        except Exception:
            return None
        for st in PRE_STEPS:
            for sg in all_songs:
                f = Path(sg["folder"])
                if (f / "inst.m4a").exists() and not _pitch_ready(f, st) and (str(f), st) not in self.failed:
                    return f, st
        return None

    def _loop(self):
        import time
        while True:
            with self.cv:
                job = self.urgent.pop(0) if self.urgent else None
                if job is None:
                    self.cv.wait(timeout=20)
                    job = self.urgent.pop(0) if self.urgent else None
            if job is None:
                if self._processing():
                    continue
                job = self._next_background()
                if job is None:
                    continue
            self.busy = job
            try:
                with _render_lock:
                    render_pitch(job[0], job[1], self.run_ffmpeg)
            except Exception as e:
                self.failed[(str(job[0]), job[1])] = str(e)[-300:]
            finally:
                self.busy = None
            time.sleep(0.2)


def make_handler(songs: Songs, run_ffmpeg, token=None, jobs=None, lic=None, pitch_svc=None):
    pitch_svc = pitch_svc or PitchService(songs, run_ffmpeg, jobs)
    def L():
        from . import license
        return lic or license.manager()

    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def end_headers(self):
            # La interfaz Tauri se sirve desde otro origen (tauri.localhost): permitir CORS.
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Token, Range")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Expose-Headers", "Content-Range, Accept-Ranges, Content-Length")
            super().end_headers()

        def do_OPTIONS(self):
            self.send_response(204)
            self.end_headers()

        def _authorized(self, q):
            if not token:
                return True
            return self.headers.get("X-Token") == token or q.get("t", [""])[0] == token

        def _body(self):
            n = int(self.headers.get("Content-Length", "0") or 0)
            return json.loads(self.rfile.read(n).decode("utf-8")) if n else {}

        def _json(self, obj, code=200):
            b = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(b)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(b)

        def _file(self, path: Path):
            return send_file(self, path)

        def do_GET(self):
            u = urllib.parse.urlparse(self.path)
            q = urllib.parse.parse_qs(u.query)
            parts = [urllib.parse.unquote(p) for p in u.path.split("/") if p]
            if parts and parts[0] in ("api", "media") and not self._authorized(q):
                return self.send_error(401)
            try:
                if parts[:2] == ["api", "phonemic"]:
                    from . import phonemic
                    if parts[2:] == ["ws"]:
                        return phonemic.serve_local_ws(self, resolve=songs.folder)
                    return self._json(phonemic.HUB.info())
                if parts[:2] == ["api", "jobs"] and jobs is not None:
                    return self._json(jobs.list())
                if parts[:2] == ["api", "license"]:
                    return self._json(L().status())
                if parts[:2] == ["api", "settings"]:
                    from . import settings
                    return self._json(settings.load())
                if parts[:2] == ["api", "lists"]:
                    return self._json(library.load_lists())
                if parts[:2] == ["api", "version"]:
                    from . import paths
                    from . import edition
                    return self._json({"version": paths.app_version(), "bundled_models": paths.BUNDLED_MODELS,
                                       **edition.features()})
                if parts[:2] == ["api", "diag"]:
                    from . import paths
                    f = paths.user_cache() / "registro.log"
                    return self._json({"path": str(f), "tail": f.read_text(encoding="utf-8", errors="replace")[-20000:] if f.exists() else ""})
                if parts[:2] == ["api", "models"]:
                    from . import downloads, paths
                    return self._json({"ready": paths.models_ready(), "dir": str(paths.MODELS_DIR),
                                       "download": downloads.MODELS.public()})
                if parts[:2] == ["api", "gpu"]:
                    from . import downloads, edition, gpu
                    return self._json({**gpu.SELECTOR.public(), "download": downloads.GPU.public(),
                                       "can_download": not edition.is_steam()})  # en Steam es un DLC
                if parts[:2] == ["api", "update"]:
                    from . import downloads, edition
                    if edition.is_steam():  # Steam entrega las actualizaciones
                        return self._json({"disabled": True, "state": "idle"})
                    return self._json(downloads.UPDATE.public())
                if not parts:
                    return self._file(STATIC / "index.html")
                if len(parts) == 1 and re.fullmatch(r"[\w.-]+\.(css|js|html|png|svg|ico)", parts[0]):
                    return self._file(STATIC / parts[0])
                if len(parts) == 2 and parts[0] == "piano" and re.fullmatch(r"[A-Za-z]{1,2}\d\.mp3", parts[1]):
                    return self._file(STATIC / "piano" / parts[1])
                if parts[0] == "api":
                    if parts[1:] == ["library"]:
                        return self._json(songs.all())
                    if parts[1:] == ["recordings"]:
                        want = q.get("id", [""])[0]
                        out = []
                        for sg in songs.all():
                            if want and sg["id"] != want:
                                continue
                            for r in library.list_recordings(Path(sg["folder"])):
                                out.append({**r, "song": sg["id"], "title": sg.get("title"), "artist": sg.get("artist"),
                                            "cover": sg.get("cover")})
                        out.sort(key=lambda r: r["date"], reverse=True)
                        return self._json(out)
                    folder = songs.folder(q.get("id", [""])[0])
                    if folder is None:
                        return self._json({"error": "canción no encontrada"}, 404)
                    if parts[1:] == ["song"]:
                        meta = json.loads((folder / library.SONG).read_text(encoding="utf-8"))
                        meta["id"] = q["id"][0]
                        meta["has_video"] = bool(meta.get("video") and Path(meta["video"]).exists())
                        return self._json(meta)
                    if parts[1:] == ["pitchref"]:
                        pj = folder / "pitch.json"
                        if not pj.exists():
                            from .pitchref import compute
                            with _pitch_lock:
                                if not pj.exists():
                                    compute(folder / "voz.m4a", pj, run_ffmpeg)
                        return self._json(json.loads(pj.read_text(encoding="utf-8")))
                    if parts[1:] == ["pitch"]:
                        st = max(-12, min(12, int(q.get("st", ["0"])[0])))
                        try:
                            r = pitch_svc.request(folder, st)
                        except Exception as e:
                            return self._json({"error": str(e)}, 500)
                        return self._json(r or {"pending": True})
                if parts[0] == "media" and len(parts) == 4 and parts[2] == "rec":
                    folder = songs.folder(parts[1])
                    f = library.recording_file(folder, parts[3]) if folder else None
                    return self._file(f) if f else self.send_error(404)
                if parts[0] == "media" and len(parts) == 3:
                    folder = songs.folder(parts[1])
                    if folder is None:
                        return self.send_error(404)
                    if parts[2] == "video":
                        meta = json.loads((folder / library.SONG).read_text(encoding="utf-8"))
                        return self._file(Path(meta.get("video") or ""))
                    name = parts[2]
                    if not re.fullmatch(r"(inst|voz)(_[+-]\d+)?\.m4a|cover\.jpg", name):
                        return self.send_error(403)
                    return self._file(folder / name)
                self.send_error(404)
            except Exception as e:  # nunca tumbar el servidor
                try:
                    self._json({"error": str(e)}, 500)
                except Exception:
                    pass

        def do_POST(self):
            u = urllib.parse.urlparse(self.path)
            q = urllib.parse.parse_qs(u.query)
            if not self._authorized(q):
                return self.send_error(401)
            try:
                return self._post(u, q)
            except Exception as e:
                return self._json({"error": str(e)}, 500)

        def _post(self, u, q):
            parts = [p for p in u.path.split("/") if p]
            if parts == ["api", "jobs"] and jobs is not None:
                body = self._body()
                from . import edition, license, settings
                inputs = body.get("inputs", [])
                if edition.is_steam() and any(edition.is_url(x) for x in inputs):
                    return self._json({"error": "La versión de Steam no descarga canciones desde enlaces. "
                                                "Usa archivos de tu equipo (MP3, MP4, WAV…) o importa un archivo .karaoke."}, 400)
                active = sum(1 for j in jobs.jobs if j.state in ("queued", "running"))
                err = license.check_new_jobs(L().status()["state"], active, len(inputs))
                if err:
                    return self._json({"error": err, "license": True}, 403)
                st = settings.load()
                out = []
                for item in inputs:
                    spec = {"input": item, "output_dir": st["output_dir"], "language": st["language"],
                            "quality": st["quality"], "guide_track": st["guide_track"],
                            "use_source_video": st["use_source_video"], "export_mp4": st.get("export_mp4", False),
                            "cookies_browser": st.get("cookies_browser", "")}
                    spec.update({k: v for k, v in body.get("options", {}).items()
                                 if k in ("semitones", "language", "lyrics", "artist", "title", "guide_track",
                                          "use_source_video", "quality", "export_mp4")})
                    out.append(jobs.add(spec).public())
                return self._json(out)
            if parts == ["api", "reprocess"] and jobs is not None:
                from . import settings
                b, st, out, errors = self._body(), settings.load(), [], []
                for sid in b.get("ids", []):
                    folder = songs.folder(sid)
                    if folder is None:
                        errors.append(f"{sid}: no encontrada")
                        continue
                    try:
                        spec = library.prepare_reprocess(Path(folder), bool(b.get("full")))
                    except Exception as e:
                        errors.append(str(e))
                        continue
                    spec.update({"language": st["language"], "quality": st["quality"],
                                 "guide_track": st["guide_track"], "use_source_video": st["use_source_video"],
                                 "export_mp4": st.get("export_mp4", False)})
                    out.append(jobs.add(spec).public())
                return self._json({"jobs": out, "errors": errors})
            if len(parts) == 4 and parts[:2] == ["api", "jobs"] and parts[3] == "cancel" and jobs is not None:
                return self._json({"ok": jobs.cancel(parts[2])})
            if parts == ["api", "jobs", "clear"] and jobs is not None:
                jobs.clear_finished()
                return self._json({"ok": True})
            if parts[:2] == ["api", "license"] and len(parts) == 3:
                from . import license
                try:
                    if parts[2] == "activate":
                        return self._json(L().activate(self._body().get("key", "")))
                    if parts[2] == "deactivate":
                        return self._json(L().deactivate())
                    if parts[2] == "check":
                        L().revalidate(force=True)
                        return self._json(L().status())
                except license.LicenseError as e:
                    return self._json({"error": str(e)}, 400)
            if parts[:2] == ["api", "phonemic"] and len(parts) == 3:
                from . import phonemic
                if parts[2] == "firewall":
                    return self._json({"started": phonemic.firewall_allow()})
                if parts[2] == "start":
                    try:
                        if self._body().get("restart") and phonemic.HUB.active:  # nuevo código e IP recalculada
                            phonemic.HUB.stop()
                        return self._json(phonemic.HUB.start())
                    except OSError as e:
                        return self._json({"error": f"No se pudo abrir la red local: {e}"}, 500)
                if parts[2] == "stop":
                    phonemic.HUB.stop()
                    return self._json(phonemic.HUB.info())
            if parts == ["api", "settings"]:
                from . import settings
                return self._json(settings.save(self._body()))
            if parts == ["api", "lists"]:
                return self._json(library.save_lists(self._body()))
            if parts == ["api", "models", "download"]:
                from . import downloads
                url = self._body().get("url") or downloads.MODELS_URL
                if not (url.startswith("https://github.com/Rixmerz/karaoke-easy-releases/") or url.startswith("http://127.0.0.1:")):
                    return self._json({"error": "origen no permitido"}, 400)
                return self._json({"started": downloads.start_models(url)})
            if parts == ["api", "gpu", "download"]:
                from . import downloads, edition
                if edition.is_steam():
                    return self._json({"error": "en Steam el Motor GPU se instala como DLC"}, 400)
                url = self._body().get("url")
                if url and not (url.startswith(downloads.RELEASES + "/") or url.startswith("http://127.0.0.1:")):
                    return self._json({"error": "origen no permitido"}, 400)
                return self._json({"started": downloads.start_gpu(url)})
            if parts == ["api", "gpu", "recheck"]:
                from . import gpu
                gpu.SELECTOR.refresh()
                return self._json({"ok": True})
            if parts == ["api", "update", "download"]:
                from . import downloads, edition
                if edition.is_steam():
                    return self._json({"started": False, "disabled": True})
                return self._json({"started": downloads.start_update(self._body().get("url", ""))})
            if parts == ["api", "recording"]:
                folder = songs.folder(q.get("id", [""])[0])
                if folder is None:
                    return self._json({"error": "canción no encontrada"}, 404)
                n = int(self.headers.get("Content-Length", "0") or 0)
                if n <= 0 or n > 500 * 1024 * 1024:
                    return self._json({"error": "grabación vacía o demasiado grande"}, 400)
                import time as _t
                rec_dir = library.rec_dir(folder)
                rec_dir.mkdir(exist_ok=True)
                now = _t.localtime()
                stamp = _t.strftime("%Y-%m-%d_%H-%M-%S", now)
                raw = rec_dir / f"grabacion_{stamp}.webm"
                with open(raw, "wb") as f:
                    left = n
                    while left > 0:
                        chunk = self.rfile.read(min(1 << 20, left))
                        if not chunk:
                            break
                        f.write(chunk)
                        left -= len(chunk)
                video = q.get("video", ["0"])[0] == "1"
                out = raw
                if not video:  # el video se queda en .webm (se reproduce directo en la app)
                    mp3 = raw.with_suffix(".mp3")
                    try:
                        run_ffmpeg(["-i", str(raw), "-c:a", "libmp3lame", "-b:a", "256k", str(mp3)], timeout=180)
                        raw.unlink()
                        out = mp3
                    except Exception:
                        mp3.unlink(missing_ok=True)
                        out = raw
                def num(k):
                    try:
                        return round(float(q[k][0]), 1)
                    except (KeyError, ValueError):
                        return None
                library.save_recording_meta(out, _t.strftime("%Y-%m-%dT%H:%M:%S", now), num("dur"), num("score"), video)
                return self._json({"ok": True, "file": str(out), "name": out.name, "folder": str(rec_dir), "video": video})
            if parts == ["api", "native"]:  # versión Windows 7 (navegador): diálogos y abrir carpetas
                if NATIVE is None:
                    return self._json({"error": "no disponible"}, 404)
                try:
                    return self._json({"result": NATIVE(self._body())})
                except Exception as e:
                    return self._json({"error": str(e)}, 500)
            if parts == ["api", "recording", "delete"]:
                b = self._body()
                folder = songs.folder(b.get("id", ""))
                ok = bool(folder) and library.delete_recording(folder, b.get("file", ""))
                return self._json({"ok": ok}, 200 if ok else 404)
            if parts == ["api", "export"]:
                b = self._body()
                folders = [songs.folder(i) for i in b.get("ids", [])]
                folders = [f for f in folders if f is not None]
                if not folders:
                    return self._json({"error": "no hay canciones para exportar"}, 400)
                dest = b.get("dest")
                if not dest:
                    from . import settings
                    import json as _j
                    if len(folders) == 1:
                        m = _j.loads((folders[0] / library.SONG).read_text(encoding="utf-8"))
                        nm = library._safe_name(" - ".join(x for x in (m.get("artist"), m.get("title")) if x))
                    else:
                        nm = f"Karaoke Easy - {len(folders)} canciones"
                    dest = Path(settings.load()["output_dir"]) / "Exportadas" / (nm + library.EXPORT_EXT)
                try:
                    out = library.export_songs(folders, Path(dest), with_video=b.get("video", True))
                except Exception as e:
                    return self._json({"error": f"No se pudo exportar: {e}"}, 500)
                return self._json({"path": str(out), "count": len(folders)})
            if parts == ["api", "import"]:
                n, errs = 0, []
                for pth in self._body().get("paths", []):
                    try:
                        n += len(library.import_package(Path(pth)))
                    except Exception as e:
                        errs.append(f"{Path(pth).name}: {e}")
                return self._json({"count": n, "errors": errs})
            if parts == ["api", "edit"]:
                folder = songs.folder(q.get("id", [""])[0])
                if folder is None:
                    return self._json({"error": "canción no encontrada"}, 404)
                b = self._body()
                library.edit_meta(folder, (b.get("title") or "").strip() or None, (b.get("artist") or "").strip())
                return self._json({"ok": True})
            if parts == ["api", "delete"]:
                folder = songs.folder(q.get("id", [""])[0])
                if folder is None:
                    return self._json({"error": "canción no encontrada"}, 404)
                library.unregister(folder)
                return self._json({"ok": True})
            if parts == ["api", "lyrics_search"]:
                from . import lyrics
                b = self._body()
                res = lyrics.search_all(b.get("artist", ""), b.get("title", ""))
                return self._json([{"artist": r.get("artistName"), "title": r.get("trackName"),
                                    "album": r.get("albumName"), "duration": r.get("duration"),
                                    "synced": bool(r.get("syncedLyrics")),
                                    "text": r.get("syncedLyrics") or r.get("plainLyrics")} for r in res[:15]])
            if u.path == "/api/save":
                folder = songs.folder(q.get("id", [""])[0])
                if folder is None:
                    return self._json({"error": "canción no encontrada"}, 404)
                library.save_lines(folder, self._body()["lines"])
                return self._json({"ok": True})
            self.send_error(404)

    return H


def send_file(self, path: Path):
    """Envía un archivo con soporte de Range (también lo usa el servidor de teléfonos)."""
    if not path.is_file():
        return self.send_error(404)
    size = path.stat().st_size
    ctype = mimetypes.guess_type(str(path))[0] or "application/octet-stream"
    if path.suffix == ".m4a":
        ctype = "audio/mp4"
    rng = self.headers.get("Range")
    start, end = 0, size - 1
    if rng:
        m = re.match(r"bytes=(\d*)-(\d*)", rng)
        if m:
            if m.group(1):
                start = int(m.group(1))
                end = int(m.group(2)) if m.group(2) else size - 1
            else:  # sufijo: últimos N bytes
                start = max(0, size - int(m.group(2)))
        end = min(end, size - 1)
        if start > end:
            self.send_response(416)
            self.send_header("Content-Range", f"bytes */{size}")
            return self.end_headers()
        self.send_response(206)
        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
    else:
        self.send_response(200)
    self.send_header("Content-Type", ctype)
    self.send_header("Accept-Ranges", "bytes")
    self.send_header("Content-Length", str(end - start + 1))
    self.end_headers()
    try:
        with open(path, "rb") as f:
            f.seek(start)
            left = end - start + 1
            while left > 0:
                chunk = f.read(min(1 << 16, left))
                if not chunk:
                    break
                self.wfile.write(chunk)
                left -= len(chunk)
    except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
        pass


NATIVE = None  # lo fija browser_main: función(dict) -> resultado


def start(extra_dirs=(), run_ffmpeg=None, port=0, token=None, jobs=None, lic=None):
    if run_ffmpeg is None:
        from .pipeline import run_ffmpeg
    httpd = ThreadingHTTPServer(("127.0.0.1", port), make_handler(Songs(extra_dirs), run_ffmpeg, token, jobs, lic))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, f"http://127.0.0.1:{httpd.server_address[1]}/"
