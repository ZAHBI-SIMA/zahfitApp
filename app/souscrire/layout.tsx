import Link from "next/link";
import { Logo } from "@/components/shell/logo";

/** Cadre du tunnel de souscription : aucune navigation qui détourne du but. */
export default function SubscribeLayout({ children }: LayoutProps<"/souscrire">) {
  return (
    <div className="flex flex-1 flex-col bg-muted">
      <header className="flex items-center justify-between bg-[var(--brand-navy)] px-4 py-4 text-white sm:px-8">
        <Link href="/" aria-label="Accueil ZAHFIT">
          <Logo />
        </Link>
        <Link href="/connexion" className="text-sm underline-offset-4 hover:underline">
          Se connecter
        </Link>
      </header>
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
