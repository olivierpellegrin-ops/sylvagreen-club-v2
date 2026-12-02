// Tests de la règle des gains encaissés (RÈGLE DÉFINITIVE v4,
// retour Olivier 01/12) : cumul des recettes échues de la
// simulation, la sortie finale (VR / sortie de participation) ne
// comptant QUE sa part gains — le capital rendu retourne en
// trésorerie, jamais dans les gains encaissés.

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

describe("positionGainsCents — règle gains encaissés v4", () => {
  it("compte les loyers échus en entier en cours de partie", () => {
    const flows = [
      flow(0, "ACOMPTE", 1_440_000, -1),
      flow(12, "LOYER", 40_000),
      flow(13, "LOYER", 40_000),
      flow(14, "LOYER", 40_000),
      flow(20, "LOYER", 40_000),
    ];
    // Convention moteur (flowsInWindow) : une fenêtre d'étape est
    // [n×D, (n+1)×D[ — au présent simulé 15, les loyers des mois 12,
    // 13 et 14 sont échus, celui du mois 20 est à venir.
    expect(positionGainsCents(flows, 1_440_000, 15)).toBe(120_000);
  });

  it("sortie de participation : seule la part gains compte, pas la souscription restituée", () => {
    // BGI : 100 000 € souscrits, sortie de 282 620 € à l'horizon.
    const flows = [
      flow(36, "ACOMPTE", 10_000_000, -1),
      flow(84, "SORTIE", 28_262_000),
    ];
    expect(positionGainsCents(flows, 10_000_000, 120)).toBe(18_262_000);
  });

  it("une sortie supérieure à la mise laisse son surplus en gain", () => {
    const flows = [flow(0, "ACOMPTE", 500_000, -1), flow(60, "SORTIE", 900_000)];
    expect(positionGainsCents(flows, 500_000, 120)).toBe(400_000);
  });

  it("une VR inférieure à la mise ne laisse aucun gain sur ce flux", () => {
    // Crédit-bail : loyers perçus en entier, VR 2 % < mise.
    const flows = [
      flow(0, "ACOMPTE", 1_440_000, -1),
      flow(10, "LOYER", 40_000),
      flow(11, "LOYER", 40_000),
      flow(70, "VR", 144_000),
    ];
    // Les loyers comptent en entier, la VR (1440 € < 14 400 € de
    // mise) est entièrement du capital rendu : 0 gain.
    expect(positionGainsCents(flows, 1_440_000, 120)).toBe(80_000);
  });

  it("rien d'échu = zéro gain", () => {
    const flows = [flow(0, "ACOMPTE", 500_000, -1), flow(60, "LOYER", 40_000)];
    expect(positionGainsCents(flows, 500_000, 36)).toBe(0);
  });
});
