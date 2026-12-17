/* Interstitium Advisory — hero depth, reveal, and sound.
 * Pattern follows the flagship's il-hero-depth system (stratified layers,
 * pointer/scroll parallax, lerped rAF that settles to a stop) rebuilt for
 * this site's layer classes. Sound follows the flagship hero pattern:
 * an ElevenLabs voiceover + ambient bed behind an explicit toggle,
 * routed through an HRTF spatial stage. Fail-open throughout:
 * reduced motion, missing elements, or any error leaves the page as-is. */
(function () {
  "use strict";
  var doc = document;
  var mq = window.matchMedia;
  var reduced = !!(mq && mq("(prefers-reduced-motion: reduce)").matches);
  var finePointer = !!(mq && mq("(pointer: fine)").matches);

  /* ---------- reveal on scroll ---------- */
  try {
    var revealEls = doc.querySelectorAll(".reveal");
    if (revealEls.length && "IntersectionObserver" in window && !reduced) {
      var rio = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) { e.target.classList.add("in"); rio.unobserve(e.target); }
        });
      }, { rootMargin: "60px" });
      revealEls.forEach(function (el) { rio.observe(el); });
    } else {
      revealEls.forEach(function (el) { el.classList.add("in"); });
    }
  } catch (e) { /* fail-open */ }

  /* ---------- hero depth ---------- */
  try {
    var hero = doc.querySelector(".hero");
    if (hero && !reduced) {
      var layers = [];
      hero.querySelectorAll("[data-depth]").forEach(function (el) {
        layers.push({
          el: el,
          f: parseFloat(el.getAttribute("data-depth")) || 0,
          z: parseFloat(el.getAttribute("data-z")) || 0
        });
      });
      var stage = hero.querySelector(".hero-stage");
      var copy = hero.querySelector(".hero-copy");
      var st = { mx: 0, my: 0, tx: 0, ty: 0, py: 0, tpy: 0, visible: false, running: false };

      function computeScroll() {
        var r = hero.getBoundingClientRect();
        var vh = window.innerHeight || 800;
        var prog = (r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2);
        if (prog > 1) prog = 1; else if (prog < -1) prog = -1;
        st.tpy = prog;
      }
      function frame() {
        computeScroll();
        st.mx += (st.tx - st.mx) * 0.07;
        st.my += (st.ty - st.my) * 0.07;
        st.py += (st.tpy - st.py) * 0.1;
        layers.forEach(function (L) {
          L.el.style.transform =
            "translate3d(" + (st.mx * L.f * 22).toFixed(2) + "px," +
            (st.my * L.f * 16 + st.py * L.f * -26).toFixed(2) + "px," + L.z + "px)";
        });
        if (copy) copy.style.transform = "translate3d(" + (st.mx * -7).toFixed(2) + "px," + (st.py * -10).toFixed(2) + "px,46px)";
        if (stage) stage.style.transform = "rotateY(" + (st.mx * 3.2).toFixed(3) + "deg) rotateX(" + (-st.my * 2.4).toFixed(3) + "deg)";
        var d = Math.max(Math.abs(st.tx - st.mx), Math.abs(st.ty - st.my), Math.abs(st.tpy - st.py));
        if (d > 0.0008) { requestAnimationFrame(frame); } else { st.running = false; }
      }
      function wake() { if (!st.running) { st.running = true; requestAnimationFrame(frame); } }

      if (finePointer) {
        hero.addEventListener("pointermove", function (e) {
          var r = hero.getBoundingClientRect();
          if (!r.width || !r.height) return;
          st.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
          st.ty = ((e.clientY - r.top) / r.height) * 2 - 1;
          wake();
        });
        hero.addEventListener("pointerleave", function () { st.tx = 0; st.ty = 0; wake(); });
      }
      if ("IntersectionObserver" in window) {
        new IntersectionObserver(function (entries) {
          entries.forEach(function (e) { st.visible = e.isIntersecting; });
          wake();
        }, { rootMargin: "80px" }).observe(hero);
      } else { st.visible = true; }
      window.addEventListener("scroll", wake, { passive: true });
      window.addEventListener("resize", wake);
      wake();
    }
  } catch (e) { /* fail-open */ }

  /* ---------- hero sound (ElevenLabs VO + bed, HRTF stage) ---------- */
  try {
    var btn = doc.querySelector("[data-sound-toggle]");
    var voice = doc.getElementById("hero-voice");
    var bed = doc.getElementById("hero-bed");
    if (btn && voice) {
      var ctx = null, wired = false, on = false;
      function wire() {
        if (wired) return;
        wired = true;
        try {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return;
          ctx = new AC();
          var vs = ctx.createMediaElementSource(voice);
          var panner = null;
          if (ctx.createPanner) {
            panner = ctx.createPanner();
            panner.panningModel = "HRTF";
            panner.distanceModel = "inverse";
            if (panner.positionX) {
              panner.positionX.value = 0; panner.positionY.value = 0.4; panner.positionZ.value = -1.4;
            } else if (panner.setPosition) { panner.setPosition(0, 0.4, -1.4); }
          }
          var vg = ctx.createGain(); vg.gain.value = 1;
          if (panner) { vs.connect(panner); panner.connect(vg); } else { vs.connect(vg); }
          vg.connect(ctx.destination);
          if (bed) {
            var bs = ctx.createMediaElementSource(bed);
            var bg = ctx.createGain(); bg.gain.value = 0.14;
            bs.connect(bg); bg.connect(ctx.destination);
          }
        } catch (e) { ctx = null; }
      }
      btn.addEventListener("click", function () {
        wire();
        if (ctx && ctx.state === "suspended") ctx.resume();
        if (!on) {
          voice.currentTime = 0;
          voice.play();
          if (bed) { bed.play(); }
          on = true;
        } else {
          voice.pause();
          if (bed) bed.pause();
          on = false;
        }
        btn.setAttribute("aria-pressed", on ? "true" : "false");
        var label = btn.querySelector("[data-sound-label]");
        if (label) label.textContent = on ? "Sound on — the practice, in twenty seconds" : "Sound off — hear the practice in twenty seconds";
      });
      voice.addEventListener("ended", function () {
        if (bed) bed.pause();
        on = false;
        btn.setAttribute("aria-pressed", "false");
        var label = btn.querySelector("[data-sound-label]");
        if (label) label.textContent = "Sound off — hear the practice in twenty seconds";
      });
    }
  } catch (e) { /* fail-open */ }

  /* ---------- reduced motion: hold the film on its poster ---------- */
  try {
    if (reduced) {
      doc.querySelectorAll("video").forEach(function (v) { v.removeAttribute("autoplay"); v.pause(); });
    }
  } catch (e) { /* fail-open */ }
})();
