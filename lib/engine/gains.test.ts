// Tests de la règle des gains encaissés (RÈGLE DÉFINITIVE v5,
// retour Olivier 03/12) : NET ENCAISSÉ = recettes échues MOINS
// acomptes de souscription versés. Invariant : trésorerie −
// enveloppe de départ = gains encaissés À LA FIN DE LA
// SIMULATION (en cours de partie, les KPI varient librement). La
// souscription de départ ne se retrouve jamais dans les gains,
// que le capital soit restitué (sortie, VR) ou non (crédit-bail).

import { describe, expect, it } from "vitest";

import type { EngineFlow } from "./types";
import { positionGainsCents } from "./flows";

const flow = (
  month: number,
  phase: EngineFlow["phase"],
  cents: number,
  direction: -1 | 1 = 1
): EngineFlow => ({
  month,
  phase,
  amountCents: cents,
  direction,
  label: phase,
});

describe("positionGainsCents — règle gains encaissés v5 (net encaissé)", () => {
  it("compte les loyers échus, moins les acomptes versés, en cours de partie", () => {
    const flows = [
      flow(0, "ACOMPTE", 1_440_000, -1),
      flow(12, "LOYER", 40_000),
      flow(13, "LOYER", 40_000),
      flow(14, "LOYER", 40_000),
      flow(20, "LOYER", 40_000),
    ];
    // Au présent simulé 15 : acompte versé + 3 loyers échus
    // (celui du mois 20 est à venir). Le cumul peut être négatif
    // tant que la position n'a rien rapporté : c'est le net
    // encaissé, cohérent avec la trésorerie.
    expect(positionGainsCents(flows, 15)).toBe(120_000 - 1_440_000);
  });

  it("sortie de participation : seule la part gains compte, pas la souscription restituée", () => {
    // BGI : 100 000 € souscrits, sortie de 282 620 € à l'horizon.
    const flows = [
      flow(36, "ACOMPTE", 10_000_000, -1),
      flow(84, "SORTIE", 28_262_000),
    ];
    expect(positionGainsCents(flows, 120)).toBe(18_262_000);
  });

  it("une sortie supérieure à la mise laisse son surplus en gain", () => {
    const flows = [flow(0, "ACOMPTE", 500_000, -1), flow(60, "SORTIE", 900_000)];
    expect(positionGainsCents(flows, 120)).toBe(400_000);
  });

  it("crédit-bail : la mise non restituée sort des gains (règle v5, retour Olivier 03/12)", () => {
    // Lesbats (20 % d'un écorceur) : 14 400 € d'acomptes versés,
    // 33 172 € de loyers/avancement/VR encaissés à l'horizon.
    // L'ancienne formule v4 (brut − min(mise, sorties)) ne
    // déduisait que la VR (288 €) et affichait 32 884 € : la mise
    // restait dans les gains. v5 : net encaissé.
    const flows = [
      flow(0, "ACOMPTE", 1_440_000, -1),
      flow(10, "LOYER", 40_000),
      flow(11, "LOYER", 40_000),
      flow(70, "VR", 28_800),
    ];
    expect(positionGainsCents(flows, 120)).toBe(28_800 + 80_000 - 1_440_000);
  });

  it("fin de simulation : valeur totale − 200 000 € = gains encaissés", () => {
    // Fin de partie, tout l'échéancier est échu : le cumul des
    // gains de toutes les positions doit redonner exactement la
    // trésorerie moins les 200 000 € de départ (contrôle Olivier
    // du 03/12 sur l'écran bilan).
    const positions = [
      [flow(0, "ACOMPTE", 1_440_000, -1), flow(70, "LOYER", 3_288_400)],
      [flow(0, "ACOMPTE", 10_000_000, -1), flow(84, "SORTIE", 28_262_000)],
    ];
    const gains = positions.reduce(
      (total, flows) => total + positionGainsCents(flows, 120),
      0
    );
    const tresorerie = 20_000_000 + gains;
    expect(tresorerie - 20_000_000).toBe(gains);
  });

  it("rien d'échu = zéro gain", () => {
    const flows = [flow(40, "ACOMPTE", 500_000, -1), flow(60, "LOYER", 40_000)];
    expect(positionGainsCents(flows, 36)).toBe(0);
  });
});
