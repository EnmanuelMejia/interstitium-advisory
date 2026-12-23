/* Interstitium Advisory — site-wide 3D sound layer (2026-12-12).
 * Design of record: sound/SOUND-DESIGN.md. Extends (does not replace) the
 * homepage hero sound in hero.js. Every sound is synthesized — no audio
 * assets. Behind a persistent toggle; DEFAULT ON per owner order
 * 2026-12-18 01:18 EST (cinematic heroes + 3D sound): playback is
 * attempted on load and completed at the first gesture wherever
 * autoplay policy requires one; a stored "off" is always respected.
 * prefers-reduced-motion suppresses hover ticks and the
 * ambient pad; fail-open throughout — any error leaves the page as-is. */
(function () {
  "use strict";
  if (window.__iaSound) return;
  window.__iaSound = true;

  var doc = document;
  var mq = window.matchMedia;
  var reduced = !!(mq && mq("(prefers-reduced-motion: reduce)").matches);
  var finePointer = !!(mq && mq("(pointer: fine)").matches);
  var STORE_KEY = "ia-sound-v1";

  var ctx = null;          // AudioContext, created lazily on first enable
  var master = null;       // master GainNode -> compressor -> destination
  var pad = null;          // { nodes:[], gain } while the ambient pad runs
  var enabled = false;
  var armed = false;       // stored "on" preference awaiting first gesture
  var btn = null;

  /* ---------- preference ---------- */
  function pref() {
    try { return window.localStorage.getItem(STORE_KEY); } catch (e) { return null; }
  }
  function savePref(v) {
    try { window.localStorage.setItem(STORE_KEY, v); } catch (e) { /* private mode: session-only */ }
  }

  /* ---------- audio graph ---------- */
  function buildContext() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0;
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 18; comp.ratio.value = 4;
    master.connect(comp); comp.connect(ctx.destination);
    return true;
  }

  function pannerFor(el) {
    var p = ctx.createPanner();
    p.panningModel = "HRTF";
    p.distanceModel = "inverse";
    p.refDistance = 1; p.maxDistance = 12; p.rolloffFactor = 0.6;
    var x = 0, y = 0.15, z = -1.3;
    try {
      if (el && el.getBoundingClientRect) {
        var r = el.getBoundingClientRect();
        var vw = window.innerWidth || 1;
        if (r.width || r.height) x = (((r.left + r.width / 2) / vw) * 2 - 1) * 0.85;
      }
    } catch (e) { /* centre */ }
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; }
    else if (p.setPosition) { p.setPosition(x, y, z); }
    p.connect(master);
    return p;
  }

  /* One synthesized voice: partials [{f, type, g}] with a shared envelope. */
  function voice(partials, opts) {
    if (!ctx || !enabled) return;
    var t = ctx.currentTime + (opts.delay || 0);
    var out = pannerFor(opts.el || null);
    partials.forEach(function (pt) {
      var o = ctx.createOscillator();
      o.type = pt.type || "sine";
      o.frequency.value = pt.f;
      var g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(pt.g * (opts.gain || 1), t + (opts.attack || 0.008));
      g.gain.exponentialRampToValueAtTime(0.0004, t + opts.dur);
      o.connect(g); g.connect(out);
      o.start(t); o.stop(t + opts.dur + 0.05);
    });
  }

  /* ---------- the sounds ---------- */
  function mark() {           // the sonic mark: rising perfect fifth A4 -> E5
    voice([{ f: 440, type: "triangle", g: 0.10 }, { f: 220, type: "sine", g: 0.05 }, { f: 880, type: "sine", g: 0.03 }],
      { dur: 0.55, attack: 0.07, gain: reduced ? 0.8 : 1 });
    voice([{ f: 659.25, type: "triangle", g: 0.10 }, { f: 1318.5, type: "sine", g: 0.025 }],
      { dur: 0.95, attack: 0.09, delay: 0.16, gain: reduced ? 0.8 : 1 });
  }
  function hoverTick(el) {
    voice([{ f: 1240, type: "sine", g: 0.045 }], { dur: 0.05, el: el });
  }
  function focusTick(el) {
    voice([{ f: 880, type: "sine", g: 0.05 }], { dur: 0.06, el: el });
  }
  function commit(el) {
    voice([{ f: 659.25, type: "triangle", g: 0.07 }, { f: 987.77, type: "sine", g: 0.04 }],
      { dur: 0.14, attack: 0.006, el: el, gain: reduced ? 0.8 : 1 });
  }
  function settle(el) {       // RFQ success: gentle descent E5 -> A4
    voice([{ f: 659.25, type: "sine", g: 0.07 }], { dur: 0.3, attack: 0.02, el: el });
    voice([{ f: 440, type: "triangle", g: 0.07 }], { dur: 0.55, attack: 0.03, delay: 0.14, el: el });
  }

  /* ---------- ambient pad ---------- */
  function startPad() {
    if (reduced || pad || !ctx) return;
    var g = ctx.createGain(); g.gain.value = 0.02;
    var filt = ctx.createBiquadFilter(); filt.type = "lowpass"; filt.frequency.value = 420; filt.Q.value = 0.4;
    var out = ctx.createPanner();
    out.panningModel = "HRTF";
    if (out.positionX) { out.positionX.value = 0; out.positionY.value = 0; out.positionZ.value = -2.4; }
    else if (out.setPosition) { out.setPosition(0, 0, -2.4); }
    filt.connect(g); g.connect(out); out.connect(master);
    var nodes = [];
    [[110, "sine", 0.5], [164.81, "sine", 0.34], [220, "triangle", 0.16]].forEach(function (spec) {
      var o = ctx.createOscillator(); o.type = spec[1]; o.frequency.value = spec[0];
      var og = ctx.createGain(); og.gain.value = spec[2];
      o.connect(og); og.connect(filt); o.start();
      nodes.push(o);
    });
    var lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    var lg = ctx.createGain(); lg.gain.value = 0.006;
    lfo.connect(lg); lg.connect(g.gain); lfo.start();
    nodes.push(lfo);
    pad = { nodes: nodes, gain: g };
  }
  function stopPad() {
    if (!pad) return;
    try {
      var t = ctx.currentTime;
      pad.gain.gain.cancelScheduledValues(t);
      pad.gain.gain.setTargetAtTime(0, t, 0.05);
      var nodes = pad.nodes;
      setTimeout(function () { nodes.forEach(function (n) { try { n.stop(); } catch (e) {} }); }, 220);
    } catch (e) { /* already gone */ }
    pad = null;
  }
  function duckPad(duck) {
    if (!pad || !ctx) return;
    pad.gain.gain.setTargetAtTime(duck ? 0.003 : 0.02, ctx.currentTime, 0.25);
  }

  /* ---------- enable / disable ---------- */
  function reflect() {
    if (!btn) return;
    btn.setAttribute("aria-pressed", enabled ? "true" : "false");
    var label = btn.querySelector("[data-sound-state]");
    if (label) label.textContent = enabled ? "Sound on" : "Sound off";
  }
  function enable(playMark) {
    try {
      if (!ctx && !buildContext()) { reflect(); return; }
      if (ctx.state === "suspended") ctx.resume();
      enabled = true; armed = false;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0.9, ctx.currentTime, 0.03);
      startPad();
      reflect();
      if (playMark) mark();
    } catch (e) { enabled = false; reflect(); }
  }
  function disable() {
    enabled = false; armed = false;
    stopPad();
    try {
      if (ctx) {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setTargetAtTime(0, ctx.currentTime, 0.015);   // instant mute
        var c = ctx;
        setTimeout(function () { if (!enabled && c.state === "running") c.suspend(); }, 140);
      }
    } catch (e) { /* fail-open */ }
    reflect();
  }

  /* ---------- toggle ---------- */
  function buildToggle() {
    btn = doc.createElement("button");
    btn.type = "button";
    btn.className = "sound-toggle";
    btn.setAttribute("aria-pressed", "false");
    btn.setAttribute("aria-label", "Site sound — 3D sound effects and ambient sound");
    btn.innerHTML = '<span class="dot" aria-hidden="true"></span><span data-sound-state>Sound off</span>';
    btn.addEventListener("click", function () {
      if (enabled) { disable(); savePref("off"); }
      else { savePref("on"); enable(true); }
    });
    doc.body.appendChild(btn);
  }

  /* ---------- interaction wiring ---------- */
  var lastHoverEl = null, lastHoverAt = 0;
  function wire() {
    if (finePointer && !reduced) {
      doc.addEventListener("mouseover", function (e) {
        if (!enabled) return;
        var el = e.target && e.target.closest ? e.target.closest("a, button, [data-sound]") : null;
        if (!el || el === btn) return;
        if (el.contains(e.relatedTarget)) return;
        var now = Date.now();
        if (el === lastHoverEl && now - lastHoverAt < 350) return;
        lastHoverEl = el; lastHoverAt = now;
        hoverTick(el);
      }, { passive: true });
    }
    doc.addEventListener("focusin", function (e) {
      if (!enabled || reduced) return;
      var el = e.target;
      if (el && el !== btn && el.closest && el.closest("a, button, input, select, textarea, [tabindex]")) focusTick(el);
    });
    doc.addEventListener("click", function (e) {
      if (!enabled) return;
      var el = e.target && e.target.closest ? e.target.closest(".button, a.cta, button[type='submit'], input[type='submit']") : null;
      if (el && el !== btn) commit(el);
    });
    doc.addEventListener("visibilitychange", function () {
      if (!ctx) return;
      if (doc.hidden) { stopPad(); }
      else if (enabled && ctx.state === "running") { startPad(); }
    });
    /* RFQ success settle: fire when the success panel becomes visible. */
    var done = doc.getElementById("rfq-done");
    if (done && "MutationObserver" in window) {
      var wasVisible = false;
      var check = function () {
        var vis = !done.hidden && done.offsetParent !== null;
        if (vis && !wasVisible && enabled) settle(done);
        wasVisible = vis;
      };
      new MutationObserver(check).observe(done, { attributes: true, attributeFilter: ["hidden", "class", "style"] });
    }
    /* Duck the pad under the homepage hero voiceover (hero.js owns it). */
    var heroBtn = doc.querySelector("[data-sound-toggle]");
    if (heroBtn && "MutationObserver" in window) {
      new MutationObserver(function () {
        duckPad(heroBtn.getAttribute("aria-pressed") === "true");
      }).observe(heroBtn, { attributes: true, attributeFilter: ["aria-pressed"] });
    }
    /* 2026-12-18 (owner order 01:18 EST): sound is ON by default —
     * arm unless the visitor stored "off", attempt enable immediately
     * (the context may start suspended under autoplay policy), and
     * complete at the first genuine gesture. The toggle remains the
     * control and its stored choice wins on every later visit. */
    if (pref() !== "off") {
      armed = true;
      var kick = function () {
        doc.removeEventListener("pointerdown", kick, true);
        doc.removeEventListener("keydown", kick, true);
        if (armed && !enabled) enable(false);
        else if (ctx && ctx.state === "suspended") ctx.resume();
      };
      doc.addEventListener("pointerdown", kick, true);
      doc.addEventListener("keydown", kick, true);
      enable(false);
    }
  }

  try {
    buildToggle();
    wire();
    reflect();
  } catch (e) { /* fail-open: page stays exactly as it was */ }
})();
