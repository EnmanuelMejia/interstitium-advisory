/* Interstitium Advisory — Noah & Genesis twin surface client (FQ-40 + FQ-37).
 * STAGED SOURCE — created 2026-12-17; not deployed. Endpoints are the staged
 * worker-proxy contract (FQ-40 ready brief): the Advisory worker proxies
 *   POST /api/twins/chat       -> flagship twin runtime (site pinned server-side)
 *   POST /api/twins/tts        -> twin voice profile (Noah: Brian / Genesis: Matilda)
 *   POST /api/twins/transcribe -> twin STT cascade
 * Same interface contract as the Plaza resident (FQ-33) — inherited, not forked.
 * Voice-chat state machine (FQ-37, one-to-one standard):
 *   idle -> listening -> thinking -> speaking, with barge-in back to listening,
 *   and "working" while a tool/artifact request executes. Each state drives the
 *   stage element's data-state, which FQ-39's MetaHuman motion set animates. */
(function () {
  "use strict";
  var TWINS = {
    noah:    { name: "Noah",    role: "AI consultant — systems & delivery" },
    genesis: { name: "Genesis", role: "AI consultant — analysis & gaps" }
  };
  var state = {
    twin: "noah",
    voiceState: "idle",        // idle|listening|thinking|speaking|working
    thread: [],                // {who:'user'|'twin', text, artifact?}
    handsFree: false,
    audio: null,
    recorder: null,
    chunks: []
  };

  var els = {};
  function $(id) { return document.getElementById(id); }
  function setVoiceState(next) {
    state.voiceState = next;
    if (els.stage) els.stage.setAttribute("data-state", next);
    if (els.stateLabel) {
      els.stateLabel.textContent =
        next === "idle" ? TWINS[state.twin].name + " is ready" :
        next === "listening" ? "Listening…" :
        next === "thinking" ? "Thinking…" :
        next === "speaking" ? "Speaking…" :
        next === "working" ? "Working on it…" : next;
    }
    if (els.mic) els.mic.setAttribute("aria-pressed", next === "listening" ? "true" : "false");
  }

  function render() {
    if (!els.log) return;
    els.log.innerHTML = "";
    state.thread.forEach(function (m) {
      var div = document.createElement("div");
      div.className = "twin-msg " + (m.who === "user" ? "user" : "twin");
      var who = document.createElement("span");
      who.className = "who";
      who.textContent = m.who === "user" ? "You" : TWINS[state.twin].name;
      div.appendChild(who);
      div.appendChild(document.createTextNode(m.text));
      if (m.artifact && m.artifact.url) {
        div.appendChild(document.createTextNode(" "));
        var a = document.createElement("a");
        a.className = "artifact-link";
        a.href = m.artifact.url;
        a.textContent = "Open: " + (m.artifact.title || "artifact");
        div.appendChild(a);
      }
      els.log.appendChild(div);
    });
    els.log.scrollTop = els.log.scrollHeight;
  }

  function post(path, body) {
    return fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) {
      if (!r.ok) throw new Error(path + " -> " + r.status);
      return r;
    });
  }

  function speak(text) {
    stopAudio();
    setVoiceState("speaking");
    return post("/api/twins/tts", { twin: state.twin, text: text })
      .then(function (r) { return r.blob(); })
      .then(function (blob) {
        var url = URL.createObjectURL(blob);
        state.audio = new Audio(url);
        state.audio.onended = function () {
          URL.revokeObjectURL(url);
          if (state.handsFree) { startListening(); } else { setVoiceState("idle"); }
        };
        return state.audio.play();
      })
      .catch(function () { setVoiceState("idle"); });
  }

  function stopAudio() {
    if (state.audio) { try { state.audio.pause(); } catch (e) {} state.audio = null; }
  }

  function send(text, opts) {
    opts = opts || {};
    if (!text) return Promise.resolve();
    state.thread.push({ who: "user", text: text });
    render();
    setVoiceState(opts.artifact ? "working" : "thinking");
    return post("/api/twins/chat", {
      twin: state.twin,
      site: "advisory",
      message: text,
      artifact: opts.artifact || null,
      history: state.thread.slice(-12)
    })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var msg = { who: "twin", text: data.reply || "" };
        if (data.artifact) msg.artifact = data.artifact;
        state.thread.push(msg);
        render();
        if (state.handsFree || opts.speak) { return speak(msg.text); }
        setVoiceState("idle");
      })
      .catch(function () {
        state.thread.push({ who: "twin", text: "I can't reach my runtime just now — please use the RFQ form and the practice will respond directly." });
        render();
        setVoiceState("idle");
      });
  }

  function startListening() {
    // Barge-in: any new listening turn stops playback immediately.
    stopAudio();
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SR) {
      var rec = new SR();
      rec.lang = "en-US";
      rec.interimResults = false;
      rec.onresult = function (ev) {
        var text = ev.results[0][0].transcript;
        setVoiceState("thinking");
        send(text, { speak: state.handsFree });
      };
      rec.onend = function () { if (state.voiceState === "listening") setVoiceState("idle"); };
      rec.onerror = function () { setVoiceState("idle"); };
      setVoiceState("listening");
      try { rec.start(); } catch (e) { setVoiceState("idle"); }
      return;
    }
    // Fallback: MediaRecorder -> /api/twins/transcribe (FQ-01 cascade pattern).
    if (!navigator.mediaDevices || !window.MediaRecorder) { setVoiceState("idle"); return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      state.chunks = [];
      state.recorder = new MediaRecorder(stream);
      state.recorder.ondataavailable = function (e) { if (e.data.size) state.chunks.push(e.data); };
      state.recorder.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        var blob = new Blob(state.chunks, { type: "audio/webm" });
        var fd = new FormData();
        fd.append("audio", blob, "utterance.webm");
        fd.append("twin", state.twin);
        setVoiceState("thinking");
        fetch("/api/twins/transcribe", { method: "POST", body: fd })
          .then(function (r) { return r.json(); })
          .then(function (d) { if (d && d.text) send(d.text, { speak: state.handsFree }); else setVoiceState("idle"); })
          .catch(function () { setVoiceState("idle"); });
      };
      setVoiceState("listening");
      state.recorder.start();
      setTimeout(function () {
        if (state.recorder && state.recorder.state === "recording") state.recorder.stop();
      }, 15000);
    }).catch(function () { setVoiceState("idle"); });
  }

  function init() {
    els.log = $("twin-log"); els.stage = $("twin-stage");
    els.stateLabel = $("twin-state-label"); els.mic = $("twin-mic");
    els.input = $("twin-input");
    document.querySelectorAll(".twin-pick button").forEach(function (b) {
      b.addEventListener("click", function () {
        document.querySelectorAll(".twin-pick button").forEach(function (x) { x.setAttribute("aria-pressed", "false"); });
        b.setAttribute("aria-pressed", "true");
        state.twin = b.getAttribute("data-twin");
        stopAudio(); setVoiceState("idle"); render();
      });
    });
    $("twin-send").addEventListener("click", function () {
      var v = els.input.value.trim(); els.input.value = ""; send(v);
    });
    els.input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("twin-send").click(); }
    });
    if (els.mic) els.mic.addEventListener("click", function () {
      if (state.voiceState === "speaking") { stopAudio(); startListening(); return; } // barge-in
      if (state.voiceState === "listening") { setVoiceState("idle"); return; }
      startListening();
    });
    var hf = $("twin-handsfree");
    if (hf) hf.addEventListener("click", function () {
      state.handsFree = !state.handsFree;
      hf.setAttribute("aria-pressed", state.handsFree ? "true" : "false");
      if (state.handsFree) startListening(); else { stopAudio(); setVoiceState("idle"); }
    });
    var art = $("twin-artifact");
    if (art) art.addEventListener("click", function () {
      var v = els.input.value.trim();
      els.input.value = "";
      send(v || "Prepare a short capability brief for my organization.", { artifact: { kind: "brief" } });
    });
    state.thread.push({ who: "twin", text: "Hello — I'm " + TWINS[state.twin].name + ", one of Interstitium Advisory's two AI consultants. Ask me about the practice's services, or tap the microphone and talk with me. When you're ready to engage, I'll point you to the RFQ and the client portal." });
    render();
    setVoiceState("idle");
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
