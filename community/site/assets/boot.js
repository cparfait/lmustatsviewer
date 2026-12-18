// Thème et langue posés AVANT le premier rendu, sur toutes les pages (vitrine et
// classements) : pas de bascule de couleur visible au chargement. Fichier séparé :
// la CSP du site interdit les scripts en ligne.
(function () {
  "use strict";
  var root = document.documentElement;
  // JS actif : les effets d'apparition de la vitrine ne s'appliquent qu'ici, pour que le
  // contenu reste visible si les scripts ne se chargent pas.
  root.classList.add("js");
  var langs = ["fr", "en", "es", "de", "it", "pt", "pl", "ru", "nl"];
  try {
    // Thème Le Mans de l'app : clair par défaut, sombre au choix.
    // Visite ouverte depuis l'app (`?theme=`) : le thème choisi dans l'app, gardé le temps de
    // l'onglet (sessionStorage). Le bouton clair/sombre reste dans sa famille (site.js).
    // Retiré de l'adresse, pour ne pas le transmettre en partageant le lien.
    var appThemes = { light: "light", dark: "dark", contrast: "dark", "light-contrast": "light",
      graphite: "dark", ivory: "light", "lmu-dark": "dark", "lmu-light": "light" };
    var params = new URLSearchParams(location.search);
    if (params.has("theme")) {
      var qt = params.get("theme");
      if (appThemes.hasOwnProperty(qt)) sessionStorage.setItem("lmu-app-theme", qt);
      params.delete("theme");
      var qs = params.toString();
      history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
    }
    var at = sessionStorage.getItem("lmu-app-theme");
    if (!appThemes.hasOwnProperty(at)) at = localStorage.getItem("lmu-theme") === "dark" ? "lmu-dark" : "lmu-light";
    root.setAttribute("data-theme", appThemes[at]);
    root.setAttribute("data-app-theme", at);
    // Langue : ?lang= d'un lien direct (gardé le temps de l'onglet) > choix fait dans la liste
    // (mémorisé) > navigateur > anglais. Seul un vrai choix est mémorisé : sinon un lien reçu
    // en anglais figerait le site en anglais. `lmu-lang` (ancienne clé) mêlait les deux.
    localStorage.removeItem("lmu-lang");
    var q = (new URLSearchParams(location.search).get("lang") || "").toLowerCase();
    var l = langs.indexOf(q) !== -1 ? q : "";
    if (l) sessionStorage.setItem("lmu-link-lang", l);
    if (!l) {
      var stored = sessionStorage.getItem("lmu-link-lang") || localStorage.getItem("lmu-lang-choice");
      if (langs.indexOf(stored) !== -1) l = stored;
    }
    if (!l) {
      var nav = navigator.languages || [navigator.language || "en"];
      for (var i = 0; i < nav.length && !l; i++) {
        var c = String(nav[i]).slice(0, 2).toLowerCase();
        if (langs.indexOf(c) !== -1) l = c;
      }
    }
    root.lang = l || "en";
    root.setAttribute("data-lang", root.lang);
  } catch (e) {
    /* stockage indisponible : valeurs du HTML */
  }
})();
