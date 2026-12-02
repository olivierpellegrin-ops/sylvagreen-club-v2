import { NextResponse } from "next/server";

import { prisma } from "@/lib/db";
import { loginSchema } from "@/lib/schemas";

// Étape 1 du front office FO0 : le joueur saisit le code d'invitation
// de la session et son email. Cette route indique s'il s'agit d'une
// connexion (compte connu) ou d'une inscription (première connexion),
// sans créer rien : la création effective passe par l'authentification
// (lib/auth.ts), qui revalide tout.

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { status: "error", message: "Requête invalide." },
      { status: 400 }
    );
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        status: "error",
        message: parsed.error.issues[0]?.message ?? "Données invalides.",
      },
      { status: 400 }
    );
  }

  const code = parsed.data.code;
  const email = parsed.data.email.trim().toLowerCase();

  const clubSession = await prisma.clubSession.findUnique({
    where: { invitationCode: code },
  });
  if (!clubSession || !clubSession.isOpen) {
    return NextResponse.json(
      { status: "error", message: "Code d'invitation inconnu ou session fermée." },
      { status: 404 }
    );
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    return NextResponse.json({
      status: "register",
      sessionName: clubSession.name,
    });
  }

  return NextResponse.json({
    status: "login",
    sessionName: clubSession.name,
  });
}
