/* ============================================================
   Accueil : Derek et Nina, les deux voix de l'ingénieur.
   Un clic joue leur extrait avec l'effet radio de l'app (bips, passe-bande) ;
   la bouche et l'onde suivent le son réel, le texte s'allume au fil de la phrase.
   Rien n'est téléchargé avant le premier clic. Textes : clés `crew.*` (i18n.js).
   ============================================================ */
(function () {
  "use strict";

  var root = document.getElementById("crew");
  var AC = window.AudioContext || window.webkitAudioContext;
  if (!root) return;

  var line = document.getElementById("crewLine");
  var canvas = document.getElementById("crewWave");
  var g = canvas.getContext("2d");
  var buttons = Array.prototype.slice.call(root.querySelectorAll(".crew-play"));
  // Langues qui ont leurs extraits ; les autres entendent l'anglais (texte anglais affiché).
  var VOICES = ["fr", "en", "es", "de", "it", "pt", "ru", "pl", "nl"];
  var LEAD = 0.16;            // la voix part après le bip d'ouverture
  var still = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var ctx = null;
  var buffers = {};           // extraits décodés, par adresse
  var current = null;         // { who, src, analyser, t0, dur, words }
  var seq = 0;                // dernière demande : un extrait arrivé trop tard ne parle pas
  var frame = 0;

  function text(key) { return window.LMUSV.dict()["crew." + key] || ""; }
  function voiceLang() {
    var l = window.LMUSV.lang();
    return VOICES.indexOf(l) !== -1 ? l : "en";
  }

  /* ─────────────── Son ─────────────── */

  function beep(freq, at, dur) {
    var osc = ctx.createOscillator(), vol = ctx.createGain(), bp = ctx.createBiquadFilter();
    bp.type = "bandpass"; bp.frequency.value = 1800; bp.Q.value = 0.8;
    osc.type = "square"; osc.frequency.value = freq;
    osc.connect(vol); vol.connect(bp); bp.connect(ctx.destination);
    vol.gain.setValueAtTime(0, at);
    vol.gain.linearRampToValueAtTime(0.07, at + 0.006);
    vol.gain.setValueAtTime(0.07, at + dur - 0.015);
    vol.gain.linearRampToValueAtTime(0, at + dur);
    osc.start(at); osc.stop(at + dur + 0.02);
  }

  function filter(type, freq) {
    var f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq;
    return f;
  }

  function load(url) {
    if (buffers[url]) return Promise.resolve(buffers[url]);
    return fetch(url)
      .then(function (r) { return r.ok ? r.arrayBuffer() : Promise.reject(r.status); })
      .then(function (raw) {
        // Forme à rappels : les anciens Safari ne renvoient pas de promesse.
        return new Promise(function (ok, ko) { ctx.decodeAudioData(raw, ok, ko); });
      })
      .then(function (buf) { buffers[url] = buf; return buf; });
  }

  function play(who) {
    stop();
    if (!AC) return;
    var id = ++seq;
    if (!ctx) ctx = new AC();
    if (ctx.state === "suspended") ctx.resume();
    load("/assets/audio/" + voiceLang() + "-" + who + ".mp3?v=2").then(function (buf) {
      if (id !== seq) return;
      var src = ctx.createBufferSource(), analyser = ctx.createAnalyser();
      var hp = filter("highpass", 250), lp = filter("lowpass", 4200);
      src.buffer = buf;
      analyser.fftSize = 1024;
      src.connect(analyser); analyser.connect(hp); hp.connect(lp); lp.connect(ctx.destination);
      var t0 = ctx.currentTime + LEAD;
      beep(1500, ctx.currentTime + 0.02, 0.07);
      src.start(t0);
      src.onended = function () {
        if (!current || current.src !== src) return;
        beep(1700, ctx.currentTime, 0.05);
        beep(1250, ctx.currentTime + 0.08, 0.08);
        stop();
      };
      current = { who: who, src: src, analyser: analyser, t0: t0, dur: buf.duration, words: writeLine() };
      root.setAttribute("data-talking", who);
      paintButtons();
      tick();
    }).catch(function () { /* extrait illisible : rien à dire */ });
  }

  function stop() {
    seq++;
    cancelAnimationFrame(frame);
    if (current) {
      current.src.onended = null;
      try { current.src.stop(); } catch (e) { /* déjà fini */ }
      current = null;
    }
    root.removeAttribute("data-talking");
    root.classList.remove("is-open");
    line.textContent = text("idle");
    line.removeAttribute("lang");
    line.classList.remove("is-live");
    paintButtons();
    drawIdle();
  }

  /* ─────────────── Texte, bouche, onde ─────────────── */

  /** Un <span> par mot, avec la part de la phrase (en lettres) où il commence. */
  function writeLine() {
    var parts = text("line").split(" "), total = 0, seen = 0;
    parts.forEach(function (w) { total += w.length + 1; });
    line.textContent = "";
    line.lang = voiceLang();
    line.classList.add("is-live");
    return parts.map(function (w) {
      var el = document.createElement("span");
      el.textContent = w;
      line.appendChild(el);
      line.appendChild(document.createTextNode(" "));
      var at = seen / total;
      seen += w.length + 1;
      return { el: el, at: at };
    });
  }

  var wave = new Uint8Array(1024);
  var bars = [];
  var lastSwap = 0;

  function tick() {
    if (!current) return;
    var now = ctx.currentTime, share = (now - current.t0) / current.dur;
    current.analyser.getByteTimeDomainData(wave);
    var sum = 0;
    for (var i = 0; i < wave.length; i++) { var v = (wave[i] - 128) / 128; sum += v * v; }
    var level = Math.sqrt(sum / wave.length);
    // La bouche garde chaque pose au moins 70 ms : sinon elle tremble.
    var open = level > 0.07;
    if (open !== root.classList.contains("is-open") && now - lastSwap > 0.07) {
      root.classList.toggle("is-open", open);
      lastSwap = now;
    }
    current.words.forEach(function (w) { if (share >= w.at) w.el.className = "is-said"; });
    bars.push(Math.min(1, level * 4.2));
    draw();
    frame = requestAnimationFrame(tick);
  }

  var STEP = 8;               // une barre tous les 8 px
  function draw() {
    var n = Math.ceil(canvas.width / STEP), mid = canvas.height / 2;
    while (bars.length > n) bars.shift();
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = getComputedStyle(canvas).color;
    for (var i = 0; i < n; i++) {
      var v = bars[bars.length - n + i] || 0;
      var h = Math.max(3, v * canvas.height * 0.94);
      g.globalAlpha = 0.35 + 0.65 * (i / n);
      g.fillRect(i * STEP, mid - h / 2, 4, h);
    }
    g.globalAlpha = 1;
  }
  function drawIdle() { bars = []; draw(); }

  /* ─────────────── Boutons ─────────────── */

  function paintButtons() {
    buttons.forEach(function (b) {
      var on = !!current && current.who === b.dataset.crew;
      var label = text(on ? "stop" : "listen");
      b.classList.toggle("is-on", on);
      b.querySelector("span").textContent = label;
      b.setAttribute("aria-label", label + " " + b.dataset.name);
    });
  }

  function toggle(who) {
    if (current && current.who === who) stop(); else play(who);
  }

  root.querySelectorAll("[data-crew]").forEach(function (el) {
    el.addEventListener("click", function () { toggle(el.dataset.crew); });
  });
  document.addEventListener("lmusv:lang", stop);

  // Arrivée en scène quand la section apparaît.
  if (still || !("IntersectionObserver" in window)) { root.classList.add("is-in"); return; }
  var io = new IntersectionObserver(function (entries) {
    if (!entries[0].isIntersecting) return;
    root.classList.add("is-in");
    io.disconnect();
  }, { threshold: 0.25 });
  io.observe(root);
})();
