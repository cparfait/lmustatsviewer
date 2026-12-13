// Setups publiés par les pilotes depuis l'app (fiche d'un setup › Partager). Sans setup
// publié, la page annonce le partage à venir. `?tests=1` montre aussi les
// publications d'essai (apps de développement et bêtas), jamais listées sinon.
/* global t, esc, api, fmtTime, fmtNum, fmtDate, classBadge, carImg, flagImg, chrome, dataReady, filterBar, bindFilterBar, driverName */
"use strict";

const $ = (id) => document.getElementById(id);

chrome();

const params = new URLSearchParams(location.search);
const tests = params.get("tests") === "1";
const state = { car: params.get("car") || "all", track: params.get("track") || "all" };
const extra = tests ? { tests: 1 } : {};

/**
 * « Bientôt disponible » : tant qu'aucun setup n'est publié, la page présente le partage
 * de setups à venir à la place d'une liste vide. Elle bascule seule sur la liste au premier
 * setup publié (les publications d'essai de `?tests=1` ne comptent pas).
 */
function showComingSoon() {
  $("soon").hidden = false;
  $("filtersWrap").hidden = true;
  $("board").hidden = true;
}

function syncUrl() {
  const q = new URLSearchParams();
  if (state.car !== "all") q.set("car", state.car);
  if (state.track !== "all") q.set("track", state.track);
  if (tests) q.set("tests", "1");
  history.replaceState(null, "", `${location.pathname}${q.toString() ? "?" + q : ""}`);
}

// « Ouvrir dans l'app » : lien `lmustats://setup/<id>` (app 1.0.11 et plus), le setup est
// enregistré au bon endroit, nom modifiable. Seul moyen de récupérer un setup : l'API ne
// donne le contenu `.svm` qu'à une app identifiée (D-70). Le navigateur ne dit pas si
// l'app est installée : sans effet visible, la page invite à l'installer.
const APP_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="14" rx="2"/><path d="M12 8v6"/><path d="m9 11 3 3 3-3"/><path d="M8 21h8"/></svg>';
const DL_SVG ='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>';

/**
 * Les setups en tableau, au style des classements : classe, setup (version, type et notes
 * dessous), voiture, circuit, meilleur tour, tours roulés par l'auteur, auteur,
 * téléchargements, version du jeu, date, bouton. Le tableau défile en largeur sur mobile.
 */
function setupsTable(rows) {
  const head = `<thead><tr>
      <th>${esc(t("col.class"))}</th><th>${esc(t("su.colSetup"))}</th><th>${esc(t("col.car"))}</th><th>${esc(t("col.track"))}</th>
      <th class="perf sep r">${esc(t("kpi.best"))}</th><th class="perf r">${esc(t("su.colLaps"))}</th>
      <th>${esc(t("su.colAuthor"))}</th><th class="r">${esc(t("su.colDl"))}</th><th class="sep c" title="${esc(t("su.gameVer"))}">${esc(t("col.version"))}</th>
      <th class="r">${esc(t("col.date"))}</th><th class="c"></th></tr></thead>`;
  const cols = `<colgroup><col class="su-c-class"><col><col><col class="su-c-track"><col class="su-c-time"><col class="su-c-laps"><col class="su-c-who"><col class="su-c-dl"><col class="su-c-ver"><col class="su-c-date"><col class="su-c-btn"></colgroup>`;
  return `<div class="panel lb-panel su-panel"><div class="lb-scroll"><table class="lb cg-table su-table">${cols}${head}<tbody>${rows.map(row).join("")}</tbody></table></div></div>`;
}

function row(s) {
  const lapTip = [t("su.bestLap"), s.game_version ? `${t("su.gameVer")} : ${s.game_version}` : ""].filter(Boolean).join("\n");
  const dls = t(s.downloads === 1 ? "su.dl1" : "su.dls", { n: fmtNum(s.downloads) });
  const sub = [s.setup_type, s.notes ? s.notes.replace(/\s+/g, " ") : ""].filter(Boolean).join(" · ");
  const tip = [s.name, s.setup_type, s.notes, s.versions > 1 ? t("su.versions", { n: s.versions }) : ""].filter(Boolean).join("\n");
  return `<tr>
      <td>${classBadge(s.car_class)}</td>
      <td class="su-name" title="${esc(tip)}"><div class="su-ell"><b>${esc(s.name)}</b> <span class="muted">v${esc(s.version)}</span></div><div class="su-ell su-sub muted">${esc(sub)}</div></td>
      <td title="${esc(s.car_model)}"><div class="car"><span class="logo-slot">${carImg(s.car_model)}</span><span class="car-txt"><span>${esc(s.car_model)}</span></span></div></td>
      <td title="${esc(s.track)}"><span class="su-track">${flagImg(s.track)}${esc(s.track)}</span></td>
      <td class="perf sep r best-t mono" title="${esc(lapTip)}">${s.best_lap ? esc(fmtTime(s.best_lap)) : "—"}</td>
      <td class="perf r mono">${lapsLine(s) || '<span class="muted">—</span>'}</td>
      <td class="pilot" title="${esc(s.author.name || t("anon", { tag: s.author.tag }))}">${driverName(s.author, true, s.car_class)}</td>
      <td class="r mono" title="${esc(dls)}"><span class="su-dls">${DL_SVG}${esc(fmtNum(s.downloads))}</span></td>
      <td class="sep c">${s.game_version ? `<span class="ver">v${esc(s.game_version)}</span>` : '<span class="muted">—</span>'}</td>
      <td class="r muted su-date">${esc(fmtDate(String(s.created_at).slice(0, 10)))}</td>
      <td class="c su-acts"><a class="btn btn-primary btn-sm su-dl" data-app href="lmustats://setup/${esc(s.id)}" title="${esc(`${t("su.openApp")}\n${t("su.openAppTip")}`)}" aria-label="${esc(t("su.openApp"))}">${APP_SVG}</a></td>
    </tr>`;
}

/**
 * Après un clic sur « Ouvrir dans l'app » : si la page n'a pas perdu le focus au bout de
 * 2,5 s (pas d'app pour cette adresse, ou app trop ancienne : le navigateur ne dit rien),
 * invitation à installer l'app. Un faux positif (fenêtre de confirmation du
 * navigateur laissée ouverte) reste sans gravité : le message est au conditionnel.
 */
let appTimer = 0;
function watchAppLaunch() {
  const hint = $("noApp");
  hint.hidden = true;
  clearTimeout(appTimer);
  let left = false;
  const leave = () => (left = true);
  window.addEventListener("blur", leave, { once: true });
  document.addEventListener("visibilitychange", leave, { once: true });
  appTimer = setTimeout(() => {
    window.removeEventListener("blur", leave);
    document.removeEventListener("visibilitychange", leave);
    if (!left && document.hasFocus()) hint.hidden = false;
  }, 2500);
}

/**
 * Tours roulés avec ce setup chez son auteur (setup chargé reconnu en piste par l'app),
 * sous le meilleur tour ; rien pour une publication d'une app plus ancienne.
 */
function lapsLine(s) {
  if (!s.laps) return "";
  const laps = t(s.laps === 1 ? "su.lap1" : "su.laps", { n: fmtNum(s.laps) });
  const wet = s.wet_laps ? `<small class="muted">${esc(t("su.wet", { n: fmtNum(s.wet_laps) }))}</small>` : "";
  const tip = [t("su.lapsTip"), s.clean_laps != null ? t("su.clean", { n: fmtNum(s.clean_laps) }) : ""].filter(Boolean).join("\n");
  return `<span class="su-laps" title="${esc(tip)}"><span>${esc(laps)}</span>${wet}</span>`;
}

async function loadList() {
  const list = $("list");
  let r;
  try {
    r = await api("setups", { ...extra, car: state.car !== "all" ? state.car : null, track: state.track !== "all" ? state.track : null });
  } catch {
    list.innerHTML = `<p class="notice">${esc(t("offline"))}</p>`;
    return;
  }
  const rows = r?.setups ?? [];
  $("count").textContent = rows.length === 1 ? t("su.count1") : t("su.count", { n: fmtNum(rows.length) });
  list.innerHTML = rows.length
    ? setupsTable(rows)
    : `<div class="empty"><b>${esc(t("su.emptyT"))}</b>${esc(t("su.emptyD"))}</div>`;
  list.querySelectorAll("[data-app]").forEach((a) => a.addEventListener("click", watchAppLaunch));
}

(async () => {
  if (tests) $("testsOn").hidden = false;
  let facets;
  try {
    [facets] = await Promise.all([api("setups/facets", extra), dataReady]);
  } catch {
    $("list").innerHTML = `<p class="notice">${esc(t("offline"))}</p>`;
    return;
  }
  const cars = facets?.cars ?? [];
  const tracks = facets?.tracks ?? [];
  if (!tests && !cars.length) {
    showComingSoon();
    return;
  }
  if (!cars.some((c) => c.car_folder === state.car)) state.car = "all";
  if (!tracks.some((x) => x.track === state.track)) state.track = "all";
  const filters = $("filters");
  filters.innerHTML = filterBar([
    {
      key: "car",
      label: t("su.f.car"),
      value: state.car,
      options: [["all", t("su.all")], ...cars.map((c) => [c.car_folder, `${c.car_model} (${c.car_class})`])],
    },
    { key: "track", label: t("su.f.track"), value: state.track, options: [["all", t("su.allTracks")], ...tracks.map((x) => [x.track, x.track])] },
  ]);
  bindFilterBar(filters, (key, value) => {
    state[key] = value;
    syncUrl();
    void loadList();
  });
  await loadList();
})();
