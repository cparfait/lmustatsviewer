/*
 * Accueil : « Meilleurs temps », lus en direct sur l'API des classements.
 * Pour chaque famille (Hypercar, LMP2, LMP3, GT3), le combo le plus roulé dont le
 * meilleur pilote est nommé (pas un anonyme), avec son chrono. Puis les chiffres de la
 * communauté. Sans réponse de l'API, le bloc se réduit à son titre et à son lien.
 * Utilise les aides de ../site.js (api, fmtTime, fmtNum, esc, countryFlag, classKey).
 */
(function () {
  "use strict";

  var FAMILIES = [
    ["hyper", "Hypercar"],
    ["lmp2", "LMP2"],
    ["lmp3", "LMP3"],
    ["gt3", "LMGT3"]
  ];

  function comboUrl(c) {
    var q = new URLSearchParams();
    q.set("track", c.track);
    if (c.track_course) q.set("course", c.track_course);
    q.set("class", c.car_class);
    return "/combo.html?" + q.toString();
  }

  function pick(combos, fam) {
    var best = null;
    combos.forEach(function (c) {
      if (classKey(c.car_class) !== fam || !c.best || !c.best_driver || !c.best_driver.name) return;
      if (!best || (c.drivers || 0) > (best.drivers || 0)) best = c;
    });
    return best;
  }

  function row(fam, label, c) {
    var trk = c.track_course && c.track_course !== c.track ? c.track + " · " + c.track_course : c.track;
    var d = c.best_driver;
    return '<a class="acc-row k-' + fam + '" href="' + esc(comboUrl(c)) + '">' +
      '<div class="acc-cls">' + esc(label) + "</div>" +
      '<div class="acc-trk">' + esc(trk) + "</div>" +
      '<div class="acc-time">' + esc(fmtTime(c.best)) + "</div>" +
      '<div class="acc-who">' + countryFlag(d.country) + "<span>" + esc(d.name) + "</span></div>" +
      '<div class="acc-car">' + esc(c.best_car || "") + "</div>" +
      "</a>";
  }

  function setStat(id, n) {
    var el = document.getElementById(id);
    if (el && n != null) el.textContent = fmtNum(n);
  }

  function run() {
    var box = document.getElementById("accTiming");
    var rows = document.getElementById("accRows");
    if (!box || !rows || typeof api !== "function") return;

    Promise.all([api("combos"), api("stats").catch(function () { return null; })])
      .then(function (res) {
        var combos = (res[0] && res[0].combos) || [];
        var html = FAMILIES.map(function (f) {
          var c = pick(combos, f[0]);
          return c ? row(f[0], f[1], c) : "";
        }).join("");
        if (!html) throw new Error("empty");
        rows.innerHTML = html;
        var s = res[1] || {};
        setStat("accDrivers", s.drivers);
        setStat("accSessions", s.sessions);
        setStat("accLayouts", s.layouts);
        setStat("accBoards", combos.length || null);
        box.classList.remove("is-empty");
      })
      .catch(function () { box.classList.add("is-empty"); });
  }

  document.addEventListener("DOMContentLoaded", run);
})();
