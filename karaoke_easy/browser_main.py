"""Versión Windows 7: sin ventana Tauri (WebView2 no existe allí). Arranca el motor, abre la
interfaz en Chrome/Firefox y muestra una ventanita para volver a abrirla o cerrar la app.
Los diálogos de archivo los hace Tkinter, siempre en el hilo principal (Tk no admite otros hilos)."""
from __future__ import annotations
import os
import queue
import secrets
import subprocess
import sys
import threading
import webbrowser
from pathlib import Path

_REQ: "queue.Queue" = queue.Queue()

BROWSERS = [
    r"%ProgramFiles%\Google\Chrome\Application\chrome.exe",
    r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe",
    r"%LocalAppData%\Google\Chrome\Application\chrome.exe",
    r"%ProgramFiles%\Mozilla Firefox\firefox.exe",
    r"%ProgramFiles(x86)%\Mozilla Firefox\firefox.exe",
    r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe",
    r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe",
]


def find_browser():
    for b in BROWSERS:
        p = os.path.expandvars(b)
        if "%" not in p and os.path.isfile(p):
            return p
    return None


def open_ui(url):
    b = find_browser()
    if b:
        args = [b, f"--app={url}"] if "chrome" in b.lower() or "msedge" in b.lower() else [b, url]
        subprocess.Popen(args)
        return True
    webbrowser.open(url)
    return False


def _filetypes(o):
    fts = []
    for f in (o or {}).get("filters") or []:
        fts.append((f.get("name", ""), " ".join("*." + e for e in f.get("extensions", []))))
    return fts + [("Todos los archivos", "*.*")]


def _do(root, o):
    from tkinter import filedialog
    op = o.get("op")
    root.lift()
    root.attributes("-topmost", True)
    kw = dict(parent=root)
    try:
        if op == "open":
            if o.get("directory"):
                r = filedialog.askdirectory(**kw)
                return r or None
            if o.get("multiple"):
                r = filedialog.askopenfilenames(filetypes=_filetypes(o), **kw)
                return [str(Path(x)) for x in r] or None
            r = filedialog.askopenfilename(filetypes=_filetypes(o), **kw)
            return str(Path(r)) if r else None
        if op == "save":
            d = o.get("defaultPath") or ""
            exts = [e for f in o.get("filters") or [] for e in f.get("extensions", [])]
            r = filedialog.asksaveasfilename(initialfile=os.path.basename(d), filetypes=_filetypes(o),
                                             defaultextension=("." + exts[0]) if exts else "", **kw)
            return str(Path(r)) if r else None
    finally:
        root.attributes("-topmost", False)
    if op == "url":
        u = o.get("path", "")
        if u.startswith(("http://", "https://")):
            webbrowser.open(u)
        return None
    if op in ("path", "reveal"):
        p = o.get("path", "")
        if os.path.exists(p):
            if op == "reveal" and os.path.isfile(p):
                subprocess.Popen(["explorer", "/select,", p])
            else:
                os.startfile(p)  # noqa: S606 (solo Windows)
        return None
    raise ValueError("operación desconocida")


def native(o):
    """Llamado desde los hilos del servidor: espera a que el hilo de Tk haga el trabajo."""
    done, box = threading.Event(), {}
    _REQ.put((o, done, box))
    done.wait(600)
    if "err" in box:
        raise box["err"]
    return box.get("res")


def _hide_console():
    if sys.platform == "win32":
        try:
            import ctypes
            h = ctypes.windll.kernel32.GetConsoleWindow()
            if h:
                ctypes.windll.user32.ShowWindow(h, 0)
        except Exception:
            pass


def main(argv):
    _hide_console()
    from . import paths, server, gpu, license
    from .jobs import JobManager

    paths.setup_offline()
    jobs = JobManager(paths.user_cache() / "cola.json")
    gpu.SELECTOR.refresh()
    license.manager().revalidate_in_background()
    token = secrets.token_urlsafe(24)
    server.NATIVE = native
    httpd, url = server.start(token=token, jobs=jobs)
    url = f"{url}?t={token}"

    import tkinter as tk
    root = tk.Tk()
    root.title("Karaoke Easy")
    root.geometry("380x170")
    root.resizable(False, False)
    root.configure(bg="#12121c")
    tk.Label(root, text="Karaoke Easy está funcionando", fg="white", bg="#12121c",
             font=("Segoe UI", 12, "bold")).pack(pady=(18, 4))
    has = find_browser()
    msg = ("La app se abrió en tu navegador.\nNo cierres esta ventana mientras cantas." if has else
           "Instala Google Chrome o Mozilla Firefox:\nel navegador antiguo de Windows no sirve.")
    tk.Label(root, text=msg, fg="#c9c9d9", bg="#12121c", font=("Segoe UI", 9)).pack()
    row = tk.Frame(root, bg="#12121c")
    row.pack(pady=14)
    tk.Button(row, text="Abrir Karaoke Easy", command=lambda: open_ui(url), width=18).pack(side="left", padx=6)

    def quit_all():
        try:
            jobs.shutdown() if hasattr(jobs, "shutdown") else None
        except Exception:
            pass
        httpd.shutdown()
        root.destroy()
        os._exit(0)

    tk.Button(row, text="Cerrar", command=quit_all, width=10).pack(side="left", padx=6)
    root.protocol("WM_DELETE_WINDOW", quit_all)

    def pump():
        try:
            while True:
                o, done, box = _REQ.get_nowait()
                try:
                    box["res"] = _do(root, o)
                except Exception as e:
                    box["err"] = e
                done.set()
        except queue.Empty:
            pass
        root.after(100, pump)

    root.after(100, pump)
    root.after(300, lambda: open_ui(url))
    if os.environ.get("KARAOKE_UI_SELFTEST"):  # CI: comprobar que el servidor responde y salir
        def check():
            import urllib.request
            ok = b"Karaoke" in urllib.request.urlopen(url, timeout=20).read()
            print("BROWSER MODE OK" if ok else "BROWSER MODE FAIL", flush=True)
            os._exit(0 if ok else 1)
        root.after(1500, lambda: threading.Thread(target=check, daemon=True).start())
    root.mainloop()
