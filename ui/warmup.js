// ---------------- Calentamiento vocal ----------------
// Piano: Salamander Grand Piano V3 (Alexander Holm, CC BY 3.0), una muestra cada 3 semitonos
// re-afinada a las notas vecinas. Todo el ejercicio se programa de una vez en el reloj de audio
// (preciso al sample) y la interfaz solo lee qué evento toca ahora.
const WU = (() => {
  const NOTE = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"];
  const SAMPLES = []; // [midi, archivo]
  for (let o = 1; o <= 6; o++) for (const [n, s] of [["C", 0], ["Ds", 3], ["Fs", 6], ["A", 9]]) SAMPLES.push([12 * (o + 1) + s, `piano/${n}${o}.mp3`]);
  SAMPLES.push([96, "piano/C7.mp3"]);
  const nm = m => NOTE[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

  const EX = [
    { id: "breath", name: "Respiración", syl: "sss", ico: "🌬️", desc: "Inhala 4 tiempos, sostén 4 y suelta el aire en «sss» durante 8. Activa el diafragma y calma los nervios.", kind: "breath" },
    { id: "trill", name: "Vibración de labios", syl: "Brrr", ico: "💋", desc: "Labios sueltos vibrando (como un motor) sobre 1‑3‑5‑3‑1. Afloja la tensión y conecta el aire con la voz.", pat: [0, 4, 7, 4, 0], beat: 0.5, last: 1.5 },
    { id: "yawn", name: "Apertura (bostezo)", syl: "Aaah", ico: "🥱", desc: "Abre la garganta como en un bostezo y baja suave desde la octava. Abre el espacio de resonancia.", pat: [12, 11, 9, 7, 5, 4, 2, 0], beat: 0.5, last: 1.5 },
    { id: "scale", name: "Escala en «A»", syl: "A", ico: "🎵", desc: "Escala de cinco notas subiendo y bajando en «A» bien abierta. Trabaja la afinación paso a paso.", pat: [0, 2, 4, 5, 7, 5, 4, 2, 0], beat: 0.5, last: 1.5 },
    { id: "arp", name: "Arpegio «Mi‑a»", syl: "Mi‑a", ico: "🎹", desc: "1‑3‑5‑8‑5‑3‑1: «Mi» brillante arriba, «a» abierta. Une los registros sin quiebres.", pat: [0, 4, 7, 12, 7, 4, 0], beat: 0.5, last: 1.5 },
    { id: "stacc", name: "Staccato «Ja»", syl: "Ja", ico: "⚡", desc: "Notas cortas y separadas con un pequeño golpe de abdomen en cada «Ja». Agilidad y apoyo.", pat: [0, 4, 7, 12, 7, 4, 0], beat: 0.5, last: 0.5, stacc: true },
  ];
  const RANGES = { low: [43, 52, "Grave"], mid: [48, 57, "Media"], high: [55, 64, "Aguda"] };

  let ctx, out, buf = {}, loading, run = null, raf = 0, sel = "scale", mic = null;
  const st = { range: "mid", bpm: 96, dir: "updown" };
  try { Object.assign(st, JSON.parse(localStorage.getItem("ke_wu") || "{}")); } catch { }
  const save = () => { try { localStorage.setItem("ke_wu", JSON.stringify(st)); } catch { } };

  function audio() {
    if (ctx) return ctx;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    // pequeña sala: reverb por convolución con un impulso de ruido que decae
    const len = ctx.sampleRate * 2.2, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    const rev = ctx.createConvolver(); rev.buffer = ir;
    const wet = ctx.createGain(); wet.gain.value = 0.22; const dry = ctx.createGain(); dry.gain.value = 0.9;
    out = ctx.createGain(); out.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
    out.connect(dry); out.connect(rev); rev.connect(wet); dry.connect(comp); wet.connect(comp); comp.connect(ctx.destination);
    return ctx;
  }
  function load() {
    if (loading) return loading; audio();
    loading = Promise.all(SAMPLES.map(async ([m, f]) => {
      try { const r = await fetch(f); buf[m] = await ctx.decodeAudioData(await r.arrayBuffer()); } catch (e) { console.warn("piano", f, e); }
    }));
    return loading;
  }
  // toca una nota en el instante t (reloj de audio); bus = ganancia del ejercicio en curso
  function note(bus, m, t, dur, vel = 0.6) {
    let best = null; for (const [s] of SAMPLES) if (buf[s] && (best == null || Math.abs(s - m) < Math.abs(best - m))) best = s;
    if (best == null) return;
    const src = ctx.createBufferSource(); src.buffer = buf[best]; src.playbackRate.value = Math.pow(2, (m - best) / 12);
    const g = ctx.createGain(); g.gain.setValueAtTime(vel, t); g.gain.setTargetAtTime(0, t + dur, dur < 0.3 ? 0.05 : 0.15);
    src.connect(g); g.connect(bus); src.start(t); src.stop(t + dur + 1.5);
  }
  const chord = (bus, root, t, dur, vel = 0.22, minor = false) => {
    for (const i of [-12, 0, minor ? 3 : 4, 7]) note(bus, root - 12 + i, t, dur, i === -12 ? vel * 1.2 : vel);
  };

  // construye la lista de eventos (para audio y para la pantalla)
  function build(ex) {
    const ev = [], B = 60 / st.bpm;
    let t = 0;
    if (ex.kind === "breath") {
      const prog = [[48, 0], [57, 1], [53, 0], [55, 0]]; // I vi IV V en Do
      for (let c = 0; c < 4; c++) {
        const [r, mi] = prog[c];
        for (const [lab, secs, hint] of [["Inhala", 4, "por la nariz, llena el abdomen"], ["Sostén", 4, "sin apretar la garganta"], ["Exhala «sss»", 8, "suelta el aire parejo, hasta el final"]]) {
          ev.push({ t, type: "phase", label: lab, hint, dur: secs, cyc: c + 1 });
          for (let k = 0; k < secs; k++) {
            const tones = [r - 12, r + (mi ? 3 : 4), r + 7, r + 12, r + 7, r + (mi ? 3 : 4)];
            ev.push({ t: t + k, type: "pn", m: tones[k % tones.length], d: 1.6, v: k % 2 ? 0.16 : 0.22 });
          }
          ev.push({ t, type: "ch", root: r, d: secs, v: 0.12, minor: mi });
          t += secs;
        }
      }
      ev.push({ t: t + 0.5, type: "end" }); return ev;
    }
    const [lo, hi] = RANGES[st.range];
    let roots = []; for (let r = lo; r <= hi; r++) roots.push(r);
    if (st.dir === "updown") roots = roots.concat(roots.slice(0, -1).reverse());
    if (st.dir === "down") roots.reverse();
    roots.forEach((r, ki) => {
      // entrada: acorde de la tonalidad + nota de partida, 2 tiempos
      ev.push({ t, type: "key", root: r, ki, total: roots.length });
      ev.push({ t, type: "ch", root: r, d: 2 * B, v: 0.24 });
      ev.push({ t, type: "pn", m: r, d: 2 * B, v: 0.5 });
      t += 2 * B;
      ex.pat.forEach((iv, i) => {
        const last = i === ex.pat.length - 1, len = (last ? ex.last : ex.beat) * B;
        const play = ex.stacc ? Math.min(0.16, len * 0.4) : len * 0.95;
        ev.push({ t, type: "n", m: r + iv, i, d: play });
        ev.push({ t, type: "pn", m: r + iv, d: play, v: ex.stacc ? 0.55 : 0.45 });
        if (i === 0 || (ex.stacc && i % 2 === 0)) ev.push({ t, type: "ch", root: r, d: ex.stacc ? 0.15 : ex.pat.length * ex.beat * B, v: 0.16 });
        t += len;
      });
      t += 0.5 * B; // respiro antes de la siguiente
    });
    ev.push({ t, type: "end" });
    return ev;
  }

  async function start() {
    stop(); const ex = EX.find(e => e.id === sel);
    $("wuStart").disabled = true; $("wuStatus").textContent = "Cargando piano…";
    await load(); if (ctx.state === "suspended") await ctx.resume();
    $("wuStart").disabled = false; $("wuStatus").textContent = "";
    const bus = ctx.createGain(); bus.connect(out);
    const ev = build(ex), t0 = ctx.currentTime + 0.25;
    for (const e of ev) {
      if (e.type === "pn") note(bus, e.m, t0 + e.t, e.d, e.v);
      if (e.type === "ch") chord(bus, e.root, t0 + e.t, e.d, e.v, e.minor);
    }
    run = { ex, ev, t0, bus, idx: 0, cur: {} };
    $("wuStart").innerHTML = `<i data-icon="square"></i> Detener`; hydrateIcons($("wuStart").parentNode);
    $("wuStage").classList.add("on"); $("wuStage").dataset.kind = ex.kind || "pat";
    tick();
  }
  function stop() {
    cancelAnimationFrame(raf);
    if (run) { const b = run.bus; b.gain.setTargetAtTime(0, ctx.currentTime, 0.08); setTimeout(() => b.disconnect(), 600); run = null; }
    if ($("wuStart")) { $("wuStart").innerHTML = `<i data-icon="play"></i> Empezar`; hydrateIcons($("wuStart").parentNode); }
    $("wuStage")?.classList.remove("on");
  }
  function tick() {
    if (!run) return;
    const now = ctx.currentTime - run.t0, c = run.cur;
    while (run.idx < run.ev.length && run.ev[run.idx].t <= now) {
      const e = run.ev[run.idx++];
      if (e.type === "end") { stop(); $("wuNote").textContent = "¡Listo!"; $("wuHint").textContent = "Buen calentamiento. Ya puedes cantar 🎤"; return; }
      if (e.type === "phase") Object.assign(c, { phase: e, pt: e.t });
      if (e.type === "key") { c.key = e; c.n = null; draw(); }
      if (e.type === "n") { c.n = e; draw(); }
    }
    if (run.ex.kind === "breath" && c.phase) {
      const p = c.phase, left = Math.max(0, Math.ceil(p.dur - (now - p.t)));
      $("wuNote").textContent = p.label; $("wuHint").textContent = `${p.hint} · ciclo ${p.cyc}/4`;
      $("wuSyl").textContent = left || "";
      const k = Math.min(1, (now - p.t) / p.dur), s = p.label === "Inhala" ? 0.55 + 0.45 * k : p.label === "Sostén" ? 1 : 1 - 0.45 * k;
      $("wuOrb").style.transform = `scale(${s})`;
    }
    if (mic) pitchView();
    raf = requestAnimationFrame(tick);
  }
  function draw() {
    const c = run.cur, ex = run.ex;
    if (c.key) $("wuHint").textContent = `Tonalidad ${NOTE[c.key.root % 12]} · ${c.key.ki + 1} de ${c.key.total}`;
    $("wuSyl").textContent = ex.syl;
    $("wuNote").textContent = c.n ? nm(c.n.m) : (c.key ? "Escucha…" : "");
    $("wuDots").innerHTML = ex.pat.map((iv, i) => `<span class="${c.n && i === c.n.i ? "on" : c.n && i < c.n.i ? "done" : ""}" style="--h:${iv}"></span>`).join("");
    keys(c.n ? c.n.m : null, c.key ? c.key.root : null);
  }
  function keys(m, root) {
    const k = $("wuKeys"); if (!k.dataset.built) {
      let h = ""; for (let i = 36; i <= 84; i++) { const b = [1, 3, 6, 8, 10].includes(i % 12); h += `<i data-m="${i}" class="${b ? "b" : "w"}"></i>`; }
      k.innerHTML = h; k.dataset.built = 1;
    }
    k.querySelectorAll("i").forEach(e => { const v = +e.dataset.m; e.classList.toggle("on", v === m); e.classList.toggle("root", v === root && v !== m); });
  }

  // ---- micrófono: muestra tu nota frente a la del ejercicio ----
  async function micToggle() {
    if (mic) { mic.stream.getTracks().forEach(t => t.stop()); mic = null; $("wuMic").classList.remove("on"); $("wuTune").hidden = true; return; }
    try {
      audio(); const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
      const an = ctx.createAnalyser(); an.fftSize = 2048; ctx.createMediaStreamSource(stream).connect(an);
      mic = { stream, an, b: new Float32Array(2048) }; $("wuMic").classList.add("on"); $("wuTune").hidden = false;
      if (!run) (function loop() { if (!mic) return; pitchView(); if (!run) requestAnimationFrame(loop); })();
    } catch { toast("No se pudo abrir el micrófono", "err"); }
  }
  function detect() { // McLeod (NSDF) simplificado
    const b = mic.b; mic.an.getFloatTimeDomainData(b);
    let rms = 0; for (const v of b) rms += v * v; if (Math.sqrt(rms / b.length) < 0.01) return null;
    const N = 1024, sr = ctx.sampleRate, nsdf = new Float32Array(N);
    for (let tau = 20; tau < N; tau++) { let ac = 0, m = 0; for (let i = 0; i < N; i++) { const x = b[i], y = b[i + tau]; ac += x * y; m += x * x + y * y; } nsdf[tau] = m ? 2 * ac / m : 0; }
    let max = 0; for (let i = 20; i < N; i++) if (nsdf[i] > max) max = nsdf[i];
    if (max < 0.6) return null;
    for (let i = 21; i < N - 1; i++) if (nsdf[i] >= 0.9 * max && nsdf[i] >= nsdf[i - 1] && nsdf[i] >= nsdf[i + 1]) {
      const a = nsdf[i - 1], c = nsdf[i + 1], d = (a - c) / (2 * (a - 2 * nsdf[i] + c) || 1);
      return 69 + 12 * Math.log2(sr / (i + d) / 440);
    }
    return null;
  }
  function pitchView() {
    const p = detect(), tgt = run?.cur?.n?.m;
    if (p == null) { $("wuYou").textContent = "—"; $("wuNeedle").style.opacity = 0.25; return; }
    $("wuYou").textContent = nm(Math.round(p)); $("wuNeedle").style.opacity = 1;
    let off = tgt != null ? p - tgt : p - Math.round(p);
    if (tgt != null) off -= 12 * Math.round(off / 12); // otra octava cuenta igual
    off = Math.max(-1, Math.min(1, off));
    $("wuNeedle").style.left = `${50 + off * 45}%`;
    $("wuTune").classList.toggle("good", Math.abs(off) < 0.3);
  }

  function render() {
    $("wuList").innerHTML = EX.map(e => `<button class="wu-ex ${e.id === sel ? "on" : ""}" data-id="${e.id}"><span class="i">${e.ico}</span><b>${e.name}</b><small>${e.syl}</small></button>`).join("");
    $("wuList").querySelectorAll("button").forEach(b => b.onclick = () => { sel = b.dataset.id; stop(); render(); });
    const ex = EX.find(e => e.id === sel);
    $("wuDesc").textContent = ex.desc;
    $("wuOpts").style.display = ex.kind === "breath" ? "none" : "";
    $("wuNote").textContent = ex.name; $("wuSyl").textContent = ex.syl; $("wuHint").textContent = "Pulsa Empezar";
    $("wuDots").innerHTML = (ex.pat || []).map(iv => `<span style="--h:${iv}"></span>`).join("");
    $("wuStage").dataset.kind = ex.kind || "pat";
    keys(null, null);
    for (const [k, v] of Object.entries({ wuRange: st.range, wuDir: st.dir })) $(k).value = v;
    $("wuBpm").value = st.bpm; $("wuBpmV").textContent = st.bpm;
  }
  function init() {
    if (init.done) return; init.done = true;
    $("wuStart").onclick = () => run ? stop() : start();
    $("wuMic").onclick = micToggle;
    $("wuRange").onchange = e => { st.range = e.target.value; save(); };
    $("wuDir").onchange = e => { st.dir = e.target.value; save(); };
    $("wuBpm").oninput = e => { st.bpm = +e.target.value; $("wuBpmV").textContent = st.bpm; save(); };
    render(); load();
  }
  return { open: init, stop, _ex: EX };
})();
