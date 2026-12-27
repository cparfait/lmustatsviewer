// Livrées officielles publiées sur RaceControl. Pour en ajouter une : photo WebP
// (1104 × 402, fond transparent) dans `assets/img/liveries/` et une ligne ci-dessous.
// Ordre : catégorie, puis voitures les plus utilisées des classements.
/* global t, esc, carImg, classBadge, chrome, dataReady */
"use strict";

const LIVERIES = [
  { car: "Ferrari 499P", year: 2025, cls: "Hypercar", img: "ferrari-499p-2025", id: "6b3063193a77a02d452c49d7" },
  { car: "BMW M Hybrid V8", year: 2026, cls: "Hypercar", img: "bmw-m-hybrid-v8-2026", id: "6b3050c93a77a02d452c48c8" },
  { car: "Porsche 963", year: 2025, cls: "Hypercar", img: "porsche-963-2025", id: "6b3064e03a77a02d452c49e1" },
  { car: "Genesis GMR-001", year: 2026, cls: "Hypercar", img: "genesis-gmr-001-2026", id: "6b30cc6c3a77a02d452c4ca4" },
  { car: "Aston Martin Valkyrie", year: 2026, cls: "Hypercar", img: "aston-martin-valkyrie-2026", id: "6b30cc0b3a77a02d452c4c9e" },
  { car: "Oreca 07", year: 2025, cls: "LMP2", img: "oreca-07-2025", id: "6b3058633a77a02d452c493f" },
  { car: "Ginetta G61-LT-P325 Evo", year: 2026, cls: "LMP3", img: "ginetta-g61-evo-2026", id: "6b306d943a77a02d452c4a38" },
  { car: "Duqueine D09", year: 2026, cls: "LMP3", img: "duqueine-d09-2026", id: "6b30cb9c3a77a02d452c4c99" },
  { car: "Porsche 911 GT3 R LMGT3", year: 2026, cls: "LMGT3", img: "porsche-911-lmgt3-2026", id: "6b2fe94d89e5b1dd3a16de05" },
  { car: "BMW M4 LMGT3", year: 2025, cls: "LMGT3", img: "bmw-m4-lmgt3-2025", id: "6b30422c3a77a02d452c4764" },
  { car: "McLaren 720S LMGT3 Evo", year: 2026, cls: "LMGT3", img: "mclaren-720s-lmgt3-2026", id: "6b2ff3713a77a02d452c42db" },
  { car: "Ferrari 296 LMGT3 Evo", year: 2026, cls: "LMGT3", img: "ferrari-296-lmgt3-2026", id: "6b2fee723a77a02d452c42a9" },
  { car: "Lexus RC F LMGT3", year: 2026, cls: "LMGT3", img: "lexus-rcf-lmgt3-2026", id: "6b2ff5523a77a02d452c42f6" },
  { car: "Ferrari 488 GTE Evo", year: 2023, cls: "LMGTE", img: "ferrari-488-gte-2023", id: "6b30f21e3a77a02d452c4ebd" },
  { car: "Porsche 911 RSR-19", year: 2023, cls: "LMGTE", img: "porsche-911-rsr-19-2023", id: "6b30f2e23a77a02d452c4ec3" },
  { car: "Chevrolet Camaro ZL1", year: 2023, cls: "Innovative", img: "chevrolet-camaro-zl1-2023", id: "6b30f1543a77a02d452c4eaa" },
];
const CLASSES = [...new Set(LIVERIES.map((l) => l.cls))];

chrome();

const byId = (id) => document.getElementById(id);
let cls = CLASSES.find((c) => c === new URLSearchParams(location.search).get("class")) ?? "all";

function card(l, i) {
  return `<a class="lv-card" href="https://www.racecontrol.gg/liveries/${esc(l.id)}" target="_blank" rel="noopener noreferrer">
      <span class="lv-photo"><img src="/assets/img/liveries/${esc(l.img)}.webp?v=1" width="1104" height="402" alt="${esc(`${l.car} ${l.year}`)}"${i > 3 ? ' loading="lazy"' : ""}></span>
      <span class="lv-body">
        <span class="lv-name"><span class="logo-slot">${carImg(l.car)}</span><span>${esc(l.car)} <span class="lv-year">${esc(String(l.year))}</span></span></span>
        ${classBadge(l.cls)}
        <span class="lv-open">${esc(t("lv.open"))} ↗</span>
      </span>
    </a>`;
}

function render() {
  const rows = LIVERIES.filter((l) => cls === "all" || l.cls === cls);
  byId("count").textContent = rows.length === 1 ? t("lv.count1") : t("lv.count", { n: rows.length });
  byId("grid").innerHTML = rows.map(card).join("");
  byId("classes").querySelectorAll("button").forEach((b) => {
    const on = b.dataset.cls === cls;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
  });
}

byId("classes").setAttribute("aria-label", t("f.class"));
byId("classes").innerHTML = [["all", t("lv.all")], ...CLASSES.map((c) => [c, c])]
  .map(([v, label]) => `<button type="button" class="pill" data-cls="${esc(v)}">${esc(label)}</button>`).join("");
byId("classes").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-cls]");
  if (!b) return;
  cls = b.dataset.cls;
  const url = new URL(location.href);
  if (cls === "all") url.searchParams.delete("class");
  else url.searchParams.set("class", cls);
  history.replaceState(null, "", url);
  render();
});

void dataReady.then(render);
