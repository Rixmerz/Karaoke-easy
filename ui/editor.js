/* Editor de sincronía: línea de tiempo horizontal (forma de onda de la voz, beats, frases y palabras).
   Usa del reproductor: lines, song, inst, seekTo, play, toggle, isPlaying, snapshot, undo, drawMarks,
   buildList, updEditCur, curLine, broadcastSong, editMode. Guarda igual que antes (api save con {lines}). */
const TL = (() => {
  const cv = $("tl"), inp = $("eWord");
  const RULER = 16, PH_H = 26, WD_H = 30, GAP = 4;          // alturas de carriles (px)
  let t0 = 0, pps = 80;                                      // vista: inicio (s) y píxeles por segundo
  let peaks = null, onsets = [], loadedFor = null;
  const PEAK_RATE = 100;
  let drag = null, hover = null, sel = -1, loop = null, follow = true, raf = 0;

  // ---------- forma de onda de la voz separada ----------
  async function loadWave() {
    if (!song || loadedFor === song.id) return;
    const id = song.id; loadedFor = id; peaks = null; onsets = [];
    try {
      const buf = await (await fetch(media(id, "voz.m4a"))).arrayBuffer();
      const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const ab = await new AC(1, 44100, 44100).decodeAudioData(buf);
      if (!song || song.id !== id) return;
      const ch = ab.getChannelData(0), hop = Math.round(ab.sampleRate / PEAK_RATE), n = Math.floor(ch.length / hop);
      const p = new Float32Array(n);
      for (let i = 0; i < n; i++) { let m = 0; const o = i * hop; for (let k = 0; k < hop; k += 2) { const v = Math.abs(ch[o + k]); if (v > m) m = v; } p[i] = m; }
      let mx = 0; for (const v of p) if (v > mx) mx = v;
      if (mx > 0) for (let i = 0; i < n; i++) p[i] /= mx;
      peaks = p; onsets = findOnsets(p);
    } catch (e) { peaks = null; loadedFor = null; }
  }
  // inicios de voz: la energía sube claramente respecto de los 150 ms anteriores
  function findOnsets(p) {
    const out = [], Wn = 15; let last = -99, acc = 0;
    for (let i = 0; i < p.length; i++) {
      if (i >= Wn) {
        const m = acc / Wn;
        if (p[i] > 0.12 && p[i] > m * 2.2 + 0.03 && i - last > 15) { out.push(i / PEAK_RATE); last = i; }
        acc -= p[i - Wn];
      }
      acc += p[i];
    }
    return out;
  }

  // ---------- geometría ----------
  const W = () => cv.clientWidth, H = () => cv.clientHeight;
  const X = t => (t - t0) * pps, T = x => t0 + x / pps;
  function lanes() { const h = H(), wd = h - WD_H - 2, ph = wd - GAP - PH_H; return { wave: [RULER, ph - GAP - RULER], ph: [ph, PH_H], wd: [wd, WD_H] }; }
  const dur = () => inst.duration || song?.duration || 1;
  const lineSpan = l => [l[0].s, Math.max(l[l.length - 1].e, l[l.length - 1].s + 0.05)];
  function clampView() { const vis = W() / pps; t0 = Math.max(-0.5, Math.min(t0, dur() - vis + 0.5)); }

  // ---------- dibujo ----------
  function rr(g, x, y, w, h, r) { r = Math.max(0, Math.min(r, w / 2, h / 2)); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function draw() {
    if (!editMode || !song) return;
    const dpr = devicePixelRatio || 1, w = W(), h = H();
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const L = lanes(), te = T(w), acc = getComputedStyle($("player")).getPropertyValue("--sung").trim() || "#33ddff";
    // regla
    const step = pps > 120 ? 1 : pps > 40 ? 2 : pps > 15 ? 5 : 10;
    g.fillStyle = "#ffffff99"; g.font = "10px system-ui,sans-serif"; g.textBaseline = "top";
    for (let s = Math.ceil(t0 / step) * step; s < te; s += step) { const x = X(s); g.fillRect(x, 0, 1, 5); g.fillText(fmt(s), x + 3, 3); }
    // beats
    const beats = song.beats || [];
    if (beats.length && pps > 12) { g.fillStyle = "#ffffff16"; for (const b of beats) { if (b < t0 - 1) continue; if (b > te) break; g.fillRect(X(b), RULER, 1, h - RULER); } }
    // forma de onda
    const [wy, wh] = L.wave, mid = wy + wh / 2;
    if (peaks) {
      g.fillStyle = "#ffffff55";
      for (let x = 0; x < w; x++) {
        const a = Math.max(0, Math.floor(T(x) * PEAK_RATE)), b = Math.min(peaks.length, Math.ceil(T(x + 1) * PEAK_RATE));
        let m = 0; for (let i = a; i < b; i++) if (peaks[i] > m) m = peaks[i];
        const hh = Math.max(1, m * wh * 0.95); g.fillRect(x, mid - hh / 2, 1, hh);
      }
      if (pps > 30) { g.fillStyle = acc; g.globalAlpha = .6; for (const o of onsets) { if (o < t0) continue; if (o > te) break; g.fillRect(X(o) - 1, wy + wh - 5, 2, 5); } g.globalAlpha = 1; }
    } else { g.fillStyle = "#ffffff77"; g.font = "12px system-ui,sans-serif"; g.fillText("Cargando la forma de onda de la voz…", 8, wy + 4); }
    // bucle
    if (loop) { g.fillStyle = acc; g.globalAlpha = .13; g.fillRect(X(loop[0]), RULER, (loop[1] - loop[0]) * pps, h - RULER); g.globalAlpha = 1; }
    // frases y palabras
    const [py, phh] = L.ph, [yy, wdh] = L.wd;
    g.textBaseline = "middle"; g.font = "12px system-ui,sans-serif";
    lines.forEach((l, i) => {
      const [s, e] = lineSpan(l); if (e < t0 || s > te) return;
      const x = X(s), ww = Math.max(3, (e - s) * pps), on = i === sel, hv = hover && hover.kind === "line" && hover.i === i;
      g.fillStyle = on ? acc : hv ? "#ffffff44" : "#ffffff26"; rr(g, x, py, ww, phh, 5); g.fill();
      g.save(); g.beginPath(); g.rect(x + 4, py, Math.max(0, ww - 8), phh); g.clip();
      g.fillStyle = on ? "#000" : "#fff"; g.fillText(`${i + 1}. ${l.map(q => q.w).join(" ")}`, x + 6, py + phh / 2); g.restore();
      l.forEach((q, j) => {
        const qx = X(q.s), qw = Math.max(2, (Math.max(q.e, q.s + 0.05) - q.s) * pps), hw = hover && hover.kind === "word" && hover.i === i && hover.j === j;
        g.fillStyle = hw ? acc : "#ffffff30"; if (on && !hw) { g.fillStyle = acc; g.globalAlpha = .55; }
        rr(g, qx, yy, qw - 1, wdh, 4); g.fill(); g.globalAlpha = 1;
        if (qw > 14) { g.save(); g.beginPath(); g.rect(qx + 2, yy, qw - 4, wdh); g.clip(); g.fillStyle = hw ? "#000" : "#fff"; g.fillText(q.w, qx + 3, yy + wdh / 2); g.restore(); }
      });
    });
    // cursor de reproducción y guía del imán
    g.fillStyle = "#ff5a7a"; g.fillRect(X(inst.currentTime) - 1, 0, 2, h);
    if (drag && drag.snapAt != null) { g.fillStyle = "#ffe066"; g.fillRect(X(drag.snapAt) - 1, RULER, 2, h - RULER); }
  }

  // ---------- bucle y seguimiento ----------
  function loopTick() {
    raf = requestAnimationFrame(loopTick);
    if (!editMode) return;
    const t = inst.currentTime;
    if (loop && isPlaying() && (t >= loop[1] || t < loop[0] - 1)) seekTo(loop[0]);
    if (follow && !drag && isPlaying()) { const vis = W() / pps; if (t > t0 + vis * 0.85 || t < t0) { t0 = t - vis * 0.15; clampView(); } }
    draw();
    const pl = isPlaying(); if (pl !== loopTick.pl) { loopTick.pl = pl; $("ePlay").innerHTML = icon(pl ? "pause" : "play", 14); }
  }
  function setLoop(i) {
    if (i < 0 || !lines[i]) { loop = null; $("eLoop").classList.remove("on"); return; }
    const [s, e] = lineSpan(lines[i]); loop = [Math.max(0, s - 0.5), e + 0.3]; $("eLoop").classList.add("on");
  }

  // ---------- hit-test ----------
  function hit(x, y) {
    const L = lanes(), t = T(x), edge = 6 / pps;
    const inPh = y >= L.ph[0] && y <= L.ph[0] + L.ph[1], inWd = y >= L.wd[0] && y <= L.wd[0] + L.wd[1];
    if (inWd) for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      for (let j = 0; j < l.length; j++) {
        const q = l[j], e = Math.max(q.e, q.s + 0.05), wide = (e - q.s) * pps > 16;
        if (t < q.s - edge || t > e + edge) continue;
        if (wide && Math.abs(t - q.s) <= edge) return { kind: "word", i, j, part: "l" };
        if (Math.abs(t - e) <= edge && (wide || t > e)) return { kind: "word", i, j, part: "r" };
        if (t >= q.s && t <= e) return { kind: "word", i, j, part: "m" };
      }
    }
    if (inPh) for (let i = 0; i < lines.length; i++) {
      const [s, e] = lineSpan(lines[i]); if (t < s - edge || t > e + edge) continue;
      const wide = (e - s) * pps > 24;
      return { kind: "line", i, part: wide && Math.abs(t - s) <= edge ? "l" : wide && Math.abs(t - e) <= edge ? "r" : "m" };
    }
    return { kind: y < RULER + 2 ? "ruler" : "bg" };
  }

  // ---------- imán: pulsos (beats) e inicios de voz ----------
  function nearest(arr, t, lim) {
    let lo = 0, hi = arr.length - 1; if (hi < 0) return null;
    while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < t) lo = m + 1; else hi = m; }
    let best = null, bd = lim; for (const k of [lo - 1, lo]) { const v = arr[k]; if (v != null && Math.abs(v - t) < bd) { bd = Math.abs(v - t); best = v; } }
    return best == null ? null : [best, bd];
  }
  function snap(t, alt) {
    if (alt || !$("eSnap").checked) return { t, at: null };
    const lim = 8 / pps, a = nearest(onsets, t, lim), b = nearest(song.beats || [], t, lim);
    const best = a && b ? (a[1] <= b[1] ? a : b) : a || b;
    return best ? { t: best[0], at: best[0] } : { t, at: null };
  }

  // ---------- arrastre ----------
  const R3 = v => Math.round(v * 1000) / 1000;
  function bounds(i) { const prev = lines[i - 1], next = lines[i + 1]; return [prev ? prev[0].s + 0.05 : 0, next ? next[0].s - 0.02 : dur()]; }
  function apply(ev, x) {
    const dt = (x - drag.x0) / pps, h = drag.h, alt = ev.altKey, base = drag.base;
    let snapAt = null;
    if (h.kind === "line") {
      const src = base[h.i], [s, e] = lineSpan(src), [lo, hi] = bounds(h.i);
      if (h.part === "m") {
        const sn = snap(s + dt, alt); snapAt = sn.at;
        const ns = Math.max(lo, Math.min(sn.t, hi)), d = ns - s;
        lines[h.i] = src.map(q => ({ ...q, s: R3(q.s + d), e: R3(q.e + d) }));
      } else { // estirar o encoger la frase: las palabras se reparten en proporción
        let ns = s, ne = e;
        const sn = snap((h.part === "l" ? s : e) + dt, alt); snapAt = sn.at;
        if (h.part === "l") ns = Math.max(lo, Math.min(sn.t, e - 0.2)); else ne = Math.max(s + 0.2, sn.t);
        const k = (ne - ns) / (e - s);
        lines[h.i] = src.map(q => ({ ...q, s: R3(ns + (q.s - s) * k), e: R3(ns + (q.e - s) * k) }));
      }
    } else {
      const src = base[h.i], q = src[h.j], pq = src[h.j - 1], nq = src[h.j + 1], [blo, bhi] = bounds(h.i);
      const lo = pq ? pq.s + 0.03 : blo, hi = nq ? nq.s - 0.03 : bhi, len = Math.max(q.e, q.s + 0.05) - q.s;
      let ns = q.s, ne = q.e;
      if (h.part === "m") { const sn = snap(q.s + dt, alt); snapAt = sn.at; ns = Math.max(lo, Math.min(sn.t, hi)); ne = ns + len; }
      else if (h.part === "l") { const sn = snap(q.s + dt, alt); snapAt = sn.at; ns = Math.max(lo, Math.min(sn.t, q.e - 0.05)); }
      else { const sn = snap(q.e + dt, alt); snapAt = sn.at; ne = Math.max(q.s + 0.05, Math.min(sn.t, nq ? nq.s : bhi)); }
      const nl = src.map(w => ({ ...w })); nl[h.j].s = R3(ns); nl[h.j].e = R3(ne);
      if (pq && nl[h.j - 1].e > ns) nl[h.j - 1].e = R3(Math.max(nl[h.j - 1].s + 0.05, ns));
      if (nq && ne > nq.s && h.part !== "r") nl[h.j].e = R3(Math.max(ns + 0.05, nq.s));
      lines[h.i] = nl;
    }
    drag.snapAt = snapAt;
  }
  const pos = ev => { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
  cv.addEventListener("pointerdown", ev => {
    if (ev.button !== 0 || !song) return;
    inp.style.display = "none";
    const [x, y] = pos(ev), h = hit(x, y);
    try { cv.setPointerCapture(ev.pointerId); } catch (e) {}
    drag = { h, x0: x, moved: false, snapAt: null, pan: h.kind === "bg" || h.kind === "ruler" ? t0 : null };
  });
  cv.addEventListener("pointermove", ev => {
    const [x, y] = pos(ev);
    if (!drag) {
      const h = hit(x, y); hover = h.kind === "word" || h.kind === "line" ? h : null;
      cv.style.cursor = hover ? (hover.part === "m" ? "grab" : "ew-resize") : "default";
      const q = hover?.kind === "word" ? lines[hover.i][hover.j] : null, l = hover?.kind === "line" ? lineSpan(lines[hover.i]) : null;
      $("eHover").textContent = q ? `«${q.w}»  ${q.s.toFixed(2)} – ${q.e.toFixed(2)} s` : l ? `Verso ${hover.i + 1}: ${l[0].toFixed(2)} – ${l[1].toFixed(2)} s` : `${Math.max(0, T(x)).toFixed(2)} s`;
      return;
    }
    if (!drag.moved && Math.abs(x - drag.x0) < 3) return;
    if (!drag.moved) {
      drag.moved = true;
      if (drag.pan == null) { snapshot(); drag.base = JSON.parse(undo[undo.length - 1]); }
    }
    if (drag.pan != null) { t0 = drag.pan - (x - drag.x0) / pps; clampView(); follow = false; return; }
    cv.style.cursor = drag.h.part === "m" ? "grabbing" : "ew-resize";
    apply(ev, x);
  });
  function endDrag() {
    if (!drag) return; const d = drag; drag = null;
    if (!d.moved) { // clic sin arrastrar
      const h = d.h;
      if (h.kind === "line") { sel = h.i; setLoop(h.i); follow = true; seekTo(loop[0]); if (!isPlaying()) play(); }
      else if (h.kind === "word") { sel = h.i; seekTo(Math.max(0, lines[h.i][h.j].s - 0.3)); }
      else { seekTo(Math.max(0, T(d.x0))); follow = true; }
      updEditCur(); return;
    }
    if (d.pan == null) { sel = d.h.i; if (loop) setLoop(sel); drawMarks(); buildList(); updEditCur(); setTimeout(broadcastSong, 0); }
  }
  cv.addEventListener("pointerup", endDrag); cv.addEventListener("pointercancel", endDrag);
  cv.addEventListener("pointerleave", () => { if (!drag) hover = null; });

  // doble clic en una palabra: corregir el texto
  cv.addEventListener("dblclick", ev => {
    const [x, y] = pos(ev), h = hit(x, y); if (h.kind !== "word") return;
    const q = lines[h.i][h.j], L = lanes();
    inp.value = q.w; inp.style.left = Math.max(0, Math.min(X(q.s), W() - 120)) + "px"; inp.style.top = (L.wd[0] - 2) + "px";
    inp.style.width = Math.max(110, (q.e - q.s) * pps) + "px"; inp.style.display = "block"; inp.focus(); inp.select();
    inp.onkeydown = e => {
      e.stopPropagation();
      if (e.key === "Enter") { const v = inp.value.trim(); if (v && v !== q.w) { snapshot(); lines[h.i][h.j].w = v; buildList(); updEditCur(); setTimeout(broadcastSong, 0); } inp.style.display = "none"; }
      else if (e.key === "Escape") inp.style.display = "none";
    };
    inp.onblur = () => { inp.style.display = "none"; };
  });

  // rueda = desplazar; Ctrl/⌘ + rueda = zoom alrededor del ratón
  cv.addEventListener("wheel", ev => {
    ev.preventDefault(); const [x] = pos(ev);
    if (ev.ctrlKey || ev.metaKey) zoomAt(x, ev.deltaY < 0 ? 1.25 : 0.8);
    else { t0 += (Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY) / pps; clampView(); follow = false; }
  }, { passive: false });
  function zoomAt(x, f) { const t = T(x); pps = Math.max(8, Math.min(600, pps * f)); t0 = t - x / pps; clampView(); }
  $("eZoomIn").onclick = () => zoomAt(W() / 2, 1.4);
  $("eZoomOut").onclick = () => zoomAt(W() / 2, 1 / 1.4);
  $("ePlay").onclick = () => { follow = true; toggle(); };
  $("eLoop").onclick = () => {
    if (loop) return setLoop(-1);
    const i = sel >= 0 ? sel : Math.max(0, curLine(inst.currentTime + 0.3)); sel = i; setLoop(i); seekTo(loop[0]); if (!isPlaying()) play();
  };

  function onOpen(on) {
    cancelAnimationFrame(raf); inp.style.display = "none"; loopTick.pl = null;
    if (!on) { loop = null; $("eLoop").classList.remove("on"); return; }
    fitPanel();
    sel = Math.max(0, curLine(inst.currentTime + 0.3)); follow = true;
    requestAnimationFrame(() => { pps = Math.max(30, Math.min(160, (W() || 960) / 12)); t0 = Math.max(0, inst.currentTime - 2); clampView(); });
    loadWave(); raf = requestAnimationFrame(loopTick);
  }
  // el panel se apoya justo encima de la barra de controles (su alto varía con el ancho de la ventana)
  function fitPanel() { const pb = $("pbar"); if (pb) $("edit").style.bottom = Math.max(0, pb.offsetHeight - 8) + "px"; }
  addEventListener("resize", () => { if (editMode) { fitPanel(); draw(); } });
  return { onOpen, draw, state: () => ({ t0, pps, sel, loop, hasWave: !!peaks, onsets: onsets.length }) };
})();
