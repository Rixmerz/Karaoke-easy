"""Ajustes del usuario (se guardan en %LOCALAPPDATA%\\KaraokeEasy\\ajustes.json)."""
from __future__ import annotations
import json
from pathlib import Path

from . import paths

DEFAULTS = {
    "output_dir": str(Path.home() / "Videos" / "Karaoke Easy"),
    "language": None,          # None = automático
    "quality": "1080",         # 720 | 1080
    "guide_track": True,       # pista de voz guía dentro del MP4
    "use_source_video": True,  # usar el vídeo original de fondo si existe
    "export_mp4": False,       # crear también el video MP4 (lento; el reproductor de la app no lo necesita)
    "pretranspose": True,      # dejar listos ±1 y ±2 semitonos en segundo plano (cambio de tono instantáneo)
    "use_gpu": True,           # usar el Motor GPU (NVIDIA) si está instalado y funciona
    "cookies_browser": "",     # "" | firefox | edge | chrome | brave: sesión del navegador para YouTube
}


def _file():
    return paths.user_cache() / "ajustes.json"


def load():
    s = dict(DEFAULTS)
    try:
        s.update({k: v for k, v in json.loads(_file().read_text(encoding="utf-8")).items() if k in DEFAULTS})
    except Exception:
        pass
    return s


def save(new: dict):
    s = load()
    s.update({k: v for k, v in new.items() if k in DEFAULTS})
    _file().write_text(json.dumps(s, ensure_ascii=False, indent=1), encoding="utf-8")
    return s
