// ---------------- Afinación: piano libre + afinador + retos ----------------
// Mismo piano que el calentamiento (Salamander, CC BY 3.0) con una capa sostenida (pad suave)
// para que la nota de referencia pueda sonar todo el tiempo que se quiera.
const TU = (() => {
  const NOTE = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"];
  const nm = m => NOTE[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  const isBlack = m => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
  const SAMPLES = [];
  for (let o = 1; o <= 6; o++) for (const [n, s] of [["C", 0], ["Ds", 3], ["Fs", 6], ["A", 9]]) SAMPLES.push([12 * (o + 1) + s, `piano/${n}${o}.mp3`]);
  SAMPLES.push([96, "piano/C7.mp3"]);
  const KEYMAP = "awsedftgyhujkolp"; // teclado del PC: a=Do, w=Do#, s=Re…
  const TOL = { easy: [35, "Fácil ±35 ¢"], mid: [20, "Medio ±20 ¢"], pro: [10, "Pro ±10 ¢"] };
  const INTERVALS = [[3, "3ª menor"], [4, "3ª mayor"], [5, "4ª justa"], [7, "5ª justa"], [9, "6ª mayor"], [12, "Octava"]];
  const MODES = [
    { id: "free", ico: "🎹", name: "Nota libre", desc: "Toca una nota del piano (o del teclado del PC), déjala sonar y cántala. El afinador te dice si subir o bajar; mantenla afinada para ganar el ✓." },
    { id: "chal", ico: "🎯", name: "Reto de notas", desc: "10 notas al azar dentro de tu rango. Cada una suena, la cantas y la mantienes afinada. Puntos por precisión y rapidez." },
    { id: "int", ico: "🪜", name: "Intervalos", desc: "Suena una nota base; tú cantas el intervalo pedido encima (3ª, 5ª, octava…) sin que te lo toquen. Entrena el oído interno." },
    { id: "range", ico: "📏", name: "Mi rango vocal", desc: "Canta tu nota más grave y luego la más aguda que puedas sostener. Se guarda y los retos usan tu rango." },
  ];

  let ctx, out, buf = {}, loading, mic = null, raf = 0, mode = "free";
  const st = { lo: 48, hi: 67, oct: 3, tol: "mid", hold: 4, dur: "hold", sound: "pad", duck: true, anyOct: true, stats: {}, best: {} };
  try { Object.assign(st, JSON.parse(localStorage.getItem("ke_tu") || "{}")); } catch { }
  const save = () => { try { localStorage.setItem("ke_tu", JSON.stringify(st)); } catch { } };

  // ---------- audio ----------
  function audio() {
    if (ctx) return ctx;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const len = ctx.sampleRate * 2.4, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    const rev = ctx.createConvolver(); rev.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.25; const dry = ctx.createGain(); dry.gain.value = 0.9;
    out = ctx.createGain(); out.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
    out.connect(dry); out.connect(rev); rev.connect(wet); dry.connect(comp); wet.connect(comp); comp.connect(ctx.destination);
    return ctx;
  }
  function load() {
    if (loading) return loading; audio();
    loading = Promise.all(SAMPLES.map(async ([m, f]) => { try { buf[m] = await ctx.decodeAudioData(await (await fetch(f)).arrayBuffer()); } catch (e) { } }));
    return loading;
  }
  let voice = null; // nota de referencia sonando: {m, g, nodes, timer}
  function refStop(fast) {
    if (!voice) return; const v = voice; voice = null; clearTimeout(v.timer);
    const t = ctx.currentTime; v.g.gain.cancelScheduledValues(t); v.g.gain.setValueAtTime(v.g.gain.value, t); v.g.gain.setTargetAtTime(0, t, fast ? 0.04 : 0.25);
    setTimeout(() => { v.nodes.forEach(n => { try { n.stop(); } catch { } }); v.g.disconnect(); }, 1800);
    keysPaint();
  }
  // suena la nota m; secs = null → hasta que se llame refStop()
  async function ref(m, secs) {
    await load(); if (ctx.state === "suspended") await ctx.resume();
    refStop(true);
    const t = ctx.currentTime + 0.01, g = ctx.createGain(); g.gain.value = 1; g.connect(out);
    const nodes = [];
    if (st.sound !== "sine") { // ataque de piano
      let best = null; for (const [s] of SAMPLES) if (buf[s] && (best == null || Math.abs(s - m) < Math.abs(best - m))) best = s;
      if (best != null) {
        const src = ctx.createBufferSource(); src.buffer = buf[best]; src.playbackRate.value = Math.pow(2, (m - best) / 12);
        const pg = ctx.createGain(); pg.gain.value = 0.7; src.connect(pg); pg.connect(g); src.start(t); nodes.push(src);
      }
    }
    if (st.sound !== "piano") { // capa sostenida: dos osciladores apenas desafinados + filtro cálido
      const pad = ctx.createGain(), f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = Math.min(4000, hz(m) * 5); f.Q.value = 0.3;
      const lvl = st.sound === "sine" ? 0.32 : 0.16;
      pad.gain.setValueAtTime(0, t); pad.gain.linearRampToValueAtTime(lvl, t + (st.sound === "sine" ? 0.04 : 0.5));
      const parts = st.sound === "sine" ? [["sine", 0, 1]] : [["triangle", -4, 0.6], ["triangle", 4, 0.6], ["sine", 1200, 0.18]];
      for (const [type, det, a] of parts) {
        const o = ctx.createOscillator(), og = ctx.createGain(); o.type = type; o.frequency.value = hz(m); o.detune.value = det; og.gain.value = a;
        o.connect(og); og.connect(f); o.start(t); nodes.push(o);
      }
      f.connect(pad); pad.connect(g);
    }
    voice = { m, g, nodes };
    if (secs) voice.timer = setTimeout(() => refStop(), secs * 1000);
    keysPaint();
  }
  function ding(ok = true) {
    audio(); const t = ctx.currentTime;
    (ok ? [0, 4, 7, 12] : [0]).forEach((iv, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = "sine"; o.frequency.value = hz(84 + iv);
      g.gain.setValueAtTime(0, t + i * 0.07); g.gain.linearRampToValueAtTime(0.12, t + i * 0.07 + 0.01); g.gain.setTargetAtTime(0, t + i * 0.07 + 0.05, 0.12);
      o.connect(g); g.connect(ctx.destination); o.start(t + i * 0.07); o.stop(t + i * 0.07 + 0.8); });
  }

  // ---------- micrófono y detección (McLeod/NSDF) ----------
  async function micOn() {
    if (mic) return true;
    try {
      audio(); if (ctx.state === "suspended") await ctx.resume();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
      const an = ctx.createAnalyser(); an.fftSize = 4096; ctx.createMediaStreamSource(stream).connect(an);
      mic = { stream, an, b: new Float32Array(4096), hist: [] }; $("tuMic").classList.add("on"); $("tuMic").innerHTML = `${icon("mic", 15)} Micrófono activo`;
      loop(); return true;
    } catch { toast("No se pudo abrir el micrófono", "err"); return false; }
  }
  function micOff() {
    if (!mic) return; mic.stream.getTracks().forEach(t => t.stop()); mic = null; cancelAnimationFrame(raf);
    $("tuMic").classList.remove("on"); $("tuMic").innerHTML = `${icon("mic", 15)} Activar micrófono`;
  }
  function detect() {
    const b = mic.b; mic.an.getFloatTimeDomainData(b);
    let rms = 0; for (let i = 0; i < 2048; i++) rms += b[i] * b[i]; rms = Math.sqrt(rms / 2048);
    if (rms < 0.012) return null;
    const N = 1500, W = 2048, sr = ctx.sampleRate, nsdf = new Float32Array(N), minT = Math.floor(sr / 1400);
    for (let tau = minT; tau < N; tau++) { let ac = 0, m = 0; for (let i = 0; i < W; i++) { const x = b[i], y = b[i + tau]; ac += x * y; m += x * x + y * y; } nsdf[tau] = m ? 2 * ac / m : 0; }
    let max = 0; for (let i = minT; i < N; i++) if (nsdf[i] > max) max = nsdf[i];
    if (max < 0.65) return null;
    for (let i = minT + 1; i < N - 1; i++) if (nsdf[i] >= 0.9 * max && nsdf[i] >= nsdf[i - 1] && nsdf[i] >= nsdf[i + 1]) {
      const a = nsdf[i - 1], c = nsdf[i + 1], d = (a - c) / (2 * (a - 2 * nsdf[i] + c) || 1);
      return 69 + 12 * Math.log2(sr / (i + d) / 440);
    }
    return null;
  }

  // ---------- estado del ejercicio ----------
  // target: nota que hay que cantar (o null = afinador libre, compara con la nota más cercana)
  let target = null, lockT = 0, lastT = 0, done = false, run = null, trace = [], rangeStep = null;
  function setTarget(m, label) {
    target = m; lockT = 0; done = false; trace = [];
    $("tuTarget").textContent = m == null ? "—" : nm(m); $("tuTargetHz").textContent = m == null ? "Afinador libre: canta cualquier nota" : run && run.kind === "int" ? label : `${hz(m).toFixed(1)} Hz${label ? " · " + label : ""}`;
    $("tuStage").classList.remove("ok"); ringPaint(0); keysPaint();
  }
  function loop() {
    if (!mic) return;
    const now = performance.now() / 1000, dt = Math.min(0.1, now - (lastT || now)); lastT = now;
    const raw = detect();
    let p = null;
    if (raw != null) { mic.hist.push(raw); if (mic.hist.length > 5) mic.hist.shift(); const s = [...mic.hist].sort((a, b) => a - b); p = s[s.length >> 1]; } else mic.hist.length = 0;
    if (voice && st.duck) voice.g.gain.setTargetAtTime(p != null ? 0.3 : 1, ctx.currentTime, 0.15);
    let cents = null, ref0 = target;
    if (p != null) {
      if (ref0 == null) ref0 = Math.round(p);
      let off = p - ref0; if (st.anyOct && target != null) off -= 12 * Math.round(off / 12);
      cents = off * 100;
    }
    trace.push([now, p]); while (trace.length && trace[0][0] < now - 6) trace.shift();
    view(p, cents, ref0);
    if (rangeStep) rangeTick(p, dt);
    else if (target != null && !done) {
      const tol = TOL[st.tol][0];
      if (cents != null && Math.abs(cents) <= tol) lockT += dt; else lockT = Math.max(0, lockT - dt * 1.5);
      if (run) run.acc.push(cents == null ? null : Math.abs(cents));
      ringPaint(lockT / st.hold);
      if (lockT >= st.hold) success();
    }
    raf = requestAnimationFrame(loop);
  }
  function view(p, cents, ref0) {
    const nd = $("tuNeedle"), msg = $("tuMsg"), you = $("tuYou");
    if (p == null) { nd.style.opacity = 0.25; you.textContent = "—"; $("tuYouHz").textContent = mic ? "canta…" : ""; msg.textContent = mic ? "Te escucho cuando cantes" : ""; msg.className = "tu-msg"; drawTrace(ref0); return; }
    you.textContent = nm(Math.round(p)); $("tuYouHz").textContent = `${hz(p).toFixed(1)} Hz · ${cents >= 0 ? "+" : ""}${Math.round(cents)} ¢`;
    const c = Math.max(-50, Math.min(50, cents)), tol = TOL[st.tol][0];
    nd.style.opacity = 1; nd.style.transform = `rotate(${c * 1.6}deg)`;
    const ok = Math.abs(cents) <= tol;
    msg.className = "tu-msg " + (ok ? "ok" : cents < 0 ? "up" : "down");
    msg.innerHTML = ok ? `${icon("check", 16)} ¡Afinado! mantenla` : cents < 0 ? `${icon("arrow-up", 16)} Sube ${Math.abs(cents) > 60 ? "bastante" : "un poco"}` : `${icon("arrow-down", 16)} Baja ${Math.abs(cents) > 60 ? "bastante" : "un poco"}`;
    $("tuArc").style.setProperty("--tol", tol * 1.6 + "deg");
    drawTrace(ref0);
  }
  function drawTrace(ref0) {
    const cv = $("tuTrace"), w = cv.clientWidth, h = cv.clientHeight; if (!w) return;
    if (cv.width !== w * 2) { cv.width = w * 2; cv.height = h * 2; }
    const g = cv.getContext("2d"); g.setTransform(2, 0, 0, 2, 0, 0); g.clearRect(0, 0, w, h);
    const now = performance.now() / 1000, center = ref0 ?? (trace.find(x => x[1] != null)?.[1] ?? 60), span = 3; // ±3 semitonos
    const y = m => h / 2 - (m - center) / span * (h / 2);
    const tol = TOL[st.tol][0] / 100;
    g.fillStyle = "#2ecc8f22"; g.fillRect(0, y(center + tol), w, y(center - tol) - y(center + tol));
    g.strokeStyle = "#ffffff18"; g.lineWidth = 1;
    for (let k = -span; k <= span; k++) { g.beginPath(); g.moveTo(0, y(center + k)); g.lineTo(w, y(center + k)); g.stroke(); }
    g.fillStyle = "#ffffff55"; g.font = "11px system-ui"; g.fillText(nm(Math.round(center)), 6, y(center) - 4);
    g.lineWidth = 3; g.lineCap = "round"; g.beginPath(); let pen = false;
    for (const [t, p] of trace) {
      if (p == null) { pen = false; continue; }
      let q = p; if (st.anyOct && target != null) q = center + (p - center) - 12 * Math.round((p - center) / 12);
      const x = w - (now - t) / 6 * w, yy = Math.max(2, Math.min(h - 2, y(q)));
      g.strokeStyle = Math.abs(q - center) <= tol ? "#2ecc8f" : "#ff9a5b";
      if (!pen) { g.beginPath(); g.moveTo(x, yy); pen = true; } else { g.lineTo(x, yy); g.stroke(); g.beginPath(); g.moveTo(x, yy); }
    }
  }
  function ringPaint(k) {
    k = Math.max(0, Math.min(1, k)); $("tuRing").style.setProperty("--k", k);
    $("tuHoldTxt").textContent = done ? "✓" : k > 0 ? `${(st.hold * (1 - k)).toFixed(1)} s` : `${st.hold} s`;
  }
  function success() {
    done = true; ringPaint(1); $("tuStage").classList.add("ok"); ding(true);
    const key = String(target % 12), s = st.stats[key] || { ok: 0 }; s.ok++; st.stats[key] = s; save();
    if (run) return run.next();
    $("tuMsg").innerHTML = `${icon("check", 16)} ¡Lo lograste! Prueba otra nota`;
  }

  // ---------- modos ----------
  function pool() { const a = []; for (let m = st.lo; m <= st.hi; m++) a.push(m); return a; }
  function startChallenge(kind) {
    const notes = [], P = pool(); if (P.length < 3) return toast("Primero mide tu rango vocal", "err");
    for (let i = 0; i < 10; i++) {
      if (kind === "int") { const [iv, lab] = INTERVALS[Math.floor(Math.random() * INTERVALS.length)]; const root = P[Math.floor(Math.random() * Math.max(1, P.length - iv))]; notes.push({ m: root + iv, root, lab }); }
      else notes.push({ m: P[Math.floor(Math.random() * P.length)] });
    }
    run = { kind, notes, i: -1, t0: 0, res: [], acc: [] };
    run.next = () => {
      if (run.i >= 0) { const a = run.acc.filter(x => x != null), avg = a.length ? a.reduce((x, y) => x + y, 0) / a.length : 50;
        const secs = performance.now() / 1000 - run.t0; run.res.push({ m: run.notes[run.i].m, secs, avg, ok: done }); }
      run.i++; run.acc = [];
      if (run.i >= run.notes.length) return finish();
      const n = run.notes[run.i]; $("tuProg").textContent = `${run.i + 1} / ${run.notes.length}`;
      setTimeout(async () => {
        if (!run) return;
        if (run.kind === "int") { setTarget(n.m, `canta una ${n.lab} sobre ${nm(n.root)}`); $("tuTarget").textContent = "?"; await ref(n.root, 2.5); }
        else { setTarget(n.m, "escucha y cántala"); await ref(n.m, 3); }
        run.t0 = performance.now() / 1000;
      }, run.i ? 900 : 200);
    };
    $("tuSkip").hidden = false; $("tuStart").innerHTML = `${icon("square", 15)} Terminar`;
    run.next();
  }
  function finish() {
    const r = run; run = null; refStop(); $("tuSkip").hidden = true; $("tuProg").textContent = "";
    $("tuStart").innerHTML = `${icon("play", 15)} Empezar reto`;
    if (!r || !r.res.length) return;
    const got = r.res.filter(x => x.ok);
    const pts = Math.round(got.reduce((s, x) => s + Math.max(20, 100 - x.avg * 1.5 - Math.max(0, x.secs - st.hold) * 4), 0));
    const stars = got.length >= 9 && pts >= 700 ? 3 : got.length >= 7 ? 2 : got.length >= 4 ? 1 : 0;
    const bk = r.kind + "_" + st.tol, rec = pts > (st.best[bk] || 0); if (rec) { st.best[bk] = pts; save(); }
    const worst = r.res.filter(x => !x.ok).map(x => nm(x.m));
    modal(stars ? "¡Reto completado!" : "Reto terminado", `<div class="tu-sum"><div class="stars">${"★".repeat(stars)}${"☆".repeat(3 - stars)}</div>
      <b>${pts} puntos</b>${rec ? ` <span class="chip">${icon("award", 12)} récord</span>` : ""}<p>${got.length} de ${r.res.length} notas afinadas · tolerancia ${TOL[st.tol][1]}</p>
      ${worst.length ? `<p class="sub">Para practicar: ${worst.join(", ")}</p>` : `<p class="sub">¡Todas afinadas! Prueba una tolerancia más exigente.</p>`}</div>`, [{ label: "Cerrar" }, { label: "Otra vez", primary: true, onclick: () => startChallenge(r.kind) }]);
    setTarget(null);
  }
  // rango: 2 pasos (grave, agudo); una nota cuenta si se sostiene estable 1,2 s
  function startRange() {
    rangeStep = { step: 0, cand: null, t: 0, lo: null, hi: null };
    $("tuTarget").textContent = "Grave"; $("tuTargetHz").textContent = "Canta tu nota más GRAVE y sostenla"; $("tuStart").innerHTML = `${icon("square", 15)} Cancelar`;
  }
  function rangeTick(p, dt) {
    const r = rangeStep; if (p == null) { r.t = 0; ringPaint(0); return; }
    const m = Math.round(p);
    if (r.cand == null || Math.abs(p - r.cand) > 0.7) { r.cand = p; r.t = 0; } else r.t += dt;
    ringPaint(r.t / 1.2);
    if (r.step === 0) { if (r.lo == null || m < r.lo) { if (r.t >= 1.2) { r.lo = m; $("tuTarget").textContent = nm(m); } } }
    else if (r.hi == null || m > r.hi) { if (r.t >= 1.2) { r.hi = m; $("tuTarget").textContent = nm(m); } }
  }
  function rangeNext() {
    const r = rangeStep;
    if (r.step === 0) { if (r.lo == null) return toast("Aún no detecto una nota grave sostenida"); r.step = 1; r.cand = null; $("tuTargetHz").textContent = `Grave: ${nm(r.lo)}. Ahora tu nota más AGUDA, sostenida`; $("tuTarget").textContent = "Agudo"; ding(true); return; }
    if (r.hi == null || r.hi - r.lo < 5) return toast("Necesito una nota aguda al menos 5 semitonos sobre la grave");
    st.lo = r.lo + 1; st.hi = r.hi - 1; save(); rangeStep = null; ding(true);
    $("tuStart").innerHTML = `${icon("play", 15)} Medir de nuevo`;
    setTarget(null); render();
    modal("Tu rango vocal", `<p>Detecté de <b>${nm(r.lo)}</b> a <b>${nm(r.hi)}</b> (${r.hi - r.lo} semitonos).</p><p class="sub">Los retos usarán ${nm(st.lo)}–${nm(st.hi)}, un poquito por dentro para que sea cómodo.</p>`, [{ label: "Listo", primary: true }]);
  }

  // ---------- piano en pantalla ----------
  let held = null;
  function keysBuild() {
    const k = $("tuKeys"), lo = 12 * (st.oct + 1), hi = lo + 24;
    let h = ""; for (let m = lo; m <= hi; m++) {
      const pc = ((m - lo) % 12), kb = m - lo < 16 ? KEYMAP[m - lo] : "";
      h += `<button class="${isBlack(m) ? "b" : "w"}" data-m="${m}"><span>${!isBlack(m) ? nm(m) : ""}</span>${kb ? `<kbd>${kb.toUpperCase()}</kbd>` : ""}</button>`;
    }
    k.innerHTML = h; $("tuOctV").textContent = `${nm(lo)} – ${nm(hi)}`;
    k.querySelectorAll("button").forEach(b => {
      b.onpointerdown = e => { e.preventDefault(); b.setPointerCapture(e.pointerId); press(+b.dataset.m); };
      b.onpointerup = b.onpointercancel = () => release(+b.dataset.m);
    });
    keysPaint();
  }
  function keysPaint() {
    const k = $("tuKeys"); if (!k) return;
    k.querySelectorAll("button").forEach(e => { const v = +e.dataset.m;
      e.classList.toggle("on", !!voice && voice.m === v); e.classList.toggle("tgt", target === v && !(run && run.kind === "int"));
      e.classList.toggle("rng", v >= st.lo && v <= st.hi); });
  }
  function press(m) {
    if (run) return; held = m;
    const d = st.dur, secs = d === "hold" || d === "latch" ? null : +d;
    if (d === "latch" && voice && voice.m === m) { refStop(); return; }
    ref(m, secs); setTarget(m);
  }
  function release(m) { if (held === m && st.dur === "hold") refStop(); held = null; }

  // ---------- interfaz ----------
  function render() {
    $("tuModes").innerHTML = MODES.map(x => `<button class="wu-ex ${x.id === mode ? "on" : ""}" data-id="${x.id}"><span class="i">${x.ico}</span><b>${x.name}</b><small>${x.id === "range" ? nm(st.lo) + "–" + nm(st.hi) : x.id === "free" ? "piano + afinador" : "récord " + (st.best[x.id + "_" + st.tol] || 0)}</small></button>`).join("");
    $("tuModes").querySelectorAll("button").forEach(b => b.onclick = () => { if (run) finish(); rangeStep = null; mode = b.dataset.id; refStop(); setTarget(null); render(); });
    const M = MODES.find(x => x.id === mode); $("tuDesc").textContent = M.desc;
    $("tuStart").hidden = mode === "free"; $("tuStart").innerHTML = `${icon("play", 15)} ${mode === "range" ? "Medir mi rango" : "Empezar reto"}`;
    $("tuNext").hidden = mode !== "range";
    $("tuStage").dataset.mode = mode;
    for (const [id, v] of Object.entries({ tuTol: st.tol, tuHold: st.hold, tuDur: st.dur, tuSound: st.sound })) $(id).value = v;
    $("tuDuck").checked = st.duck; $("tuOctAny").checked = st.anyOct;
    // mapa de notas logradas
    $("tuStats").innerHTML = NOTE.map((n, i) => { const c = (st.stats[i] || {}).ok || 0; return `<span title="${n}: ${c} veces afinada" style="--a:${Math.min(1, c / 10)}">${n}</span>`; }).join("");
    keysBuild();
  }
  function onKey(e) {
    if (!$("v-tuner").classList.contains("on") || e.repeat || ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) return;
    const i = KEYMAP.indexOf(e.key.toLowerCase());
    if (i >= 0) { e.preventDefault(); if (e.type === "keydown") press(12 * (st.oct + 1) + i); else release(12 * (st.oct + 1) + i); }
    if (e.type === "keydown" && e.key === " ") { e.preventDefault(); if (voice) refStop(); else if (target != null) ref(target, null); }
  }
  function init() {
    if (init.done) { render(); return; } init.done = true;
    $("tuMic").onclick = () => mic ? micOff() : micOn();
    $("tuOctDn").onclick = () => { st.oct = Math.max(1, st.oct - 1); save(); keysBuild(); };
    $("tuOctUp").onclick = () => { st.oct = Math.min(5, st.oct + 1); save(); keysBuild(); };
    $("tuReplay").onclick = () => { const m = run?.kind === "int" ? run.notes[run.i]?.root : target; if (m != null) ref(m, st.dur === "hold" || st.dur === "latch" ? 3 : +st.dur); };
    $("tuStop").onclick = () => refStop();
    $("tuTol").onchange = e => { st.tol = e.target.value; save(); render(); };
    $("tuHold").onchange = e => { st.hold = +e.target.value; save(); ringPaint(0); };
    $("tuDur").onchange = e => { st.dur = e.target.value; save(); };
    $("tuSound").onchange = e => { st.sound = e.target.value; save(); };
    $("tuDuck").onchange = e => { st.duck = e.target.checked; save(); };
    $("tuOctAny").onchange = e => { st.anyOct = e.target.checked; save(); };
    $("tuStart").onclick = async () => {
      if (run || rangeStep) { if (run) finish(); else { rangeStep = null; render(); setTarget(null); } return; }
      if (!(await micOn())) return;
      if (mode === "range") startRange(); else startChallenge(mode === "int" ? "int" : "chal");
    };
    $("tuNext").onclick = () => rangeStep ? rangeNext() : null;
    $("tuSkip").onclick = () => run && run.next();
    document.addEventListener("keydown", onKey); document.addEventListener("keyup", onKey);
    render(); load(); setTarget(null);
  }
  function leave() { if (run) { run = null; $("tuSkip").hidden = true; } rangeStep = null; refStop(true); micOff(); }
  return { open: init, stop: leave };
})();
