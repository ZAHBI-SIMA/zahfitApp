import { existsSync } from "node:fs";
import { join } from "node:path";
import Image from "next/image";
import Link from "next/link";
import { Logo } from "@/components/shell/logo";
import { cn } from "@/lib/utils";

/**
 * Photo de fond (dossier `public/`). Changer ce chemin suffit à changer le décor.
 * La photo actuelle porte un filigrane : elle reste hors du dépôt public, donc
 * absente en production. Sans le fichier, le fond bleu marine reste seul au
 * lieu de demander une image inexistante (erreur 404).
 */
const BACKGROUND = "/salles fitness.jpg";
const backgroundDisponible = existsSync(join(process.cwd(), "public", BACKGROUND));

/** Habillage commun des cartes et des champs posés sur la photo. */
const PANEL = cn(
  "[&_[data-slot=card]]:rounded-2xl [&_[data-slot=card]]:bg-card/95 [&_[data-slot=card]]:backdrop-blur-xl",
  "[&_[data-slot=card]]:shadow-2xl [&_[data-slot=card]]:shadow-black/40 [&_[data-slot=card]]:ring-white/25",
  "[&_[data-slot=card]]:[--card-spacing:--spacing(6)] sm:[&_[data-slot=card]]:[--card-spacing:--spacing(8)]",
  "[&_[data-slot=card-title]]:text-2xl [&_[data-slot=card-title]]:font-semibold [&_[data-slot=card-title]]:tracking-tight",
  "[&_input[data-slot=input]]:h-12 [&_input[data-slot=input]]:rounded-xl [&_input[data-slot=input]]:bg-background",
  "[&_input[data-slot=input]:not(:focus-visible)]:border-foreground/20",
  "[&_button[type=submit]]:h-12 [&_button[type=submit]]:rounded-xl [&_button[type=submit]]:bg-brand [&_button[type=submit]]:text-base",
  "[&_button[type=submit]]:font-semibold [&_button[type=submit]]:text-brand-foreground",
  "[&_button[type=submit]:hover]:bg-brand/90",
);

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="relative isolate flex min-h-dvh flex-1 flex-col items-center justify-center gap-7 px-4 py-10">
      {/* Décor fixe : il couvre tout l'écran, même quand le formulaire fait défiler la page. */}
      <div aria-hidden className="fixed inset-0 -z-10 bg-(--brand-navy)">
        {backgroundDisponible && (
          <Image
            src={BACKGROUND}
            alt=""
            fill
            // En portrait, « couvrir » agrandit l'image au-delà de la largeur de l'écran.
            sizes="(max-aspect-ratio: 137/100) 137vh, 100vw"
            loading="eager"
            fetchPriority="high"
            className="object-cover"
          />
        )}
        {/* Voile bleu marine : le texte reste lisible quelle que soit la photo. */}
        <div className="absolute inset-0 bg-linear-to-b from-(--brand-navy)/85 via-(--brand-navy)/65 to-slate-950/90" />
      </div>

      <header className="flex flex-col items-center gap-2 text-center text-white">
        <Link
          href="/"
          aria-label="Accueil ZAHFIT"
          className="rounded-lg px-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <Logo className="text-2xl" />
        </Link>
        <p className="text-sm text-white/85">Chaque entrée vérifiée. Chaque abonnement suivi.</p>
      </header>

      <main
        className={cn(
          "w-full max-w-md motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-500",
          PANEL,
        )}
      >
        {children}
      </main>

      <footer className="flex flex-col items-center gap-3 text-center text-sm text-white/85">
        <p>
          Votre salle n&apos;est pas encore sur ZAHFIT&nbsp;?{" "}
          <Link href="/souscrire" className="whitespace-nowrap font-semibold text-white underline underline-offset-4">
            Ouvrir ma salle
          </Link>
        </p>
        <p className="text-xs text-white/60">ZAHFIT, par ZahDigit</p>
      </footer>
    </div>
  );
}
