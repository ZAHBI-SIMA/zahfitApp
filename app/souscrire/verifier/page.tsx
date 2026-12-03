import type { Metadata } from "next";
import Link from "next/link";
import { FunnelSteps } from "@/components/signup/signup-forms";
import { SIGNUP_TTL_HOURS } from "@/modules/signup/signup.service";

export const metadata: Metadata = { title: "Consultez vos e-mails", robots: { index: false } };

/** Étape 2 : le lien est parti. Même écran que l'adresse soit déjà connue ou non. */
export default function CheckMailPage() {
  return (
    <>
      <FunnelSteps current={2} />
      <div className="mx-auto flex max-w-lg flex-col gap-4 rounded-xl border bg-card p-6">
        <h1 className="text-2xl font-semibold tracking-tight">Consultez vos e-mails</h1>
        <p>
          Nous venons de vous envoyer un lien. Ouvrez-le pour choisir votre mot de passe : votre salle sera créée à ce
          moment-là.
        </p>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Le lien est valable {SIGNUP_TTL_HOURS} heures et ne sert qu&apos;une fois.</li>
          <li>Rien reçu après quelques minutes ? Regardez dans les courriers indésirables.</li>
        </ul>
        <Link href="/souscrire" className="text-sm text-brand hover:underline">
          Corriger mon adresse ou renvoyer un lien
        </Link>
      </div>
    </>
  );
}
