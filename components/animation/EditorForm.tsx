"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import {
  buildStandardSchedule,
  standardPartCents,
  type StandardDealType,
} from "@/lib/engine/schedule";
import { euros } from "@/lib/format";

import BoShell from "@/components/animation/BoShell";
import BoTabs from "@/components/animation/BoTabs";
import PendingButton from "@/components/PendingButton";

// Éditeur d'affaires (maquette BO-10), disposition fidèle : carte
// d'identité, calibrage et script d'événements en trois encadrés,
// échéancier rendu en mini-Gantt à pistes (blocs de phases,
// événements épinglés). Le calibrage et le Gantt se recalculent en
// direct à la saisie ; « Enregistrer l'affaire » crée l'affaire
// complète dans la session de l'animateur.

const TYPE_OPTIONS: ReadonlyArray<{
  value: StandardDealType;
  label: string;
}> = [
  { value: "CREDIT_BAIL", label: "Crédit-bail location/cession" },
  { value: "CAPITAL", label: "Prise de capital" },
  { value: "PRET_PARTICIPATIF", label: "Prêt participatif" },
];

const EVENT_TYPES = ["RETARD", "DEFAUT", "SINISTRE", "SUCCES", "SORTIE"] as const;
const TRANSFORMS = ["DELAY", "SUSPEND", "REDUCE", "INCREASE", "CLOSE"] as const;

const TRANSFORM_LABELS: Record<string, string> = {
  DELAY: "décaler (mois)",
  SUSPEND: "suspendre (mois)",
  REDUCE: "réduire (%)",
  INCREASE: "augmenter (%)",
  CLOSE: "clôturer",
};

// Couleur de pastille du script selon le type d'événement (code
// couleur maquette : orange = aléa retardant, rouge = perte
// ponctuelle, vert = succès / sortie).
const EVENT_PILL: Record<string, string> = {
  RETARD: "pill-ev-o",
  SUSPEND: "pill-ev-o",
  DEFAUT: "pill-ev-r",
  SINISTRE: "pill-ev-r",
  SUCCES: "pill-ev-g",
  SORTIE: "pill-ev-g",
};

interface EventDraft {
  anchor: string;
  type: string;
  label: string;
  transform: string;
  param: string;
}

function emptyEvent(anchor: string): EventDraft {
  return { anchor, type: "", label: "", transform: "DELAY", param: "" };
}

// Piste du mini-Gantt : une phase de l'échéancier standard.
interface Piste {
  label: string;
  start: number;
  end: number;
  cls: string;
  text?: string;
}

// Événement prérempli de l'éditeur (passe S10n) : l'édition et la
// duplication d'une affaire existante rechargent son script (jusqu'à
// trois transformations, calibrage de l'éditeur).
export interface EditorInitialEvent {
  anchor: string;
  type: string;
  label: string;
  transform: string;
  param: string;
}

// Carte d'identité + calibrage préremplis (passe S10n) : édition
// (?id=…) ou duplication (?duplicate=…) d'une affaire existante.
export interface EditorInitial {
  name: string;
  beneficiary: string;
  type: StandardDealType;
  activityDescription: string;
  assetDescription: string;
  credibilityNote: number;
  riskProfile: string;
  isCoupDeCoeur: boolean;
  amountEuros: number;
  durationMonths: number;
  expectedTriPercent: number;
  appearAtStep: number;
  events: EditorInitialEvent[];
}

export default function EditorForm({
  action,
  initial,
  subtitle,
  submitLabel,
}: {
  action: (formData: FormData) => Promise<void>;
  // Valeurs de préremplissage (édition / duplication) ; omises =
  // brouillon de démonstration.
  initial?: EditorInitial;
  // Titre du bandeau (mode édition / copie) ; défaut brouillon.
  subtitle?: string;
  // Libellé du bouton de soumission selon le mode.
  submitLabel?: string;
}) {
  // Brouillon de démonstration prérempli (maquette BO-10) :
  // l'animateur repart d'une carte crédible et ajuste tout.
  const [type, setType] = useState<StandardDealType>(
    initial?.type ?? "CREDIT_BAIL"
  );
  const [amountEuros, setAmountEuros] = useState(
    initial?.amountEuros ?? 465000
  );
  const [durationMonths, setDurationMonths] = useState(
    initial?.durationMonths ?? 60
  );
  const [triPercent, setTriPercent] = useState(initial?.expectedTriPercent ?? 11.8);
  const [events, setEvents] = useState<EventDraft[]>(() => {
    if (initial) {
      const drafts = initial.events.slice(0, 3).map((event) => ({ ...event }));
      while (drafts.length < 3) {
        drafts.push(emptyEvent("52"));
      }
      return drafts;
    }
    return [
      {
        anchor: "14",
        type: "RETARD",
        label: "Retard de pièces détachées (aléa bénin)",
        transform: "DELAY",
        param: "2",
      },
      {
        anchor: "38",
        type: "SINISTRE",
        label: "Incident de séchage (perte ponctuelle)",
        transform: "REDUCE",
        param: "20",
      },
      emptyEvent("52"),
    ];
  });

  // Calibrage moteur (convention S5) : en crédit-bail, le montant
  // souscrit est l'acompte du montage (10 % de l'équipement) ; en
  // capital ou participatif, la levée ou le prêt saisi.
  const targetCents = Math.round(
    type === "CREDIT_BAIL" ? amountEuros * 10 : amountEuros * 100
  );
  const partCents = standardPartCents(targetCents);
  const miseCents = type === "CREDIT_BAIL" ? partCents * 2 : partCents;

  const schedule = useMemo(
    () =>
      buildStandardSchedule({
        type,
        targetAmountCents: targetCents,
        expectedTriPercent: triPercent,
        durationMonths,
      }),
    [type, targetCents, triPercent, durationMonths]
  );

  // Pistes du mini-Gantt, calculées depuis l'échéancier standard.
  const pistes = useMemo<Piste[]>(() => {
    if (schedule.length === 0) return [];
    const byPhase = (phase: string) =>
      schedule.filter((entry) => entry.phase === phase);
    const extent = (phase: string) => {
      const list = byPhase(phase);
      if (list.length === 0) return null;
      const start = Math.min(...list.map((entry) => entry.monthIndex));
      const end = Math.max(...list.map((entry) => entry.monthIndex)) + 1;
      return { start, end, count: list.length, amount: list[0].amountCents };
    };
    const out: Piste[] = [];
    const acomptes = extent("ACOMPTE");
    if (acomptes) {
      out.push({
        label: "Acomptes de fabrication 30/20/20/20/10",
        start: acomptes.start,
        end: acomptes.end,
        cls: "ph-fab",
        text: `M${acomptes.start}-M${acomptes.end - 1}`,
      });
    }
    const avancement = extent("AVANCEMENT");
    if (avancement) {
      out.push({
        label: "Loyers d'avancement",
        start: avancement.start,
        end: avancement.end,
        cls: "ph-ms",
        text: "sur encours débloqué",
      });
    }
    const loyers = extent("LOYER");
    if (loyers) {
      out.push({
        label: `${loyers.count} loyers pleins`,
        start: loyers.start,
        end: loyers.end,
        cls: "ph-loy",
        text: `${euros(loyers.amount)} /mois (base part 10 % : ${euros(
          Math.round((loyers.amount * partCents) / targetCents)
        )})`,
      });
    }
    const vr = extent("VR") ?? extent("SORTIE");
    if (vr) {
      out.push({
        label:
          type === "CREDIT_BAIL"
            ? "Option de cession (VR ≈ 2 %)"
            : "Sortie à l'échéance",
        start: vr.start,
        end: vr.end,
        cls: "ph-vr",
      });
    }
    return out;
  }, [schedule, partCents, targetCents, type]);

  const loyersPiste = pistes.find((piste) => piste.cls === "ph-loy");
  const evenementsSurLoyers = events.filter((event) => {
    if (!event.type || !loyersPiste) return false;
    const anchor = Number(event.anchor);
    return (
      Number.isFinite(anchor) &&
      anchor >= loyersPiste.start &&
      anchor <= loyersPiste.end
    );
  });

  const amountLabel =
    type === "CREDIT_BAIL"
      ? "Montant de l'équipement (€ HT)"
      : type === "CAPITAL"
        ? "Montant de la levée (€)"
        : "Montant du prêt (€)";

  function updateEvent(index: number, patch: Partial<EventDraft>) {
    setEvents((current) =>
      current.map((event, i) => (i === index ? { ...event, ...patch } : event))
    );
  }

  const scale = Math.max(durationMonths, 1);
  const pos = (month: number) => (month / scale) * 100;

  return (
    <form action={action} className="anim-page bo-host">
      <BoShell
        subtitle={subtitle ?? "Éditeur d'affaires — brouillon « VOGEL »"}
        actions={
          <>
            <Link href="/animation/affaires" className="bo-btn ghost small">
              Annuler
            </Link>
            <PendingButton type="submit" className="bo-btn small">
              {submitLabel ?? "Enregistrer l'affaire"}
            </PendingButton>
          </>
        }
      >
        <BoTabs active="editeur" />

        <div className="ed-grid3">
          <section className="card">
            <h2 className="card-t">Carte d&apos;identité</h2>
            <label className="field">
              Nom de l&apos;affaire
              <input
                name="name"
                required
                minLength={3}
                defaultValue={
                  initial?.name ?? "Séchoir haute température — Scierie VOGEL"
                }
              />
            </label>
            <label className="field">
              Bénéficiaire
              <input
                name="beneficiary"
                required
                minLength={3}
                defaultValue={initial?.beneficiary ?? "Scierie VOGEL (scierie, Vosges)"}
              />
            </label>
            <label className="field">
              Type de produit
              <select
                name="type"
                value={type}
                onChange={(event) => setType(event.target.value as StandardDealType)}
              >
                {TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Descriptif de l&apos;activité
              <textarea
                name="activityDescription"
                rows={3}
                defaultValue={initial?.activityDescription ?? "Scierie vosgienne, 12 salariés, CA 3,2 M€."}
              />
            </label>
            <label className="field">
              Descriptif de l&apos;équipement
              <textarea
                name="assetDescription"
                rows={3}
                defaultValue={initial?.assetDescription ?? "Séchoir 60 t/an, livraison 8 mois."}
              />
            </label>
            <div className="ed-row">
              <label className="field">
                Note de crédibilité /20
                <input
                  name="credibilityNote"
                  type="number"
                  min={0}
                  max={20}
                  step={1}
                  required
                  defaultValue={initial?.credibilityNote ?? 16}
                />
              </label>
              <label className="field">
                Risque
                <select name="riskProfile" defaultValue={initial?.riskProfile ?? "A"}>
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                </select>
              </label>
              <label className="field field-checkbox">
                Coup de cœur
                <input
                  type="checkbox"
                  name="isCoupDeCoeur"
                  defaultChecked={initial?.isCoupDeCoeur ?? false}
                />
              </label>
            </div>
          </section>

          <section className="card">
            <h2 className="card-t">Calibrage</h2>
            <label className="field">
              {amountLabel}
              <input
                name="amountEuros"
                type="number"
                min={1}
                step={100}
                required
                value={amountEuros}
                onChange={(event) => setAmountEuros(Number(event.target.value) || 0)}
              />
            </label>
            <div className="ed-row">
              <label className="field">
                Durée (mois)
                <input
                  name="durationMonths"
                  type="number"
                  min={12}
                  max={360}
                  step={1}
                  required
                  value={durationMonths}
                  onChange={(event) =>
                    setDurationMonths(Number(event.target.value) || 0)
                  }
                />
              </label>
              <label className="field">
                TRI visé (%)
                <input
                  name="expectedTriPercent"
                  type="number"
                  min={0}
                  max={60}
                  step={0.1}
                  required
                  value={triPercent}
                  onChange={(event) => setTriPercent(Number(event.target.value) || 0)}
                />
              </label>
            </div>
            <label className="field">
              Apparition au catalogue
              <select
                name="appearAtStep"
                defaultValue={String(initial?.appearAtStep ?? 1)}
              >
                <option value="0">É1 — départ de session</option>
                <option value="1">É2 (entrante)</option>
                <option value="2">É3 (programmée)</option>
                <option value="3">É4 (programmée)</option>
                <option value="4">É5 (programmée)</option>
              </select>
            </label>
            <table className="fin-table ed-kv-table">
              <tbody>
                <tr>
                  <td>Montant souscrit (acompte du montage / levée)</td>
                  <td className="r">
                    <b>{euros(targetCents)}</b>
                  </td>
                </tr>
                <tr>
                  <td>Part par souscripteur</td>
                  <td className="r">
                    <b>{euros(partCents)}</b>
                    {type === "CREDIT_BAIL" ? " (10 % de l'acompte)" : ""}
                  </td>
                </tr>
                <tr>
                  <td>Mise engagée par joueur</td>
                  <td className="r">
                    <b>{euros(miseCents)}</b>
                    {type === "CREDIT_BAIL" ? " (le double de la part)" : ""}
                  </td>
                </tr>
                <tr>
                  <td>Clôture</td>
                  <td className="r">complétion à 100 % = close</td>
                </tr>
              </tbody>
            </table>
          </section>

          <section className="card">
            <h2 className="card-t">Script d&apos;événements</h2>
            <div className="ed-pills">
              {events.map((event, index) =>
                event.type ? (
                  <span
                    key={index}
                    className={`pill ${EVENT_PILL[event.type] ?? ""}`}
                  >
                    E{index + 1} · M+{event.anchor || "?"} :{" "}
                    {event.label || event.type}
                  </span>
                ) : null
              )}
            </div>
            <p className="muted small" style={{ margin: "0 0 8px" }}>
              Chaque événement est une transformation de l&apos;échéancier
              (décaler / suspendre / réduire / augmenter / clôturer), jamais
              un chiffre brut. Le dosage global de la session reste « plutôt
              favorable avec pertes ponctuelles ».
            </p>
            {events.map((event, index) => (
              <div className="ed-ev" key={index}>
                <span className="ed-ev-n">E{index + 1}</span>
                <label className="field">
                  Mois (M+)
                  <input
                    name={`ev${index + 1}Anchor`}
                    type="number"
                    min={0}
                    max={360}
                    value={event.anchor}
                    onChange={(e) => updateEvent(index, { anchor: e.target.value })}
                  />
                </label>
                <label className="field">
                  Type
                  <select
                    name={`ev${index + 1}Type`}
                    value={event.type}
                    onChange={(e) => updateEvent(index, { type: e.target.value })}
                  >
                    <option value="">(aucun)</option>
                    {EVENT_TYPES.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Transformation
                  <select
                    name={`ev${index + 1}Transform`}
                    value={event.transform}
                    onChange={(e) => updateEvent(index, { transform: e.target.value })}
                  >
                    {TRANSFORMS.map((value) => (
                      <option key={value} value={value}>
                        {TRANSFORM_LABELS[value]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Paramètre
                  <input
                    name={`ev${index + 1}Param`}
                    type="number"
                    min={0}
                    max={120}
                    step={1}
                    value={event.param}
                    onChange={(e) => updateEvent(index, { param: e.target.value })}
                  />
                </label>
                <label className="field ed-ev-label">
                  Libellé révélé aux joueurs
                  <input
                    name={`ev${index + 1}Label`}
                    value={event.label}
                    onChange={(e) => updateEvent(index, { label: e.target.value })}
                    placeholder="Ex. Le fournisseur annonce un retard de livraison."
                  />
                </label>
              </div>
            ))}
          </section>
        </div>

        <section className="card">
          <h2 className="card-t">
            Échéancier (mini-Gantt) — {durationMonths} mois
          </h2>
          {pistes.length === 0 ? (
            <p className="muted" style={{ margin: 0 }}>
              Calibrage incomplet : saisissez un montant et une durée pour
              générer l&apos;échéancier standard.
            </p>
          ) : (
            <div className="gantt">
              {pistes.map((piste) => (
                <div className="g-row" key={piste.label}>
                  <div>
                    {piste.cls === "ph-loy" ? <b>{piste.label}</b> : piste.label}
                    {piste.cls === "ph-loy" && evenementsSurLoyers.length > 0
                      ? " "
                      : ""}
                    {piste.cls === "ph-loy"
                      ? evenementsSurLoyers.map((event, index) => (
                          <span className="ev" key={index}>
                            E{events.indexOf(event) + 1} :{" "}
                            {event.type.toLowerCase()}
                          </span>
                        ))
                      : null}
                  </div>
                  <div className="g-track">
                    <i
                      className={piste.cls}
                      style={{
                        left: `${pos(piste.start)}%`,
                        width: `${Math.max(pos(piste.end) - pos(piste.start), 1.5)}%`,
                      }}
                    >
                      {piste.text ?? ""}
                    </i>
                  </div>
                </div>
              ))}
              <div className="g-months">
                <div></div>
                <div>
                  {[0, 1, 2, 3, 4].map((index) => (
                    <span key={index} style={{ marginLeft: index === 0 ? 0 : "17%" }}>
                      M{Math.round((scale * index) / 4)}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
          <p className="muted small" style={{ margin: "10px 0 0" }}>
            Une affaire d&apos;apparition au jalon courant est immédiatement
            proposée aux joueurs ; une affaire d&apos;un jalon futur reste
            programmée et s&apos;ouvrira automatiquement le moment venu.
            L&apos;échéancier complet reste ajustable ensuite, affaire par
            affaire.
          </p>
        </section>
      </BoShell>
    </form>
  );
}
