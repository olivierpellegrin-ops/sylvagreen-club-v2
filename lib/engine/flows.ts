import type {
  EngineDeal,
  EngineEntry,
  EngineEvent,
  EngineFlow,
} from "./types";

import { applyEvents } from "./transform";

// Part d'un souscripteur dans une échéance : la quote-part de l'affaire
// portée par le joueur (10 % de l'acompte en crédit-bail, part de la
// levée en capital), en centimes arrondis.
export function subscriberShareCents(
  amountCents: number,
  deal: Pick<EngineDeal, "targetAmountCents" | "partPerSubscriberCents">
): number {
  if (deal.targetAmountCents <= 0 || deal.partPerSubscriberCents <= 0) {
    return 0;
  }
  return Math.round(
    (amountCents * deal.partPerSubscriberCents) / deal.targetAmountCents
  );
}

// Flux de trésorerie d'un souscripteur sur une affaire (couche 1 + 2) :
// l'échéancier est d'abord transformé par les événements révélés, puis
// chaque échéance est convertie en part de souscripteur, signée par
// phase (ACOMPTE = décaissement, le reste = encaissement) et positionnée
// sur l'axe de temps de la session : origine de l'affaire = apparition
// au catalogue × pas de simulation.
//
// Règle S10a (01/12, Olivier) : le joueur choisit sa part de l'affaire
// par tranches de 10 % (10 % → 100 %). `shareCents` = souscription du
// joueur pour ce pourcentage ; par défaut (omis), il vaut la part
// historique de l'affaire (une tranche de 10 %), ce qui préserve les
// calculs d'une part fixe (moteur, tests, seed).
//
// Garde de prise de position : une échéance échue avant que le joueur
// n'entre sur l'affaire (jalon de la fenêtre < takenAtStep) n'est pas
// due par ce joueur.
export function positionFlows(
  deal: EngineDeal,
  entries: readonly EngineEntry[],
  events: readonly EngineEvent[],
  stepDurationMonths: number,
  takenAtStep: number,
  shareCents?: number
): EngineFlow[] {
  if (stepDurationMonths <= 0) {
    return [];
  }

  // Quote-part du joueur : souscription choisie (S10a) ou part fixe
  // de l'affaire par défaut.
  const share =
    shareCents !== undefined && shareCents > 0
      ? shareCents
      : deal.partPerSubscriberCents;

  const origin = deal.appearAtStep * stepDurationMonths;
  const transformed = applyEvents(entries, events);
  const flows: EngineFlow[] = [];

  for (const entry of transformed) {
    const month = origin + entry.monthIndex;
    if (month < 0) continue;

    const flowStep = Math.floor(month / stepDurationMonths);

    // Passe S10l (Olivier 01/12) : un joueur peut revenir à une étape
    // ultérieure FINIR une affaire non close — sa souscription reste
    // DUE. Les acomptes échus avant son entrée sont donc rebookés au
    // mois de son entrée (il paie sa part quand il entre) ; seuls les
    // ENCAISSEMENTS échus avant l'entrée restent perdus (avancement,
    // premiers loyers : ils ne lui appartiennent pas).
    if (flowStep < takenAtStep) {
      if (entry.phase !== "ACOMPTE") continue;
      const entryMonth = takenAtStep * stepDurationMonths;
      flows.push({
        month: entryMonth,
        phase: entry.phase,
        amountCents:
          deal.targetAmountCents <= 0
            ? 0
            : Math.round((entry.amountCents * share) / deal.targetAmountCents),
        direction: -1,
        label: entry.label ?? entry.phase,
      });
      continue;
    }

    flows.push({
      month,
      phase: entry.phase,
      amountCents:
        deal.targetAmountCents <= 0
          ? 0
          : Math.round((entry.amountCents * share) / deal.targetAmountCents),
      direction: entry.phase === "ACOMPTE" ? -1 : 1,
      label: entry.label ?? entry.phase,
    });
  }

  return flows;
}

// Flux tombant dans une fenêtre de simulation [fromMonth, toMonth[ :
// la fenêtre du jalon n, avec un pas D, est [n × D, (n + 1) × D[.
export function flowsInWindow(
  flows: readonly EngineFlow[],
  fromMonth: number,
  toMonth: number
): EngineFlow[] {
  return flows.filter(
    (flow) => flow.month >= fromMonth && flow.month < toMonth
  );
}

// Gains encaissés d'une position au présent simulé (RÈGLE
// DÉFINITIVE v5, retour Olivier 03/12, à ne plus changer) : NET
// ENCAISSÉ de la position = cumul des flux échus signés — recettes
// (loyers, avancements, dividendes, VR, sorties) MOINS les acomptes
// de souscription versés. CONTRAINTE DE FIN DE SIMULATION (Olivier,
// 03/12) : à la FIN de la simulation, la valeur totale moins
// l'enveloppe de départ (200 000 €) DOIT correspondre aux gains
// encaissés : trésorerie finale = enveloppe + Σ(recettes échues) −
// Σ(acomptes versés), donc gains encaissés = Σ(recettes échues −
// acomptes versés), par
// construction identique sur tous les écrans (une seule source de
// vérité : cette fonction). En cours de simulation, trésorerie,
// gains potentiels et gains encaissés varient librement, chacun
// dans son KPI, et convergent vers cette égalité finale. La
// souscription de départ ne se retrouve
// donc JAMAIS dans les gains encaissés, rendue ou non : sur une
// sortie de participation (BGI : 282 620 € encaissés dont 100 000 €
// de souscription), seule la part gains compte ; sur un crédit-bail,
// dont le capital n'est jamais restitué (VR ≈ 1 % de la mise), les
// loyers perçus sont réduits des acomptes versés. Exemple Lesbats :
// 33 172 € encaissés − 14 400 € d'acomptes = 18 772 € de gains, pas
// 32 884 €. L'ancienne formule v4 (brut − min(mise, sorties)) ne
// déduisait que le capital explicitement restitué et laissait la
// mise des crédits-bail dans les gains : OBSOLÈTE.
export function positionGainsCents(
  flows: readonly EngineFlow[],
  nowMonth: number
): number {
  let net = 0;
  for (const flow of flows) {
    if (flow.month >= nowMonth) {
      continue;
    }
    net += flow.direction * flow.amountCents;
  }
  return net;
}
