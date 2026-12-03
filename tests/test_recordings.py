import json

from karaoke_easy import library


def _song(tmp_path):
    rep = tmp_path / "Cancion_karaoke" / "reproductor"
    rep.mkdir(parents=True)
    return rep


def test_lista_con_fecha_hora_y_metadatos(tmp_path):
    rep = _song(tmp_path)
    d = library.rec_dir(rep)
    d.mkdir()
    a = d / "grabacion_2026-12-01_20-05-09.mp3"
    a.write_bytes(b"x")
    b = d / "grabacion_2026-12-03_21-15-40.mp3"
    b.write_bytes(b"y")
    library.save_recording_meta(b, "2026-12-03T21:15:40", 182.4, 77)
    (d / "otra_cosa.mp3").write_bytes(b"z")
    rs = library.list_recordings(rep)
    assert [r["file"] for r in rs] == [b.name, a.name]  # más reciente primero; ignora otros archivos
    assert rs[0]["date"] == "2026-12-03T21:15:40" and rs[0]["duration"] == 182.4 and rs[0]["score"] == 77
    assert rs[1]["date"] == "2026-12-01T20:05:09" and rs[1]["score"] is None  # antigua, sin .json


def test_borrar_y_rutas_seguras(tmp_path):
    rep = _song(tmp_path)
    d = library.rec_dir(rep)
    d.mkdir()
    a = d / "grabacion_2026-12-03_21-15-40.mp3"
    a.write_bytes(b"x")
    library.save_recording_meta(a, "2026-12-03T21:15:40")
    assert library.recording_file(rep, "../../secreto.mp3") is None
    assert library.recording_file(rep, "grabacion_2026-12-03_21-15-40.mp3") == a
    assert not library.delete_recording(rep, "../song.json")
    assert library.delete_recording(rep, a.name)
    assert not a.exists() and not a.with_suffix(".json").exists()
    assert library.list_recordings(rep) == []


def test_sin_carpeta_de_grabaciones(tmp_path):
    assert library.list_recordings(_song(tmp_path)) == []
