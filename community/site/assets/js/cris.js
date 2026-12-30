// Tableau de bord de l'administrateur (/cris). Lecture seule : les chiffres viennent de
// /api/v1/cris/dashboard, après connexion Steam. Les noms de pilotes sont des données
// envoyées par les joueurs : ils ne passent JAMAIS par innerHTML (tout est créé nœud par nœud).
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  root.lang = "fr";
  const nf = new Intl.NumberFormat("fr-FR");
  const fmt = (n) => nf.format(n);
  const plural = (n, one, many) => `${fmt(n)} ${n < 2 ? one : many}`;
  const joueurs = (n) => plural(n, "joueur", "joueurs");

  /** Élément HTML : attributs, puis enfants (texte ou nœuds). */
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    set(e, attrs);
    e.append(...kids.flat().filter((k) => k != null && k !== false));
    return e;
  }
  function set(e, attrs) {
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "style") e.style.cssText = v;
      else e.setAttribute(k, v === true ? "" : v);
    }
  }
  const SVG = "http://www.w3.org/2000/svg";
  function s(tag, attrs, text) {
    const e = document.createElementNS(SVG, tag);
    set(e, attrs);
    if (text != null) e.textContent = text;
    return e;
  }

  // ── Info-bulle ─────────────────────────────────────────────────────────────
  const tip = $("tip");
  /** rows : [couleur | null, nom, valeur]. */
  function showTip(x, y, title, rows) {
    tip.replaceChildren(h("b", {}, title), ...rows.map(([color, name, value]) =>
      h("div", {}, h("span", {}, color ? h("i", { style: `background:${color}` }) : null, name), h("strong", {}, value))));
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    const left = x + 16 + r.width > innerWidth - 8 ? x - r.width - 16 : x + 16;
    tip.style.left = `${Math.max(8, left)}px`;
    tip.style.top = `${Math.min(innerHeight - r.height - 8, Math.max(8, y - r.height / 2))}px`;
  }
  const hideTip = () => { tip.hidden = true; };
  addEventListener("scroll", hideTip, { passive: true });

  // ── Dates et versions ──────────────────────────────────────────────────────
  const date = (iso) => new Date(`${iso}T12:00:00`);
  const dfmt = (o) => new Intl.DateTimeFormat("fr-FR", o);
  const dShort = dfmt({ day: "numeric", month: "short" });
  const dLong = dfmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const dFull = dfmt({ day: "numeric", month: "long", year: "numeric" });
  const mShort = dfmt({ month: "short", year: "2-digit" });
  const mLong = dfmt({ month: "long", year: "numeric" });
  const dTable = dfmt({ day: "2-digit", month: "2-digit", year: "numeric" });
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const UNITS = {
    day: { label: "Jour", axis: (d) => dShort.format(d), title: (d) => cap(dLong.format(d)), now: "en cours" },
    week: { label: "Semaine", axis: (d) => dShort.format(d), title: (d) => `Semaine du ${dFull.format(d)}`, now: "en cours" },
    month: { label: "Mois", axis: (d) => mShort.format(d), title: (d) => cap(mLong.format(d)), now: "en cours" },
    year: { label: "Année", axis: (d) => String(d.getFullYear()), title: (d) => `Année ${d.getFullYear()}`, now: "en cours" },
  };
  /** Ordre des versions : 1.0.9 < 1.0.10 < 1.2.0-beta.1 < 1.2.0. */
  function cmpVersion(a, b) {
    const parse = (v) => { const [n, pre] = v.split(/-(.*)/); return [n.split(".").map(Number), pre]; };
    const [x, px] = parse(a), [y, py] = parse(b);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
    if (!px || !py) return (px ? 0 : 1) - (py ? 0 : 1);
    return px.localeCompare(py, "fr", { numeric: true });
  }

  // ── Graphique dans le temps ────────────────────────────────────────────────
  /** Graduations rondes de 0 à au moins `max`. */
  function ticks(max) {
    const raw = Math.max(1, max) / 4;
    const p = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((v) => v >= raw && Number.isInteger(v)) || Math.max(1, Math.ceil(raw));
    const out = [0];
    while (out[out.length - 1] < max || out.length < 2) out.push(out[out.length - 1] + step);
    return out;
  }
  const compact = (n) => (n >= 10000 ? `${nf.format(Math.round(n / 100) / 10)} k` : fmt(n));
  const redraws = new WeakMap();
  const ro = new ResizeObserver((entries) => {
    for (const e of entries) {
      const r = redraws.get(e.target);
      const w = Math.round(e.contentRect.width);
      if (r && w && w !== r.w) { r.w = w; r.draw(w); }
    }
  });
  const colTop = (x, y, w, hgt) => {
    const r = Math.min(4, w / 2, hgt);
    return `M${x} ${y + hgt}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + hgt}Z`;
  };

  /**
   * data : [{ label, title, values: [n…], partial }] ; series : [{ name, color }].
   * `line` : aire et courbe (une seule série) au lieu des colonnes. `total` : nom du total.
   */
  function chart({ data, series, total, line, height = 230, label }) {
    const box = h("div", { class: "adm-plot" });
    const sum = (d) => d.values.reduce((a, b) => a + b, 0);
    let sel = -1;
    function draw(W) {
      const ys = ticks(Math.max(...data.map(sum), 0));
      const maxY = ys[ys.length - 1];
      const L = 12 + Math.max(...ys.map((t) => compact(t).length)) * 7, R = line ? 14 : 4, T = 20, B = 24;
      const iw = W - L - R, ih = height - T - B;
      const band = iw / data.length;
      const bw = Math.max(1, Math.min(24, band - (band > 5 ? Math.max(2, band * 0.28) : 1)));
      const Y = (v) => T + ih - (v / maxY) * ih;
      const X = (i) => L + band * (i + 0.5);
      const svg = s("svg", { viewBox: `0 0 ${W} ${height}`, height, role: "img", tabindex: 0, "aria-label": `${label}. Flèches gauche et droite pour lire les valeurs.` });
      for (const t of ys) {
        svg.append(s("line", { x1: L, x2: W - R, y1: Y(t), y2: Y(t), class: t ? "adm-grid" : "adm-axis" }));
        svg.append(s("text", { x: L - 8, y: Y(t) + 4, "text-anchor": "end" }, compact(t)));
      }
      const every = Math.max(1, Math.ceil(64 / band));
      data.forEach((d, i) => {
        // Compté depuis la droite : la période en cours porte toujours son étiquette.
        if ((data.length - 1 - i) % every) return;
        const x = X(i);
        const anchor = x + 26 > W ? "end" : "middle";
        svg.append(s("text", { x: anchor === "end" ? W - 1 : x, y: height - 7, "text-anchor": anchor }, d.label));
      });
      const hover = s("rect", { y: T, height: ih, width: band, class: "adm-hover", visibility: "hidden" });
      svg.append(hover);
      let dot = null;
      if (line) {
        const pts = data.map((d, i) => `${X(i)} ${Y(sum(d))}`).join("L");
        svg.append(s("path", { d: `M${X(0)} ${Y(0)}L${pts}L${X(data.length - 1)} ${Y(0)}Z`, style: `fill:${series[0].color}`, opacity: 0.1 }));
        svg.append(s("path", { d: `M${pts}`, style: `fill:none;stroke:${series[0].color}`, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
        dot = s("circle", { r: 4.5, style: `fill:${series[0].color};stroke:var(--surface)`, "stroke-width": 2 });
        svg.append(dot);
      } else {
        data.forEach((d, i) => {
          const g = s("g", { opacity: d.partial ? 0.6 : 1 });
          let acc = 0;
          const lastK = d.values.reduce((m, v, k) => (v > 0 ? k : m), -1);
          d.values.forEach((v, k) => {
            if (v <= 0) return;
            const y0 = Y(acc), y1 = Y(acc + v);
            // 2 px de fond entre deux segments empilés (jamais sous le premier).
            const gap = acc > 0 && y0 - y1 > 3 ? 2 : 0;
            acc += v;
            const hh = Math.max(1, y0 - y1 - gap), x = X(i) - bw / 2;
            g.append(k === lastK ? s("path", { d: colTop(x, y1, bw, hh), style: `fill:${series[k].color}` })
              : s("rect", { x, y: y1, width: bw, height: hh, style: `fill:${series[k].color}` }));
          });
          // Colonne pâle : fond opaque dessous, sinon la grille se voit à travers.
          if (d.partial && acc) svg.append(s("path", { d: colTop(X(i) - bw / 2, Y(acc), bw, Y(0) - Y(acc)), style: "fill:var(--surface)" }));
          svg.append(g);
        });
      }
      // Deux valeurs écrites : le maximum et la dernière période.
      const last = data.length - 1;
      const top = data.reduce((m, d, i) => (sum(d) > sum(data[m]) ? i : m), 0);
      const marks = line ? [last] : Math.abs(X(top) - X(last)) < 44 ? [top] : [top, last];
      for (const i of marks) {
        if (!sum(data[i])) continue;
        const edge = line || X(i) > W - 24;
        svg.append(s("text", { x: edge ? Math.min(X(i) + 8, W - 2) : X(i), y: Y(sum(data[i])) - 8, "text-anchor": edge ? "end" : "middle", class: "val" }, compact(sum(data[i]))));
      }
      const pick = (i, cx, cy) => {
        sel = i;
        const d = data[i];
        hover.setAttribute("x", L + band * i);
        hover.setAttribute("visibility", "visible");
        if (dot) { dot.setAttribute("cx", X(i)); dot.setAttribute("cy", Y(sum(d))); }
        // De haut en bas comme dans la colonne ; versions absentes de la période omises.
        const rows = series.map((x, k) => [x.color, x.name, fmt(d.values[k])]).filter((_, k) => series.length < 3 || d.values[k] > 0).reverse();
        if (total) rows.push([null, total, fmt(sum(d))]);
        showTip(cx, cy, d.title, rows);
      };
      const rest = () => {
        hover.setAttribute("visibility", "hidden");
        if (dot) { dot.setAttribute("cx", X(last)); dot.setAttribute("cy", Y(sum(data[last]))); }
        hideTip();
      };
      rest();
      svg.addEventListener("pointermove", (e) => {
        const r = svg.getBoundingClientRect();
        const i = Math.floor(((e.clientX - r.left) * (W / r.width) - L) / band);
        if (i < 0 || i >= data.length) rest();
        else pick(i, e.clientX, e.clientY);
      });
      svg.addEventListener("pointerleave", rest);
      svg.addEventListener("blur", rest);
      svg.addEventListener("keydown", (e) => {
        if (e.key === "Escape") return rest();
        const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!step) return;
        e.preventDefault();
        const i = sel < 0 ? last : Math.min(last, Math.max(0, sel + step));
        const r = svg.getBoundingClientRect();
        pick(i, r.left + X(i) * (r.width / W), r.top + height / 2);
      });
      box.replaceChildren(svg);
    }
    redraws.set(box, { w: 0, draw });
    ro.observe(box);
    const more = series.length > 1;
    const figures = h("details", {}, h("summary", {}, "Voir les chiffres"),
      h("div", { class: "adm-mini", tabindex: 0 }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "Période"), series.map((x) => h("th", { class: "n" }, x.name)), more && h("th", { class: "n" }, total || "Total"))),
        h("tbody", {}, [...data].reverse().map((d) => h("tr", {}, h("td", {}, d.title), d.values.map((v) => h("td", { class: "n" }, fmt(v))), more && h("td", { class: "n" }, fmt(sum(d)))))))));
    const legend = more ? h("div", { class: "adm-legend" }, series.map((x) => h("span", {}, h("i", { style: `background:${x.color}` }), x.name))) : null;
    return [legend, h("div", { class: "adm-body" }, box), figures];
  }

  const card = (title, note, ...body) => h("section", { class: "adm-card" }, h("h3", {}, title), note && h("p", {}, note), ...body);

  /** Barres horizontales : [{ name, value, color, flag, tip: [[couleur, nom, valeur]…], go }]. `go` : action au clic. */
  function hbars(rows) {
    if (!rows.length) return h("p", { class: "adm-muted adm-body" }, "Aucune donnée sur cette période.");
    const max = Math.max(...rows.map((r) => r.value), 1);
    return h("div", { class: "adm-hbars adm-body" }, rows.flatMap((r) => {
      const ev = {
        onpointermove: (e) => showTip(e.clientX, e.clientY, r.name, r.tip || [[null, "Joueurs", fmt(r.value)]]),
        onpointerleave: hideTip,
        onclick: r.go && (() => { hideTip(); r.go(); }),
      };
      const go = r.go ? " go" : "";
      return [
        h(r.go ? "button" : "span", { class: `lab${go}`, type: r.go && "button", "aria-label": r.go && `${r.name} : afficher ${joueurs(r.value)}`, ...ev }, r.flag || null, h("span", {}, r.name)),
        h("span", { class: `track${go}`, ...ev }, r.value > 0 && h("span", { class: "fill", style: `width:${(r.value / max) * 100}%${r.color ? `;background:${r.color}` : ""}` })),
        h("span", { class: "num" }, fmt(r.value)),
      ];
    }));
  }

  function flag(code) {
    if (!code || !/^[A-Za-z]{2,3}$/.test(code)) return null;
    const img = h("img", { class: "adm-flag", src: `/cflags/${code.toLowerCase() === "uk" ? "gb" : code.toLowerCase()}.svg`, alt: "", loading: "lazy" });
    img.addEventListener("error", () => img.remove());
    return img;
  }
  function country(code) {
    if (!code) return "Non renseigné";
    try { return new Intl.DisplayNames(["fr"], { type: "region" }).of(code.toUpperCase() === "UK" ? "GB" : code.toUpperCase()) || code; } catch { return code; }
  }

  /** Choix exclusif : [[clé, texte]…]. */
  function seg(options, current, onPick, label) {
    const g = h("div", { class: "adm-seg", role: "group", "aria-label": label });
    for (const [key, text] of options) g.append(h("button", {
      type: "button", "aria-pressed": String(key === current),
      onclick: (e) => { for (const b of g.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); hideTip(); onPick(key); },
    }, text));
    return g;
  }

  // ── Page ───────────────────────────────────────────────────────────────────
  /** Tranches de « Dernière visite » : nom, de, à (en jours). */
  const SEEN = [["7 jours ou moins", 0, 7], ["8 à 30 jours", 8, 30], ["31 à 60 jours", 31, 60], ["Plus de 60 jours", 61, Infinity]];
  const seenIn = (p, [, a, b]) => p.seen_days >= a && p.seen_days <= b;

  function render(D) {
    const P = D.players;
    const today = date(D.generated_at.slice(0, 10));
    for (const p of P) p.seen_days = Math.max(0, Math.round((today - date(p.last_seen)) / 86400000));
    const count = (f) => P.filter(f).length;
    const versions = [...new Set(P.map((p) => p.app_version))];
    const stable = versions.filter((v) => !v.includes("-")).sort(cmpVersion);
    const latest = stable[stable.length - 1];

    // Couleur attachée à la version, la même dans tous les graphiques : les 7 plus vues, de la
    // plus ancienne à la plus récente ; les autres réunies en gris.
    const weight = new Map();
    for (const p of P) weight.set(p.app_version, (weight.get(p.app_version) || 0) + 1);
    for (const w of D.periods.week) for (const [v, n] of Object.entries(w.versions)) weight.set(v, (weight.get(v) || 0) + n);
    // La dernière version est toujours nommée, même juste sortie.
    const shown = [...weight].sort((a, b) => (b[0] === latest) - (a[0] === latest) || b[1] - a[1]).slice(0, 7).map(([v]) => v).sort(cmpVersion);
    const color = (v) => { const i = shown.indexOf(v); return i < 0 ? "var(--s-other)" : `var(--s${i + 1})`; };
    const hasOther = weight.size > shown.length;

    // Chiffres clés.
    const delta = (now, before, what) => {
      const d = now - before;
      return h("small", {}, h("span", { class: d > 0 ? "adm-up" : d < 0 ? "adm-down" : "" }, d === 0 ? "= " : d > 0 ? `▲ +${fmt(d)} ` : `▼ −${fmt(-d)} `), what);
    };
    const kpi = (label, value, note) => h("div", { class: "adm-kpi" }, h("span", {}, label), h("b", {}, value), note);
    const a7 = count((p) => p.sent_7d), up7 = count((p) => p.sent_7d && p.app_version === latest);
    const month = D.periods.month[D.periods.month.length - 1];
    const kpis = h("section", { class: "adm-kpis", "aria-label": "Chiffres clés" },
      kpi("Joueurs actifs sur 7 jours", fmt(D.kpi.active_7d), delta(D.kpi.active_7d, D.kpi.active_7d_before, "par rapport aux 7 jours d'avant")),
      kpi("Actifs sur 30 jours", fmt(D.kpi.active_30d), delta(D.kpi.active_30d, D.kpi.active_30d_before, "vs 30 jours d'avant")),
      kpi("Joueurs au classement", fmt(P.length), h("small", {}, `${plural(month ? month.fresh : 0, "nouveau", "nouveaux")} ce mois-ci`)),
      kpi("Sessions reçues sur 7 jours", fmt(D.kpi.sessions_7d), delta(D.kpi.sessions_7d, D.kpi.sessions_7d_before, "vs 7 jours d'avant")),
      kpi(`À jour${latest ? ` (${latest})` : ""}`, a7 ? `${Math.round((up7 / a7) * 100)} %` : "–", h("small", {}, `${fmt(up7)} sur ${joueurs(a7)} actifs sur 7 jours`)));

    // Heures de présence.
    const DAYS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
    const FULL = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
    const HOURS = [...Array(24).keys()];
    const cell = new Map(D.hours.map((x) => [`${x.dow}-${x.hour}`, x.n]));
    const at = (day, hour) => cell.get(`${day + 1}-${hour}`) || 0;
    const hot = Math.max(...D.hours.map((x) => x.n), 1);
    const heat = h("div", { class: "adm-heat adm-body", role: "img", "aria-label": "Présence des joueurs par jour et par heure" },
      DAYS.flatMap((d, i) => [h("span", { class: "d" }, d), ...HOURS.map((hr) => {
        const n = at(i, hr);
        return h("span", {
          class: "c", style: n ? `background:rgba(var(--heat),${(0.14 + 0.86 * (n / hot)).toFixed(3)})` : null,
          onpointermove: (e) => showTip(e.clientX, e.clientY, `${FULL[i]}, ${hr} h à ${hr + 1} h`, [[null, "Présences en 8 semaines", fmt(n)]]),
          onpointerleave: hideTip,
        });
      })]),
      h("span"), HOURS.map((hr) => h("span", { class: "h" }, hr % 6 ? "" : `${hr} h`)));
    const best = [...D.hours].sort((a, b) => b.n - a.n)[0];
    const heatCard = card("Quand jouent-ils ?", `Heure d'envoi (Paris), 8 dernières semaines.${best ? ` Le plus de monde : ${FULL[best.dow - 1].toLowerCase()} vers ${best.hour} h.` : ""}`,
      heat,
      h("details", {}, h("summary", {}, "Voir les chiffres"), h("div", { class: "adm-mini", tabindex: 0 }, h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "Jour"), HOURS.map((x) => h("th", { class: "n" }, `${x} h`)))),
        h("tbody", {}, FULL.map((d, i) => h("tr", {}, h("td", {}, d), HOURS.map((x) => h("td", { class: "n" }, fmt(at(i, x)))))))))));

    // Graphiques dans le temps, tous au même pas (jour, semaine, mois ou année).
    const time = h("div", { class: "adm-row" });
    const main = h("div", {});
    function drawTime(unit) {
      const U = UNITS[unit], rows = D.periods[unit];
      const pt = (r, i, values) => {
        const d = date(r.start), partial = i === rows.length - 1;
        return { label: U.axis(d), title: partial ? `${U.title(d)} (${U.now})` : U.title(d), values, partial };
      };
      const by = { day: "par jour", week: "par semaine", month: "par mois", year: "par année" }[unit];
      main.replaceChildren(card(`Joueurs actifs ${by}`, "Ont envoyé au moins une session depuis l'app. Colonne pâle : période en cours.",
        ...chart({
          label: `Joueurs actifs ${by}`, total: "Total", height: 280,
          series: [{ name: "Déjà connus", color: "var(--s1)" }, { name: "Nouveaux", color: "var(--s2)" }],
          data: rows.map((r, i) => pt(r, i, [r.active - r.fresh, r.fresh])),
        })));
      const series = [...shown.map((v) => ({ name: v, color: color(v) })), ...(hasOther ? [{ name: "Autres", color: "var(--s-other)" }] : [])];
      let acc = P.length - rows.reduce((a, r) => a + r.fresh, 0);
      time.replaceChildren(
        card(`Versions utilisées ${by}`, "Dernière version de chaque joueur actif pendant la période.",
          ...chart({
            label: `Versions utilisées ${by}`, total: "Joueurs", series,
            data: rows.map((r, i) => {
              const v = shown.map((x) => r.versions[x] || 0);
              if (hasOther) v.push(Object.entries(r.versions).reduce((a, [k, n]) => a + (shown.includes(k) ? 0 : n), 0));
              return pt(r, i, v);
            }),
          })),
        card("Joueurs au classement", "Total cumulé, au premier envoi de chaque joueur. Les comptes supprimés n'y figurent plus.",
          ...chart({ label: "Joueurs au classement", line: true, series: [{ name: "Joueurs", color: "var(--s1)" }], data: rows.map((r, i) => pt(r, i, [(acc += r.fresh)])) })),
        card(`Sessions reçues ${by}`, "Les pics viennent souvent d'un nouveau joueur qui envoie tout son historique.",
          ...chart({ label: `Sessions reçues ${by}`, series: [{ name: "Sessions", color: "var(--s1)" }], data: rows.map((r, i) => pt(r, i, [r.sessions])) })),
        heatCard);
    }

    const players = playersCard(P, versions, color);

    // Parc installé : versions du moment. Un clic sur une barre affiche ses joueurs dans la liste.
    const verBody = h("div", {});
    function drawVersions(which) {
      const list = P.filter((p) => which === "all" || p[which]);
      verBody.replaceChildren(hbars(versions.map((v) => {
        const n = list.filter((p) => p.app_version === v).length;
        return { name: v, value: n, color: color(v), go: () => players.show({ version: v, activity: which === "all" ? "" : which }), tip: [[null, "Joueurs", fmt(n)], [null, "Part", `${list.length ? Math.round((n / list.length) * 100) : 0} %`]] };
      }).filter((r) => r.value).sort((a, b) => cmpVersion(b.name, a.name))));
    }
    drawVersions("sent_30d");
    const verCard = card("Version de l'app", "À la dernière visite de l'app chez chaque joueur, même sans session envoyée. Clique sur une barre pour voir les joueurs.",
      h("div", { style: "margin-top:12px" }, seg([["sent_7d", "Actifs 7 j"], ["sent_30d", "Actifs 30 j"], ["all", "Tous"]], "sent_30d", drawVersions, "Joueurs comptés")), verBody);

    // Dernière visite.
    const seenCard = card("Dernière visite", "Dernier contact de l'app avec le serveur, même sans session envoyée. Clique sur une barre pour voir les joueurs.",
      hbars(SEEN.map((r, i) => ({ name: r[0], value: count((p) => seenIn(p, r)), go: () => players.show({ seen: String(i) }) }))));

    const dl = card("Téléchargements par version", "Installeur Windows, compté par GitHub.", h("p", { class: "adm-muted" }, "Chargement…"));
    const alone = card("Sans partage (estimation)", "Installeurs téléchargés moins joueurs qui partagent. Un ordre de grandeur : l'app n'envoie rien quand le partage est coupé.", h("p", { class: "adm-muted" }, "Chargement…"));
    const published = releases();
    downloads(dl, color, published);
    withoutSharing(alone, P, published);

    const by = new Map();
    for (const p of P) by.set(p.country || "", (by.get(p.country || "") || 0) + 1);
    const countries = [...by].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([c, n]) => ({ name: country(c), value: n, flag: flag(c) }));
    const top = (rows, names) => rows.slice(0, 8).map((r) => ({
      name: (names && names[r.name]) || r.name, value: r.drivers,
      tip: [[null, "Joueurs", fmt(r.drivers)], [null, "Sessions", fmt(r.sessions)]],
    }));

    const X = D.sharing;
    const facts = h("dl", { class: "adm-facts adm-body" }, [
      [fmt(D.kpi.sessions), "sessions au total"], [fmt(X.avatar), "avatars Steam affichés"], [fmt(X.anonymous), "joueurs anonymes"],
      [fmt(X.rival), "inscrits au rival de la semaine"], [fmt(X.setups), `setups publiés (${joueurs(X.setup_drivers)})`],
      [fmt(X.race_sessions), `courses avec données de stand (${joueurs(X.race_drivers)})`], [fmt(X.measures), "mesures de voie des stands"],
    ].map(([v, t]) => h("div", {}, h("dt", {}, t), h("dd", {}, v))));

    $("page").replaceChildren(
      kpis,
      h("div", { class: "adm-bar" }, h("h2", {}, "Évolution"), seg(Object.entries(UNITS).map(([k, u]) => [k, u.label]), "week", drawTime, "Pas de temps")),
      main, time,
      h("h2", { class: "adm-h2" }, "Versions et présence"),
      h("div", { class: "adm-row three" }, verCard, dl, seenCard),
      h("h2", { class: "adm-h2" }, "Ce qu'ils jouent"),
      h("p", { class: "adm-muted", style: "margin:-10px 0 0" }, "Nombre de joueurs, sur les sessions jouées ces 30 derniers jours. Pays : tous les joueurs du classement."),
      h("div", { class: "adm-row three" },
        card("Circuits", null, hbars(top(D.top.tracks))), card("Voitures", null, hbars(top(D.top.cars))), card("Pays", null, hbars(countries)),
        card("Catégories", null, hbars(top(D.top.classes))), card("Version du jeu", null, hbars(top(D.top.game_versions))),
        card("Type de partie", null, hbars(top(D.top.settings, { Multiplayer: "Multijoueur", Offline: "Hors ligne", "Race Weekend": "Week-end de course" })))),
      h("h2", { class: "adm-h2" }, "Questions non comprises"),
      phrasesCard(D.phrases || []),
      h("h2", { class: "adm-h2" }, "Partage"),
      h("div", { class: "adm-row" }, alone, card("Partage et options", null, facts)),
      players.el,
      h("p", { class: "adm-muted" }, `Chiffres du ${dfmt({ dateStyle: "long", timeStyle: "short" }).format(new Date(D.generated_at))}. Les joueurs masqués par la modération ne sont pas comptés.`));
    drawTime("week");
  }

  /** Questions que l'ingénieur n'a pas comprises, envoyées par les joueurs qui l'ont voulu (D-132). */
  function phrasesCard(rows) {
    const note = "Envoyées par les joueurs qui l'ont voulu, sans lien avec leur compte. « À côté » : le joueur a aussitôt corrigé ou redemandé.";
    if (!rows.length) return card("Ce que les joueurs ont demandé", note, h("p", { class: "adm-muted" }, "Aucune question reçue pour le moment."));
    return card("Ce que les joueurs ont demandé", note, h("div", { class: "adm-mini", tabindex: 0, style: "max-height:420px;overflow:auto" }, h("table", {},
      h("thead", {}, h("tr", {}, ["Question", "Langue", "Réponse", "Il demandait", "Version", "Dernière fois"].map((x) => h("th", {}, x)), h("th", { class: "n" }, "Fois"))),
      h("tbody", {}, rows.map((r) => h("tr", {}, h("td", {}, r.phrase), h("td", {}, r.lang.toUpperCase()), h("td", {}, r.why === "wrong" ? "À côté" : "Aucune"),
        h("td", {}, r.topic || "–"), h("td", {}, r.app_version), h("td", {}, dTable.format(date(r.last_day))), h("td", { class: "n" }, fmt(r.n))))))));
  }

  /** Versions publiées sur GitHub, de la plus récente à la plus ancienne : nom, date, installeurs téléchargés. */
  async function releases() {
    const r = await fetch("https://api.github.com/repos/cparfait/lmustatsviewer/releases?per_page=12", { referrerPolicy: "no-referrer" });
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()).filter((x) => !x.draft).map((x) => ({
      name: x.tag_name.replace(/^v/, ""), at: x.published_at, beta: x.prerelease,
      value: x.assets.filter((a) => a.name.endsWith(".exe")).reduce((n, a) => n + a.download_count, 0),
    })).filter((x) => x.value);
  }
  const replaceLast = (box, n) => { box.lastChild.remove(); box.append(n); };
  const noGithub = () => h("p", { class: "adm-muted" }, "GitHub ne répond pas pour l'instant. Recharge la page dans quelques minutes.");

  async function downloads(box, color, published) {
    try {
      const rows = (await published).slice(0, 8);
      replaceLast(box, hbars(rows.map((x) => ({ ...x, color: color(x.name), tip: [[null, "Téléchargements", fmt(x.value)], [null, "Sortie", dTable.format(new Date(x.at))]] }))));
    } catch {
      replaceLast(box, noGithub());
    }
  }

  /** Une version plus jeune n'a pas encore été installée par tout le monde. */
  const SETTLED_DAYS = 10;
  /**
   * Utilisateurs sans partage, sur les deux dernières versions stables assez anciennes :
   * installeurs téléchargés (mises à jour comprises) moins joueurs vus sur cette version ou
   * une plus récente. Trop haut si quelqu'un télécharge deux fois, trop bas s'il a gardé une
   * version plus ancienne.
   */
  async function withoutSharing(box, P, published) {
    try {
      const rows = (await published)
        .filter((x) => !x.beta && Date.now() - new Date(x.at) >= SETTLED_DAYS * 86400000)
        .sort((a, b) => cmpVersion(b.name, a.name)).slice(0, 2)
        .map((x) => {
          const sharing = P.filter((p) => cmpVersion(p.app_version, x.name) >= 0).length;
          return { ...x, sharing, alone: Math.max(0, x.value - sharing) };
        });
      if (!rows.length) return replaceLast(box, h("p", { class: "adm-muted" }, "Pas encore de version assez ancienne pour estimer."));
      // Arrondi à la dizaine : l'estimation n'est pas plus précise.
      const tens = rows.map((x) => Math.round(x.alone / 10) * 10).sort((a, b) => a - b);
      const [lo, hi] = [tens[0], tens[tens.length - 1]];
      // Part de ceux qui partagent : sur la version la plus téléchargée, la plus complète.
      const ref = rows.reduce((a, b) => (b.value > a.value ? b : a));
      const share = Math.min(100, Math.round((ref.sharing / ref.value) * 100));
      replaceLast(box, h("div", { class: "adm-body" },
        h("dl", { class: "adm-facts" }, [
          [lo === hi ? `≈ ${fmt(lo)}` : `${fmt(lo)} à ${fmt(hi)}`, "personnes sans partage"],
          [`≈ ${share} %`, `des utilisateurs partagent (version ${ref.name})`],
        ].map(([v, t]) => h("div", {}, h("dt", {}, t), h("dd", {}, v)))),
        h("p", { class: "adm-muted", style: "margin:14px 0 0;font-size:.84rem" },
          rows.map((x) => `${x.name} : ${plural(x.value, "installeur", "installeurs")}, ${joueurs(x.sharing)} sur cette version ou une plus récente.`).join(" "))));
    } catch {
      replaceLast(box, noGithub());
    }
  }

  // ── Liste des joueurs ──────────────────────────────────────────────────────
  function playersCard(P, versions, color) {
    // clé, titre, ordre, « du plus grand au plus petit » au premier clic, classe.
    const COLS = [
      ["driver", "Joueur", (a, b) => (a.driver || "").localeCompare(b.driver || "", "fr", { sensitivity: "base" })],
      ["app_version", "Version", (a, b) => cmpVersion(a.app_version, b.app_version), true],
      ["last_seen", "Dernière visite", (a, b) => a.last_seen.localeCompare(b.last_seen), true],
      ["last_sent", "Dernier envoi", (a, b) => a.last_sent.localeCompare(b.last_sent), true],
      ["first_sent", "Premier envoi", (a, b) => a.first_sent.localeCompare(b.first_sent), true],
      ["sessions", "Sessions", (a, b) => a.sessions - b.sessions, true, "n"],
    ];
    let sort = "last_seen", desc = true, max = 50;
    const norm = (x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const again = () => { max = 50; draw(); };
    const q = h("input", { type: "search", placeholder: "Chercher un joueur ou un repère", "aria-label": "Chercher un joueur", oninput: again });
    const ver = h("select", { "aria-label": "Version", onchange: again }, h("option", { value: "" }, "Toutes les versions"),
      [...versions].sort((a, b) => cmpVersion(b, a)).map((v) => h("option", { value: v }, v)));
    const act = h("select", { "aria-label": "Activité", onchange: again },
      h("option", { value: "" }, "Tous les joueurs"), h("option", { value: "sent_7d" }, "Actifs sur 7 jours"),
      h("option", { value: "sent_30d" }, "Actifs sur 30 jours"), h("option", { value: "gone" }, "Inactifs depuis 30 jours"));
    const seen = h("select", { "aria-label": "Dernière visite", onchange: again }, h("option", { value: "" }, "Toutes les visites"),
      SEEN.map(([name], i) => h("option", { value: i }, `Vus : ${name.toLowerCase()}`)));
    const reset = h("button", { type: "button", class: "btn btn-ghost btn-sm", onclick: () => filter({}) }, "Tout afficher");
    const out = h("output", {});
    const heads = COLS.map(([key, label, , down, cls]) => h("th", { class: cls, scope: "col" }, h("button", {
      type: "button", onclick: () => { if (sort === key) desc = !desc; else { sort = key; desc = !!down; } draw(); },
    }, label)));
    const body = h("tbody", {});
    const more = h("button", { type: "button", class: "btn btn-ghost btn-sm adm-more", onclick: () => { max += 100; draw(); } }, "Afficher plus de joueurs");
    const day = (iso) => dTable.format(date(iso));
    const row = (p) => h("tr", {},
      h("td", {}, h("span", { class: "adm-who" }, flag(p.country),
        p.anonymous ? h("b", {}, p.driver || "Sans nom") : h("a", { href: `/pilote.html?tag=${encodeURIComponent(p.tag)}` }, p.driver || "Sans nom"),
        h("span", { class: "adm-muted" }, p.tag, p.anonymous ? " · anonyme" : ""))),
      h("td", {}, h("span", { class: "adm-ver" }, h("i", { style: `background:${color(p.app_version)}` }), p.app_version)),
      h("td", {}, day(p.last_seen)), h("td", {}, day(p.last_sent)), h("td", {}, day(p.first_sent)), h("td", { class: "n" }, fmt(p.sessions)));
    function draw() {
      const needle = norm(q.value.trim());
      const order = COLS.find((c) => c[0] === sort)[2];
      const list = P.filter((p) => (!needle || norm(`${p.driver || ""} ${p.tag}`).includes(needle)) && (!ver.value || p.app_version === ver.value)
        && (!act.value || (act.value === "gone" ? !p.sent_30d : p[act.value]))
        && (!seen.value || seenIn(p, SEEN[seen.value]))).sort((a, b) => (desc ? -1 : 1) * order(a, b));
      heads.forEach((th, i) => {
        const on = COLS[i][0] === sort;
        if (on) th.setAttribute("aria-sort", desc ? "descending" : "ascending"); else th.removeAttribute("aria-sort");
        th.firstChild.textContent = COLS[i][1] + (on ? (desc ? " ↓" : " ↑") : "");
      });
      out.textContent = list.length === P.length ? joueurs(P.length) : `${fmt(list.length)} sur ${joueurs(P.length)}`;
      body.replaceChildren(...(list.length ? list.slice(0, max).map(row)
        : [h("tr", {}, h("td", { colspan: COLS.length, class: "adm-muted" }, "Aucun joueur ne correspond. Élargis la recherche ou les filtres."))]));
      more.hidden = list.length <= max;
      reset.hidden = !(q.value || ver.value || act.value || seen.value);
    }
    /** Remplace tous les filtres (les absents sont vidés). */
    function filter(f) {
      q.value = ""; ver.value = f.version || ""; act.value = f.activity || ""; seen.value = f.seen || "";
      again();
    }
    draw();
    const el = card("Joueurs", "Les noms des joueurs anonymes ne sont visibles qu'ici : ne pas les publier.", h("div", { class: "adm-tools" }, q, ver, act, seen, reset, out),
      h("div", { class: "adm-scroll", tabindex: 0, role: "region", "aria-label": "Liste des joueurs" }, h("table", {}, h("thead", {}, h("tr", {}, heads)), body)), more);
    el.classList.add("adm-players");
    el.tabIndex = -1;
    return { el, show(f) { filter(f); el.focus({ preventScroll: true }); el.scrollIntoView({ block: "start" }); } };
  }

  // ── Connexion ──────────────────────────────────────────────────────────────
  const ERRORS = {
    expire: "La demande a expiré. Recommence la connexion.",
    steam: "Steam n'a pas confirmé la connexion. Recommence.",
    compte: "Ce compte Steam n'a pas accès à cette page.",
    serveur: "Le serveur n'a pas pu donner les chiffres. Recharge la page dans un instant.",
  };
  function gate(why) {
    $("loading").hidden = true;
    $("gate").hidden = false;
    $("gateError").hidden = !Object.hasOwn(ERRORS, why || "");
    $("gateError").textContent = ERRORS[why] || "";
  }
  $("theme").addEventListener("click", () => {
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    root.dataset.appTheme = `lmu-${next}`;
    try { sessionStorage.removeItem("lmu-app-theme"); localStorage.setItem("lmu-theme", next); } catch { /* stockage indisponible */ }
  });
  $("logout").addEventListener("click", async () => {
    await fetch("/api/v1/cris/logout", { method: "POST" }).catch(() => {});
    location.replace("/cris");
  });
  (async () => {
    const why = new URLSearchParams(location.search).get("erreur");
    if (why) history.replaceState(null, "", location.pathname);
    let data;
    try {
      const r = await fetch("/api/v1/cris/dashboard");
      if (r.status === 401) return gate(why);
      if (!r.ok) return gate("serveur");
      data = await r.json();
    } catch {
      return gate("serveur");
    }
    $("loading").hidden = true;
    $("page").hidden = false;
    $("logout").hidden = false;
    render(data);
  })();
})();
