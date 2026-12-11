"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Logo } from "@/components/shell/logo";
import { Button } from "@/components/ui/button";

/**
 * Filet de sécurité de toutes les pages : une erreur serveur (base
 * indisponible, par exemple) affiche ce message au lieu d'une page blanche.
 * Le détail technique reste dans le journal du serveur, jamais à l'écran.
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-5 px-6 py-16 text-center">
      <Logo />
      <h1 className="text-xl font-semibold text-balance">Le service est momentanément indisponible</h1>
      <p className="text-sm text-muted-foreground text-pretty">
        Nous n&apos;avons pas pu afficher cette page. Réessayez dans quelques instants ; si le problème continue,
        consultez l&apos;état du service.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button onClick={() => retry()}>Réessayer</Button>
        <Button variant="outline" nativeButton={false} render={<Link href="/statut" />}>
          État du service
        </Button>
      </div>
    </main>
  );
}
