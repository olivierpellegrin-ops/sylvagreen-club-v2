"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { z } from "zod";

import {
  confirmPlayerStep,
  passPlayerStep,
  removePosition,
  takePosition,
  unlockCurrentStep,
} from "@/lib/orders";
import { requirePlayer } from "@/lib/player";
import { bumpRevision } from "@/lib/realtime";

// Actions de la passation d'ordre (brique S6, spec §4.1) : écran FO-3
// (confirmation d'ordre), panier de l'étape et bouton unique du
// bandeau d'étapes (« Valider / Éditer / Je passe », spec §3.3).
// Server Actions uniquement, aucune API d'écriture ouverte.

const dealIdSchema = z.string().min(1, "Affaire requise.");
// Destination après l'ordre : catalogue par défaut, fiche affaire en
// édition (S10g) — chemins internes uniquement (pas d'URL ouverte).
const redirectToSchema = z
  .string()
  .refine((value) => value === "/" || value.startsWith("/affaires/"));
const percentageSchema = z.coerce
  .number()
  .int()
  .refine(
    (value) => value >= 10 && value <= 100 && value % 10 === 0,
    "Part invalide : pourcentage de 10 % à 100 % par tranches de 10."
  );

function revalidatePlayerPages() {
  revalidatePath("/");
  revalidatePath("/portefeuille");
}

// Confirmation d'ordre (FO-3) : crée la position (le joueur détient
// son jeton de saisie, S6d) et ramène au catalogue (panier visible).
// En édition (S10g), la position existante est mise à jour et le
// joueur revient sur la fiche de l'affaire, position à jour.
export async function takePositionAction(formData: FormData): Promise<void> {
  const parsed = dealIdSchema.safeParse(formData.get("dealId"));
  if (!parsed.success) {
    redirect("/");
  }
  const pct = percentageSchema.safeParse(formData.get("percentage"));
  if (!pct.success) {
    redirect("/affaires/" + parsed.data);
  }
  const next = redirectToSchema.safeParse(formData.get("redirectTo"));
  const { membership } = await requirePlayer();
  const result = await takePosition(membership.id, parsed.data, pct.data);
  await bumpRevision(membership.sessionId);
  revalidatePlayerPages();
  revalidatePath("/affaires/" + parsed.data);
  if (!result.ok) {
    // L'écran d'ordre a déjà filtré les cas bloquants ; un échec ici
    // (concurrence, affaire close entre-temps) ramène à la fiche.
    redirect("/affaires/" + parsed.data);
  }
  redirect(next.success ? next.data : "/");
}

// Retrait d'une position du panier (tant que l'étape est ouverte),
// puis retour direct au catalogue : le joueur retouche son panier
// depuis la liste des affaires, pas depuis la fiche.
export async function removePositionAction(formData: FormData): Promise<void> {
  const parsed = dealIdSchema.safeParse(formData.get("dealId"));
  if (!parsed.success) {
    return;
  }
  const { membership } = await requirePlayer();
  await removePosition(membership.id, parsed.data);
  await bumpRevision(membership.sessionId);
  revalidatePlayerPages();
  redirect("/");
}

// « Valider mes positions » : confirmation du panier du joueur sur
// l'étape courante (barrière niveau 1).
export async function confirmStepAction(): Promise<void> {
  const { membership } = await requirePlayer();
  await confirmPlayerStep(membership.id);
  await bumpRevision(membership.sessionId);
  revalidatePlayerPages();
}

// « Je passe cette étape » : action secondaire du bouton unique.
export async function passStepAction(): Promise<void> {
  const { membership } = await requirePlayer();
  await passPlayerStep(membership.id);
  await bumpRevision(membership.sessionId);
  revalidatePlayerPages();
}

// « Éditer mes positions » (déverrouille après confirmation) ou
// « Reprendre mes positions » (après un « Je passe »).
export async function unlockStepAction(): Promise<void> {
  const { membership } = await requirePlayer();
  await unlockCurrentStep(membership.id);
  await bumpRevision(membership.sessionId);
  revalidatePlayerPages();
}
