# Karaoke Easy 🎤

> **v2**: app de escritorio nueva en **Tauri 2 (Rust)** — Biblioteca como pantalla de inicio, arrastrar y soltar, cola de canciones con pasos y tiempo restante, ajustes y reproductor integrado.

## Novedades 2.1
- Iconos claros (Lucide) en toda la interfaz, pantalla de carga y asistente de primer arranque.
- **Favoritas y listas**; **modo fiesta** (canciones seguidas con pantalla “Siguiente”); editar título/artista.
- Reproductor: recuerda **tono, velocidad y voz** por canción; **estilo de letra** (tamaño, tipografía, color); **segunda pantalla** (letra en la TV, controles en el PC).
- **Micrófono con eco**, **línea de notas y puntuación** de afinación, y **grabar tu interpretación** (MP3 en `grabaciones/`).
- **Actualización automática** desde la app y **instalador ligero** (descarga los componentes la primera vez).

## Arquitectura (v2)
```
KaraokeEasy.exe  (Tauri 2 · Rust · interfaz en ui/ sobre WebView2)
   │  lanza sin ventana y conecta por http://127.0.0.1 con token
   ▼
engine\KaraokeEngine.exe  (motor Python empaquetado: separación, letra, sincronía, video)
   └─ cada canción se procesa en un proceso aparte → cancelar es inmediato
```
- `ui/` — interfaz (HTML/CSS/JS sin compilación): Biblioteca, Nueva canción, En proceso, Ajustes y Reproductor.
- `src-tauri/` — app de escritorio en Rust: arranca/cierra el motor, diálogos nativos, arrastrar archivos, notificaciones.
- `karaoke_easy/engine.py`, `jobs.py`, `server.py` — motor: API local, cola de trabajos con pasos genéricos y tiempo restante.
- Desarrollo: `python run.py --serve --no-token --port 8765` y abrir http://127.0.0.1:8765 en el navegador; o `KARAOKE_ENGINE_CMD="python run.py" cargo run --manifest-path src-tauri/Cargo.toml`.


Programa para Windows que convierte una canción (**MP4, MP3, WAV**, también M4A/FLAC/MKV/MOV, o **un enlace de YouTube** u otro sitio compatible con yt-dlp) en:

1. **Vídeo karaoke único** (MP4 1080p): letra sincronizada palabra por palabra con relleno de color, fondo generado a partir del nombre de la canción (colores/formas distintas para cada tema) o el vídeo original difuminado, y ondas de audio animadas.
2. **Cuenta atrás con puntitos** (● ● ● ●) que se rellenan en la intro y en pausas largas sin voz, para saber cuándo entrar.
3. **Voz guía activable en cualquier momento**: el MP4 trae 2 pistas de audio, *Karaoke (sin voz)* y *Con voz guía*; se cambia en vivo desde el reproductor (VLC: tecla **B**; Reproductor multimedia de Windows: **⋯ › Idioma de audio**). También se exporta `_con_voz.mp3`.
4. **Pista instrumental** (MP3 320 kbps) sin voz, opcionalmente **transpuesta** en semitonos.

## Reproductor propio (v1.2)
Botón **🎤 Reproductor / Biblioteca** (o al terminar de procesar): todas tus canciones procesadas, listas para cantar.
- **Voz 0–100 %** en vivo (deslizador o tecla **V**): sin voz, voz guía bajita o completa.
- **Tono** en vivo (+/−, en clave americana) y **velocidad** 50–125 % sin cambiar el tono ([ ]).
- Letra dibujada en vivo con relleno palabra a palabra, **cuenta atrás al pulso** y aviso “la voz vuelve en X s”.
- Barra de tiempo con marcas de versos, **repetir tramo A-B**, lista de versos (L), pantalla completa (F).
- **Editor de sincronía** (E): mover un verso o toda la letra ±50 ms, o tocar Enter al ritmo; Ctrl+S guarda (y el próximo vídeo usa esa sincronía).

## Más
- **Cola**: elige varios archivos a la vez o pega varios enlaces separados por `;`.
- **Cancelar** el proceso en curso.
- **Elegir la letra** cuando LRCLIB tiene varias versiones; las **tildes** se recuperan de lo que oye la IA.
- Aviso de **nueva versión** disponible.

## Cómo funciona
| Paso | Herramienta |
|---|---|
| Quitar la voz | Demucs `htdemucs` (IA de separación de fuentes) |
| Letra correcta | LRCLIB (o pegada a mano); si no hay, Whisper |
| Ritmo | Pulso y compás (librosa): cuenta atrás de 4 tiempos que acaba en la entrada de la voz; inicios de palabra cuadrados al ataque de la voz o a la semicorchea más cercana (< 80 ms) |
| Sincronización por palabra | Whisper (ventana de cada verso) + alineación forzada MMS_FA (CTC) recortada a la voz real |
| Detección de tonalidad | Krumhansl-Schmuckler sobre cromagrama (librosa) |
| Transposición sin cambiar tempo | librosa pitch shift |
| Vídeo | ffmpeg (incluido vía `imageio-ffmpeg`) + subtítulos ASS `\kf` |

La tonalidad se muestra en **notación americana** (C, C#, Db, D… y `m` para menor), p. ej. `Am → Bm (+2 st)`. Los archivos transpuestos llevan el tono en el nombre: `cancion_karaoke_Bm.mp4`.

## Instalación (Windows)
1. Instale **Python 3.10–3.12** desde python.org (marque *Add to PATH*).
2. Doble clic en `instalar.bat` (para GPU NVIDIA, edite la línea de torch indicada).
3. Doble clic en `KaraokeEasy.bat`.

Opcional: `build_exe.bat` crea `dist\KaraokeEasy\KaraokeEasy.exe` con PyInstaller.

> La primera ejecución descarga los modelos (Demucs ~80 MB, Whisper `small` ~460 MB).

## Uso
1. **Buscar…** y elija el archivo.
2. **Analizar tono** → muestra la tonalidad original.
3. Ajuste **Transponer (semitonos)**: verá el nuevo tono en vivo.
4. Elija modelo de Whisper (`medium`/`large-v3` = letra más precisa, más lento) e idioma.
5. **Crear karaoke**. Los resultados quedan en `<salida>\<canción>_karaoke\`.

### Corregir la letra
La letra correcta se obtiene de [LRCLIB](https://lrclib.net) (o se pega en el cuadro *Letra*) y se alinea con la voz usando los tiempos de Whisper. Para ajustar tiempos a mano, copie `_trabajo\letra.json` a `_trabajo\letra_manual.json`, edítelo y vuelva a pulsar *Crear karaoke*: reutiliza la separación y la letra, y solo regenera el vídeo (también sirve para sacar otras versiones de tono rápido).

### Línea de comandos
```
python cli.py "mi cancion.mp3" -o salida -s -2 -m medium -l es
```

## Instalador para usuarios finales (modelos incluidos)
GitHub Actions (`.github/workflows/windows-installer.yml`) construye en Windows un **`KaraokeEasy-Setup-x.y.z.exe`** que ya trae dentro Demucs `htdemucs`, Whisper `small` y el alineador MMS_FA: el usuario solo hace *Siguiente → Instalar*, abre el programa y procesa **sin internet ni Python**.

- Descarga: pestaña *Actions* → último run → artefacto **KaraokeEasy-Setup**. Al crear un tag `v1.0.0` se publica también como *Release*.
- Construcción local: `instalar.bat` y luego `build_exe.bat` (requiere Inno Setup 6).

## Pruebas
`python -m pytest tests` (tonalidades, transposición, tiempos karaoke, cuenta atrás, render con 2 pistas). En CI además se ejecuta el `.exe` empaquetado sin internet sobre una canción de prueba con voz sintética de Windows y se verifica que separe, transcriba y genere los archivos.

## Desde un enlace
Pegue el enlace (YouTube u otro sitio compatible con [yt-dlp](https://github.com/yt-dlp/yt-dlp)) en el campo *Archivo o enlace* y pulse **Crear karaoke**: se descarga en `<salida>\descargas\` y se procesa igual que un archivo. El artista y el título del vídeo se usan para buscar la letra. Descargue solo contenido sobre el que tenga derechos o permiso.

## Integración continua
- **Pruebas rápidas** (`tests.yml`, Linux, ~2 min): en cada push.
- **Instalador + Release** (`windows-installer.yml`, Windows, ~8–10 min): solo al cambiar el número en `VERSION` (o con un tag `v*`, o a mano desde *Actions → Run workflow*). Publica la Release `v<VERSION>` con el `Setup.exe`.

## Licencia

Software propietario. © 2026 Juan Pablo (Rixmerz). Todos los derechos reservados. Ver [LICENSE](LICENSE).
