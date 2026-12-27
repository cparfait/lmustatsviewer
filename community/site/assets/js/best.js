/*
 * Accueil : « Meilleurs temps », lus en direct sur l'API des classements.
 * Une case par classement, les familles à tour de rôle : le plus roulé de chacune, puis le
 * deuxième, etc. (meilleur pilote nommé, circuits du jeu seulement). Les flèches font
 * défiler les cases. Puis les chiffres de la communauté. Sans réponse de l'API, le bloc se réduit à son titre et à son lien.
 * Utilise les aides de ../site.js (api, fmtTime, fmtNum, esc, countryFlag, classKey,
 * classLabel, dataReady, isModTrack).
 */
(function () {
  "use strict";

  var FAMILIES = ["hyper", "lmp2", "lmp3", "gt3", "gte", "innov"];
  var ROUNDS = 6; // cases par famille, au plus

  function comboUrl(c) {
    var q = new URLSearchParams();
    q.set("track", c.track);
    if (c.track_course) q.set("course", c.track_course);
    q.set("class", c.car_class);
    return "/combo.html?" + q.toString();
  }

  /** Classements d'une famille, du plus roulé au moins roulé. */
  function ranked(combos, fam) {
    return combos.filter(function (c) {
      return classKey(c.car_class) === fam && c.best && c.best_driver && c.best_driver.name &&
        !isModTrack(c.track) && !isModTrack(c.track_course);
    }).sort(function (a, b) { return (b.drivers || 0) - (a.drivers || 0); });
  }

  function row(fam, c) {
    var trk = c.track_course && c.track_course !== c.track ? c.track + " · " + c.track_course : c.track;
    var d = c.best_driver;
    return '<a class="acc-row k-' + fam + '" href="' + esc(comboUrl(c)) + '">' +
      '<div class="acc-cls">' + esc(classLabel(c.car_class)) + "</div>" +
      '<div class="acc-trk">' + esc(trk) + "</div>" +
      '<div class="acc-time">' + esc(fmtTime(c.best)) + "</div>" +
      '<div class="acc-who">' + countryFlag(d.country) + "<span>" + esc(d.name) + "</span></div>" +
      '<div class="acc-car">' + esc(c.best_car || "") + "</div>" +
      "</a>";
  }

  /** Flèches : une page de cases à la fois, éteintes en bout de course. */
  function bindArrows(rows) {
    var prev = document.getElementById("accPrev");
    var next = document.getElementById("accNext");
    if (!prev || !next) return;
    var sync = function () {
      prev.disabled = rows.scrollLeft < 2;
      next.disabled = rows.scrollLeft + rows.clientWidth > rows.scrollWidth - 2;
    };
    var go = function (dir) {
      var calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      rows.scrollBy({ left: dir * rows.clientWidth, behavior: calm ? "auto" : "smooth" });
    };
    prev.addEventListener("click", function () { go(-1); });
    next.addEventListener("click", function () { go(1); });
    rows.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    sync();
  }

  function setStat(id, n) {
    var el = document.getElementById(id);
    if (el && n != null) el.textContent = fmtNum(n);
  }

  function run() {
    var box = document.getElementById("accTiming");
    var rows = document.getElementById("accRows");
    if (!box || !rows || typeof api !== "function") return;

    Promise.all([api("combos"), api("stats").catch(function () { return null; }), dataReady])
      .then(function (res) {
        var combos = (res[0] && res[0].combos) || [];
        var html = "";
        var lists = FAMILIES.map(function (f) { return ranked(combos, f); });
        for (var i = 0; i < ROUNDS; i++) {
          lists.forEach(function (l, k) { if (l[i]) html += row(FAMILIES[k], l[i]); });
        }
        if (!html) throw new Error("empty");
        rows.innerHTML = html;
        var s = res[1] || {};
        setStat("accDrivers", s.drivers);
        setStat("accSessions", s.sessions);
        setStat("accLayouts", s.layouts);
        setStat("accBoards", combos.length || null);
        box.classList.remove("is-empty");
        bindArrows(rows);
      })
      .catch(function () { box.classList.add("is-empty"); });
  }

  document.addEventListener("DOMContentLoaded", run);
})();
