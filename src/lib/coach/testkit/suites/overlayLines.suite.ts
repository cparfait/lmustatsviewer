/**
 * Suite « lignes du classement et du relatif » (D-130) : partage des lignes entre classes,
 * joueur visible, écarts au leader de classe, réserve d'énergie, duel, réglages d'avant le
 * style unique.
 */

import { section, ok, eq } from "../assert";
import type { LiveData, LivePlayer, LiveStanding } from "@/lib/api";
import { classStandingsView, isCloseDuel, relativeView, shareRows } from "@/lib/overlayCalc";
import { carReserve } from "@/lib/lmuRest";
import { sectorCells } from "@/lib/overlayExtras";
import { DEFAULT_LOOK, mergeLook } from "@/components/overlay/look";
import { OVERLAY_DEFS, TITLE_KEY } from "@/lib/overlays";
import { upgradeStored, type OverlaysConfig } from "@/stores/overlays";

/** 3 Hypercar, 4 LMP2, 20 GT3 ; joueur = `mineAt`e GT3. */
function field(mineAt: number | null): LiveStanding[] {
  const out: LiveStanding[] = [];
  for (const [cls, n] of [["Hypercar", 3], ["LMP2", 4], ["GT3", 20]] as const) {
    for (let i = 1; i <= n; i++) {
      const position = out.length + 1;
      out.push({
        id: position,
        position,
        class_position: i,
        driver: `${cls}-${i}`,
        vehicle_name: "",
        vehicle_class: cls,
        time_behind_leader: position * 2,
        laps_behind_leader: 0,
        best_lap_time: 100,
        last_lap_time: 101,
        total_laps: 10,
        lap_dist: 1000 - position,
        in_pits: false,
        is_player: cls === "GT3" && i === mineAt,
      } as LiveStanding);
    }
  }
  return out;
}

export function run(): void {
  section("overlays — partage des lignes entre classes");
  eq(shareRows([18, 12, 20], 2, 12).join(), "3,3,6", "ma classe a la moitié des lignes, trois par autre classe");
  eq(shareRows([3, 4, 20], 2, 20).join(), "3,3,14", "les lignes en plus vont à ma classe");
  eq(shareRows([18, 12, 2], 2, 12).join(), "5,5,2", "petite classe : le reste revient aux autres");
  eq(shareRows([10, 10], -1, 6).join(), "3,3", "sans joueur : partage égal");
  eq(shareRows([5, 5, 5, 5], 3, 6).join(), "1,1,1,3", "peu de lignes : chaque leader reste affiché");
  for (const max of [6, 9, 12, 25, 40]) {
    const rows = shareRows([18, 12, 20, 5], 1, max);
    eq(rows.reduce((a, b) => a + b, 0), max, `${max} lignes : toutes utilisées, aucune de trop`);
  }

  section("overlays — classement par classe");
  const opts = { max: 12, classOnly: false, classNumbers: true };
  const groups = classStandingsView(field(11), opts);
  eq(groups.map((g) => g.cls).join(), "Hypercar,LMP2,GT3", "classes dans l'ordre de la mieux placée");
  const mine = groups[2];
  ok(mine.mine && mine.total === 20, "ma classe reconnue, voitures comptées");
  ok(mine.lines.some((l) => l.s.is_player), "11e de sa classe : le joueur est visible");
  eq(mine.lines[0].pos, 1, "numéro de classe");
  eq(mine.lines[0].leaderGap, null, "leader de classe : pas d'écart");
  eq(mine.lines[1].leaderGap?.v ?? null, 2, "écart au leader de la classe, pas au général");
  ok(mine.splitAfter >= 0, "coupure signalée");
  eq(classStandingsView(field(11), { ...opts, classNumbers: false })[2].lines[0].pos, 8, "position générale au choix");
  eq(classStandingsView(field(2), { ...opts, classOnly: true }).map((g) => g.cls).join(), "GT3", "ma classe seulement");
  eq(classStandingsView(field(null), opts).length, 3, "sans joueur : toutes les classes");
  eq(classStandingsView([], opts).length, 0, "aucune voiture");

  section("overlays — duel en piste");
  const cars = field(5);
  const me = cars.find((s) => s.is_player)!;
  const near = relativeView(cars, 5000, 3).find((l) => l.s.class_position === 4 && l.s.vehicle_class === "GT3")!;
  ok(isCloseDuel(near, me, true), "même classe, moins d'une seconde");
  ok(!isCloseDuel(near, me, false), "jamais hors course");
  ok(!isCloseDuel({ ...near, gap: 1.2 }, me, true), "plus d'une seconde");
  ok(!isCloseDuel({ ...near, lapDiff: 1 }, me, true), "un tour d'écart");
  ok(!isCloseDuel({ ...near, s: { ...near.s, vehicle_class: "LMP2" } }, me, true), "autre classe");
  ok(!isCloseDuel({ ...near, s: { ...near.s, in_pits: true } }, me, true), "au stand");

  section("overlays — réserve d'une voiture");
  const rival = { id: 1, driver: "R", is_player: false };
  const live = (energy_pct: number | null, fuel_pct: number | null, state = "fresh") =>
    ({
      rest: { rivals: { state, data: [{ slot_id: 1, driver: "R", energy_pct, fuel_pct }] } },
      extended: { virtual_energy: 0.42 },
      telemetry: { fuel: 30, fuel_capacity: 75 },
    }) as unknown as LiveData;
  eq(JSON.stringify(carReserve(live(63.6, 80), rival)), '{"pct":64,"fuel":false}', "énergie virtuelle d'abord");
  eq(JSON.stringify(carReserve(live(null, 47), rival)), '{"pct":47,"fuel":true}', "sans énergie : carburant, signalé");
  eq(carReserve(live(null, null), rival), null, "rien de connu : rien d'affiché");
  eq(carReserve(live(63, 80, "stale"), rival), null, "donnée périmée : rien d'affiché");
  eq(carReserve(live(63, 80), { ...rival, is_player: true })?.pct ?? null, 42, "joueur : mémoire du jeu");

  section("overlays — secteurs du tour en cours");
  const player = {
    last_sectors: [30.5, 40, 33],
    best_sectors: [30, 40, 32.8],
    cur_sectors: [29.8, 0],
    current_lap_time: 45,
  } as unknown as LivePlayer;
  const cells = sectorCells(player, 2, true);
  eq(cells.map((c) => c.state).join(), "done,running,last", "S1 bouclé, S2 en cours, S3 du tour d'avant");
  ok(Math.abs(cells[0].delta! + 0.2) < 1e-6, "S1 de ce tour : temps gagné affiché tout de suite");
  ok(Math.abs(cells[1].time - 15.2) < 1e-6 && cells[1].delta === null, "S2 : chrono du secteur, pas d'écart avant la fin");
  ok(Math.abs(cells[2].delta! - 0.2) < 1e-6, "S3 : tour d'avant");
  eq(sectorCells({ ...player, cur_sectors: [29.8, 40.2] }, 0, true)[2].state, "running", "secteur 0 du jeu = S3");
  eq(sectorCells(player, 2, false).map((c) => c.state).join(), "last,last,last", "aux stands : tour précédent");
  eq(sectorCells({ ...player, cur_sectors: undefined }, 2, true).map((c) => c.state).join(), "last,last,last", "secteurs en cours inconnus : rien d'inventé");
  eq(sectorCells(null, 1, true).every((c) => c.delta === null && c.time === 0), true, "pas de joueur");

  section("overlays — case « Titre »");
  for (const d of OVERLAY_DEFS) {
    const n = d.elements.filter((e) => e.key === TITLE_KEY);
    ok(n.length === 1 && n[0].default === false, `${d.id} : une case Titre, décochée par défaut`);
  }

  section("overlays — réglages d'avant le style unique");
  const content = { compound: false, gaps: false };
  const stored = (look: unknown) =>
    ({
      look,
      overlays: { standings: { content }, fuel: { content }, flags: { content: { sectors: true, banner: false } } },
      profiles: { Nuit: { overlays: { relative: { content } } } },
    }) as unknown as Partial<OverlaysConfig>;
  const old = upgradeStored(stored({ style: "classic", density: "cosy" }));
  eq("compound" in old.overlays!.standings.content, false, "gomme : reprend le nouveau défaut");
  eq(old.overlays!.standings.content.gaps, false, "les autres choix sont gardés");
  eq(old.overlays!.fuel.content.compound, false, "les autres widgets ne changent pas");
  eq(JSON.stringify(old.overlays!.flags.content), '{"banner":false}', "drapeaux : S1, S2, S3 reprennent le nouveau défaut (décochés)");
  eq("compound" in old.profiles!.Nuit.overlays.relative.content, false, "profils enregistrés aussi");
  eq(upgradeStored(stored(DEFAULT_LOOK)).overlays!.standings.content.compound, false, "choix fait depuis : respecté");
  const look = mergeLook({ style: "instrument", density: "cosy", recordFx: true } as never);
  eq(JSON.stringify(look), '{"density":"cosy","recordFx":true}', "ancien style oublié, densité et animations gardées");
}
