# Registro de decisiones de producto

## 2026-11-23 · Modelo de venta y primer segmento
**Decisión:** ejecutable de Windows con **licencia anual por profesor**, activada contra una base de datos online. Primer segmento: **profesores de canto**. Eventos y bares, más adelante.

**Por qué profesores primero:**
- La app ya tiene lo que usan en clase: cambio de tono, bucle A-B, velocidad, puntuación de afinación y grabación.
- Usarían la app cada semana, lo que justifica pagar cada año.
- El uso es educativo y privado, con menos riesgo legal que reproducir música en público.
- A los profesores se les llega uno a uno (escuelas, redes), un ritmo que una sola persona puede sostener.

**Por qué no eventos todavía:** pagan más, pero exigen licencias de música pública, soporte en directo y equipos variados. Se revisa cuando haya 20 profesores pagando.

**Por qué licencia anual y no suscripción mensual ni venta del código:** todo corre en el PC del usuario, así que no hay costo de servidores que justifique cobrar cada mes. La licencia anual paga las actualizaciones. Vender el código no protege el negocio.

**Cómo funciona la licencia:**
- Clave de licencia activada en hasta 2 equipos.
- La app vuelve a verificarla cada 7 días y funciona sin internet durante 14 días como margen.
- Una prueba gratis de 14 días sin clave.

**Requisitos antes de cobrar:**
1. Hacer privado el repositorio.
2. Verificar la licencia del modelo de sincronía MMS y cambiarlo si es no comercial.
3. Presentar la app como "practica con tus propias canciones"; el enlace de YouTube queda como responsabilidad del usuario.
4. Cumplir la GPL de ffmpeg: publicar o enlazar el código fuente de ffmpeg.

**Cómo sabremos si funciona:** 5 entrevistas con profesores, que confirmen el problema y den una disposición a pagar, y después 10 profesores en prueba gratis. Si menos de 3 de cada 10 pasan a pagar, se revisa el segmento.

## 2026-11-23 · Segmento eventos
**Decisión:** el mismo programa tendrá una **licencia "Eventos"**, más cara, con procesamiento en lote, motor con GPU, modo fiesta y segunda pantalla. Sale después de la versión para profesores.
**Condiciones:**
- Cada cliente procesa su propia música en su equipo.
- En la versión Eventos no se promociona la descarga desde YouTube.
- Los términos de uso dejan al cliente como responsable de los derechos y de la licencia de reproducción pública (SCD, SGAE, etc.).

## 2026-11-23 · DESCARTADO: biblioteca de canciones ya procesadas
**Opciones descartadas:** subir pistas procesadas a YouTube; vender una biblioteca de canciones; regalarla junto con el programa.
**Por qué:** la pista sin voz sale de la grabación original. Repartirla, cobrando o gratis, es distribuir copias de obras protegidas, y quien las distribuye es el responsable.
**Sí se permite:** canciones de dominio público, con licencia libre, propias o autorizadas por escrito.

## 2026-11-23 · Precios iniciales (hipótesis a validar en entrevistas)
**Referencias** (precios públicos, nov-2026, varían por región):
- Moises Pro: ~USD 96/año.
- LALAL.AI Pro: ~USD 180/año.
- Sight Singing Studio: USD 99.99/año.
- KaraFun Pro (uso comercial, incluye catálogo): USD 49/mes (~USD 588/año).

**Decisión:**
| Licencia | Precio | Incluye |
|---|---|---|
| Prueba | Gratis, 14 días | Todo |
| Profesor | **USD 79/año** (fundadores: USD 49 el primer año, primeros 20) | Todo menos lote masivo y modo eventos; 2 PCs |
| Eventos | **USD 249/año** | Lote ilimitado, GPU, modo fiesta, segunda pantalla; 2 PCs |

**Por qué:**
- Profesor va por debajo de LALAL.AI y en línea con Moises o Sight Singing, pero hace más para una clase: letra sincronizada, tono, bucle y puntuación.
- Eventos cuesta menos de la mitad que KaraFun Pro porque no incluye canciones.
- El costo por cliente es casi 0, porque todo se procesa en el PC del cliente.

**Validación:**
- En las 5 entrevistas, preguntar 4 precios: caro, barato, demasiado caro, demasiado barato.
- Si la mayoría ve USD 79 como "caro", bajar a USD 59.
- Precio regional para Latinoamérica (~40 % menos): se decide tras las entrevistas.

## 2026-11-23 · Actualizaciones, telemetría y API propia
**Problema detectado:** las actualizaciones y la descarga de modelos salen hoy de las Releases de GitHub de este repo (`app.py`, `downloads.py`, `server.py`). Si el repo pasa a privado, **dejan de funcionar** para los clientes.

**Decisión:**
1. **Actualizaciones:**
   - Se crea un repo **público solo de descargas** (`Rixmerz/karaoke-easy-releases`) que contiene únicamente instaladores y modelos, sin código.
   - El CI publica allí y la app consulta ese repo. Costo 0, y la actualización automática actual se mantiene.
   - Más adelante, el canal se puede mover a la API propia para separar beta y estable, o publicar por etapas.
2. **Telemetría:**
   - Mínima y **con permiso**: una casilla en el primer arranque, desactivada si el usuario no acepta.
   - Eventos anónimos: app abierta, canción creada (duración y tiempo de proceso), sesión de práctica (minutos, uso de tono, bucle y puntuación), errores del motor.
   - Nunca se envían títulos, archivos, letras ni audio.
   - Sirve para medir la métrica principal: profesores activos con 2 o más clases por semana.
3. **API propia (más adelante):** un Cloudflare Worker con base de datos D1 (nivel gratuito) con:
   - `/v1/events` para la telemetría;
   - `/v1/update` con el manifiesto de versiones y canales;
   - `/v1/errors` para reportes de fallos.
   - Las licencias las sigue gestionando Lemon Squeezy.

**Orden:**
- (a) Repo de descargas antes de privatizar.
- (b) Telemetría y API cuando haya los primeros usuarios en prueba: sin usuarios no hay nada que medir.

## 2026-11-25 · Steam: versión para fiestas y jugadores
**Decisión:** se prepara una versión para Steam dirigida a fiestas en casa y jugadores, en paralelo con la de profesores.
**Modelo:** el usuario procesa sus propias canciones en su PC. Nosotros no distribuimos ninguna.
**Condiciones:**
- En la versión de Steam no hay descarga desde YouTube: solo se arrastran archivos propios.
- Pago único. Hipótesis: USD 15–20.
- Términos de uso: el usuario es responsable de los derechos de su música.
**Validación:**
- Ficha "Próximamente" en Steam (USD 100) con capturas y un video del modo fiesta.
- Meta: **5.000 deseados en 8 semanas**. Si se cumple, Steam pasa a ser el canal principal.
**Pendiente:** confirmar que Valve acepta programas que separan la voz; crear la cuenta de Steamworks (dueño).
**Antes del lanzamiento:** aceleración por GPU, teléfono como micrófono, varios jugadores por turnos, puntuaciones para compartir.

## 2026-11-25 · Exportar e importar canciones (.karaoke)
**Decisión:** las canciones se pueden exportar a un archivo `.karaoke` (un zip con una carpeta "Artista - Título" por canción: pistas, letra sincronizada, notas, portada y video) e importar desde él.
**Límite:** la app solo guarda y abre sus propios archivos. No tiene botones para compartir ni un catálogo online. Lo que el usuario haga con sus archivos es responsabilidad suya, según los términos de uso.

## 2026-11-25 · REAJUSTE: Steam es el canal principal, y nuevos precios
**Cambio:** reemplaza la decisión "licencia anual por profesor de canto" como canal principal.

**Por qué:**
- **Canibalización:** si Steam vende a USD 14,99 casi todo lo que la licencia Profesor vendía a USD 79/año, los profesores comprarían en Steam. Mantener los dos sería competir contra nosotros mismos.
- **Steam ya da cobros, precio por país, licencia, actualizaciones y una vitrina con público.** Somos una sola persona: cuanto menos construyamos aparte, mejor.
- **Los deseados validan sin programar nada:** la ficha "Próximamente" mide la demanda mientras se desarrolla.

**Precios nuevos:**
| Canal | Producto | Precio |
|---|---|---|
| Steam | Karaoke Easy (uso personal y en clase): todo menos lo comercial | **USD 14,99** pago único. 15 % de descuento de lanzamiento. Precio por país según la sugerencia de Valve |
| Steam (más adelante) | Expansiones: modos online (etapa "Después") | USD 4,99–9,99 cada una, solo si se cumple su condición |
| Venta directa (Lemon Squeezy) | **Licencia Eventos** (uso comercial: bares, animadores, eventos): lote ilimitado, MP4, segunda pantalla | **USD 249/año** (sin cambios) |
| Eliminado | Licencia Profesor USD 79/año | Los profesores compran en Steam |

**Consecuencias:**
- El sistema de licencias de Lemon Squeezy queda **solo para Eventos**. La versión Steam usa la cuenta de Steam.
- Profesores pasa a ser un **segmento de marketing**: comunidades de canto y videos "cómo practicar con cualquier canción". Ya no es un plan aparte.
- Para ingresos recurrentes en Steam: actualizaciones gratis que traigan reseñas, y expansiones de pago solo cuando haya demanda probada.

**Orden de trabajo:**
1. Dueño: cuenta de Steamworks y pago (empiezan los 30 días).
2. Ficha + video.
3. Versión Steam: licencia de Steam, sin YouTube, actualizaciones por Steam.
4. Teléfono como micrófono + duelo por turnos.
5. Aceleración GPU.
6. Lanzamiento.

**Meta de validación:** 5.000 deseados antes del lanzamiento. Si en 8 semanas hay menos de 1.000, se revisa todo el plan.

## 2026-11-25 · Aclaración: modo fiesta y segunda pantalla en Steam
El modo fiesta y la segunda pantalla quedan **incluidos en la versión de Steam** para uso personal: son el corazón de la fiesta en casa. La licencia Eventos se diferencia por el **uso comercial** y por el **procesamiento en lote sin límite**, no por estas funciones.

## 2026-11-25 · Precio de Steam: USD 14,99
**Decisión del dueño, aceptada por el PO.** El precio pasa de USD 19,99 a **USD 14,99**, con 10 % de descuento de lanzamiento (USD 13,49).
**Por qué está bien:**
- 14,99 es un precio estándar de Steam y está en la franja de compra por impulso de los juegos de fiesta.
- Es fácil de recomendar a un amigo.
- Deja margen para descuentos de temporada (-25 % / -40 %) sin desvalorizar el producto.
**Consecuencia:** se necesitan más ventas para la misma meta de ingresos. Las metas de validación (500 y 2.000 ventas) se mantienen porque miden demanda.
**Ingreso neto por venta:** ~USD 10,50 tras el 30 % de Steam, antes de impuestos y del precio por país.

## 2026-12-01 · Actualizaciones despachadas y letras más robustas
- Cada build de CI publica la versión como **pre-release experimental**: las apps instaladas no la ven. Para entregarla: Actions → "Despachar actualización" → versión. Solo entonces pasa a "latest" y la app ofrece instalarla.
- La app comprueba actualizaciones como máximo una vez al día (y al pulsar "Buscar actualizaciones"); se puede "Omitir esta versión".
- Letras: varias búsquedas en LRCLIB (artista+título limpios, solo título, búsqueda libre, nombre del archivo) y se elige la letra que más se parece a lo que oyó Whisper. Si ninguna se parece al menos un 30 %, se usa Whisper.

## 2026-12-01 · Puntuación más justa
- Detector de notas McLeod (autocorrelación normalizada, primer pico fuerte, interpolación): menos errores de octava y nota más precisa.
- Solo se puntúa donde hay letra; la referencia se limpia (notas de menos de 0,2 s fuera, microcortes rellenos).
- Puntaje por tiempo real (no por cuadros) y con crédito gradual (completo hasta 0,6 semitonos, nada desde 1,6). Saltos, bucle A-B y modo edición no suman.

## 2026-12-01 · Despacho automático
- Cambio: cada build correcto se publica como "latest" y se despacha solo a las apps instaladas (comprobación 1 vez al día, con "Omitir esta versión"). El workflow "Despachar actualización" queda para volver a una versión anterior a mano.

## 2026-12-01 · 2.4.0
- Editor de sincronía horizontal (ui/editor.js): forma de onda de la voz, beats, carriles de frases y palabras arrastrables con imán, bucle por frase.
- Tono sin bloqueo: PitchService en el motor; ±1 y ±2 se preparan en segundo plano cuando no se procesa nada (ajuste "pretranspose").
- "Solo voz" (tecla I), reprocesar (letra y sincronía / todo), cola persistente en cola.json que se retoma al abrir la app.

## 2.5.0 · Modo calentamiento
- Nueva vista "Calentamiento": respiración guiada (4-4-8), vibración de labios, apertura/bostezo, escala de 5 en «A», arpegio «Mi-a» y staccato «Ja». Sube por semitonos y vuelve, con voz grave/media/aguda y tempo ajustable.
- Piano real: Salamander Grand Piano V3 (CC BY 3.0, crédito visible en la vista y en `ui/piano/LEEME.txt`). Una muestra cada 3 semitonos (~4,9 MB); las vecinas se re-afinan (máx. ±1,5 semitonos, inaudible). Reverb de sala por convolución.
- Todo el ejercicio se programa de una vez en el reloj de audio: el tempo no depende de la interfaz.
- "Ver mi afinación" muestra tu nota y una aguja frente a la nota objetivo (cualquier octava vale).

## 2026-12-02 · 2.5.1 · Descargas en un repositorio público aparte
**Decisión:** instaladores, modelos, pack GPU y actualizaciones se publican en `Rixmerz/karaoke-easy-releases` (público, sin código). El código pasa a privado. El pipeline publica allí con el secreto `KARAOKE_EASY_RELEASES_TOKEN`.
**Costo:** las versiones ≤2.5.0 instaladas no verán más actualizaciones automáticas; hay que reinstalar 2.5.1 a mano una vez.

## 2026-12-02 · 2.5.2 · Componentes ocultos y un solo instalador
**Decisión:** componentes con nombres genéricos y mensajes sin nombres de tecnologías. En el repositorio de descargas solo se publica el instalador completo de la última versión; las anteriores se borran al publicar. El instalador ligero y el zip de componentes ya no se publican (el ligero sigue compilándose en CI para su prueba).

## 2026-12-03 · 2.6.0 · Sección «Grabaciones»
**Decisión:** las grabaciones siguen guardándose en `<canción>_karaoke/grabaciones/` (MP3 con fecha y hora en el nombre) y ahora llevan un `.json` con fecha, duración y puntaje. Nueva sección «Grabaciones» agrupada por canción (escuchar, mostrar en carpeta, borrar, buscar, filtrar por Hoy/Semana) y acceso «Grabaciones (n)» desde el menú de cada canción, que abre la sección filtrada. Al guardar, el aviso tiene «Ver» y lleva a la grabación resaltada.

## 2.7.0
- Grabación con cámara: botón "Cámara" en el reproductor (vista previa en espejo). Si está activa al grabar, se guarda un video .webm con la pista y la voz; en Grabaciones se reproduce como video.
- Arreglo: guardar una grabación podía quedarse cargando para siempre. ffmpeg ahora corre sin stdin (`-nostdin` + DEVNULL) y con límite de tiempo; la interfaz corta a los 4 min y siempre cierra la pantalla de carga.

## 2.7.1
- Ajustar sincronía ahora permite editar la letra: al abrir "Ajustar" se muestra la lista de versos; doble clic (o ✎) cambia el texto, ＋ añade un verso debajo (o al final), ✕ lo borra. Las palabras nuevas reparten el tiempo del verso según su largo y luego se afinan con la línea de tiempo. Ctrl+Z deshace.

## 2.8.0 — Versión Windows 7 (experimental)
- Nuevo instalador `KaraokeEasy-Win7-Setup-<versión>.exe` (solo 64 bits; en 32 bits es imposible: los modelos no existen para 32 bits y no caben en 4 GB).
- Motor con Python 3.8 (último que corre en Windows 7) y librerías fijadas en `requirements-win7.txt` (torch 2.4.1, faster-whisper 1.1.0, yt-dlp 2024.10.22).
- Sin Tauri (WebView2 no existe en Windows 7): `run.py --browser` / `karaoke_easy/browser_main.py` arranca el motor, abre la interfaz en Chrome/Firefox (`--app=` en Chrome) y muestra una ventanita Tk para reabrirla o cerrar. `ui/native.js` imita los diálogos de archivo y abrir carpeta de Tauri vía `POST api/native`, que ejecuta Tk en el hilo principal.
- Sin Deno: YouTube puede no funcionar. Sin actualización automática (`edition.is_legacy()` → `updater: false`), porque el instalador normal no corre allí.
- Código compatible con Python 3.8: `from __future__ import annotations` en todos los módulos; sin `str.removeprefix`.
- No probado en un Windows 7 real: el CI lo prueba en Windows Server con Python 3.8.

## 2.8.1
- Win7: el motor empaquetado abría el modo navegador también en la autoprueba del CI (que quedaba esperando). Ahora la autoprueba tiene prioridad y límite de 20 min.

## 2.9.0 — Afinación
- Nueva sección "Afinación" (`ui/tuner.js`): piano de 2 octavas (ratón, táctil o teclado del PC A-W-S-E-D…), con el piano Salamander más una capa sostenida para que la nota de referencia dure lo que se quiera ("mientras la mantengo", 3/5/10 s o sustain hasta detenerla). Sonidos: piano + sostenido, piano, tono puro.
- Afinador con aguja en cents, mensaje "Sube / Baja / ¡Afinado!", gráfico de los últimos 6 s de tu voz frente a la nota y anillo de progreso: hay que mantenerla dentro de la tolerancia (±35/20/10 ¢) 3-8 s para el ✓. Opción "cualquier octava" y bajar la referencia al cantar.
- Modos: Nota libre, Reto de notas (10 notas en tu rango, puntos, estrellas y récord), Intervalos (cantar la 3ª/5ª/octava sobre una base sin oírla) y Mi rango vocal (detecta tu nota más grave y aguda; los retos lo usan). Mapa de notas afinadas guardado en el equipo.

## 2.9.1 — Hotfix: micrófono atrasado por HDMI
- Botón "Salidas" en el reproductor: la canción y el micrófono pueden ir a salidas distintas (p. ej. canción a la TV por HDMI, voz a los parlantes del PC o audífonos), o no escuchar el micrófono (si ya pasa por una mesa). El micrófono va por un bus propio (`gMicOut`); para otra salida se envía a un AudioContext aparte con `setSinkId` y latencia mínima (respaldo: `<audio>.setSinkId`). Se recuerda en el equipo.
- AudioContext con `latencyHint: "interactive"` y micrófono con `latency: 0`. El retraso del HDMI lo añade la TV: se recomienda su modo Juego.

## 2.10.0 — Modo dueto
- Botón "Dueto" en el reproductor: de 2 a 6 cantantes, cada uno con nombre, color, entrada (cualquier micrófono del PC, interfaz de audio o teléfono conectado) y escucha propia (igual que los demás, no escucharse, o unos audífonos/salida concretos vía `setSinkId`).
- Cada voz tiene su detección de tono, su línea en el visor de notas (color propio, ligeramente desplazada para no taparse) y su puntuación en vivo; al final, resultado por cantante y ganador.
- Internamente cada cadena de micrófono tiene salida propia (`ch.out`) y la puntuación es por cadena (`ch.sc`, `ch.trail`); las salidas extra se comparten por dispositivo (`sinkNode`).

## 2.11.0 — Teléfono en modo audífonos (sin latencia para quien canta)
- En la página del teléfono, opción "🎧 Escuchar la canción y mi voz aquí": el teléfono reproduce la pista (la descarga del PC por `/a`, con Range) sincronizada con la posición que el PC envía cada 0,5 s y en cada play/pausa/salto, y mezcla la voz propia localmente (sin red de por medio). Volúmenes de canción y voz en el teléfono.
- El teléfono informa cada 2 s su latencia de entrada/salida y la red (`{"lat":1,"io","rtt"}`); el PC calcula L = io + rtt/2 + colchón del worklet y atrasa canción, voz guía, vídeo, letra, puntuación y micrófonos del PC exactamente L (DelayNode), así la voz del teléfono y la canción salen juntas por los parlantes. Ajuste fino ±300 ms en el panel del teléfono.
- Servidor: `Hub.set_play` / `play_msg` / `song_path` / `forward_text`; `server.send_file` compartido.

## 2.11.1 — Arreglo: el teléfono no llegaba al PC al escanear el QR
- El servidor del teléfono escucha en todas las interfaces (0.0.0.0) y no solo en la IP elegida; el diálogo ofrece las otras IPs del PC (wifi, cable…) con su QR si la principal no abre. Las IPs de adaptadores virtuales (VirtualBox, WSL/Docker) quedan al final.
- Firewall de Windows: el instalador (modo administrador) crea la regla de entrada para el motor y la borra al desinstalar; si falta, el diálogo lo avisa y el botón "Permitir conexión" la crea pidiendo permiso (UAC).
- Dueto: los teléfonos 1-4 se pueden elegir como entrada aunque aún no estén conectados; se suman solos al conectarse.

## 2.11.2
- La IP del QR se recalculaba solo al activar el teléfono: si el PC cambiaba de IP (DHCP, otro wifi) el QR quedaba viejo. Ahora se recalcula cada vez que se abre la ventana del teléfono (`Hub.refresh_ips`; el servidor ya escucha en todas las interfaces), y "Regenerar QR" reinicia el servidor con código nuevo.

## 2.11.3 — Arreglo: "Buscar actualizaciones" abría la página de GitHub
- El Release se creaba público antes de terminar de subir el instalador (~1,5 GB): durante esos minutos la app veía una versión sin instalador y abría la página de GitHub. Ahora se sube como borrador y se publica (`draft=false`, `make_latest`) recién con el instalador arriba.
- La app, si alguna vez ve una versión sin instalador, avisa "se está terminando de publicar, vuelve en unos minutos" en vez de abrir el navegador.

## 2.12.0 — Calibración acústica de la latencia del teléfono
- La estimación anterior (latencia que informa el navegador del teléfono + red) se quedaba corta: Android suele informar mucho menos que el retraso real de audio. Nuevo botón "Calibrar sincronía" (panel del Teléfono): el teléfono toca 7 pitidos de 3 kHz en instantes exactos de su copia de la canción (separación irregular), y un AudioWorklet en el PC (`ke-beep`, Goertzel por bloque, flanco de subida de la pureza a 3 kHz) marca con el reloj de audio cuándo llegan por ese micrófono. Votación: el atraso que hace coincidir más pitidos (±35 ms). Se guarda por nombre de teléfono y tiene prioridad sobre la estimación (a la que ahora se suman 80 ms).
- HTTPS se mantiene: los navegadores solo permiten el micrófono en páginas seguras; por HTTP en la red local el micrófono quedaría bloqueado. El aviso de "no es privada" se acepta una vez por teléfono.

## 2.12.1 — Arreglo: la app no aparecía al compartir ventana en Meet
- Tras una actualización automática (o al marcar "Abrir" al final del instalador) la app se abría como administrador, porque la lanzaba el instalador elevado. Chrome/Meet/Zoom no pueden ver ni capturar ventanas elevadas. Ahora ambos lanzamientos usan `runasoriginaluser`.
