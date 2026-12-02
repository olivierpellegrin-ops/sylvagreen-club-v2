"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Rafraîchissement périodique de l'écran projetable (BO-8) : la
// barrière d'étape évolue en direct pendant la pause de position ;
// sans WebSocket, la page se rafraîchit toute seule à intervalle
// fixe (router.refresh re-render la page serveur).

export default function AutoRefresh({ intervalMs }: { intervalMs: number }) {
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => router.refresh(), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs, router]);

  return null;
}
