import { existsSync } from "node:fs";
import { join } from "node:path";
import { CalendarClock, Check, QrCode, Wallet, X } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { Pricing } from "@/components/marketing/pricing";
import { Logo } from "@/components/shell/logo";
import { Button } from "@/components/ui/button";
import type { SaasFeature } from "@/lib/generated/prisma/enums";
import { cn } from "@/lib/utils";
import { BILLING_RULES } from "@/modules/billing/billing.rules";
import { FEATURE_LABELS } from "@/modules/saas/features";

export const metadata: Metadata = {
  title: { absolute: "ZAHFIT — Logiciel de gestion de salle de sport en Côte d'Ivoire" },
  description:
    "Adhérents, abonnements, caisse, paiements Mobile Money et contrôle d'accès QR Code. Ouvrez votre salle en ligne : premier mois offert, sans frais d'installation.",
};

/**
 * Page de vente, tête du tunnel : un seul objectif (ouvrir sa salle), des
 * preuves tirées du produit, aucun témoignage ni chiffre inventé. Les prix
 * sont lus en direct ; les conditions viennent des règles de facturation.
 */
export default function SalesPage() {
  return (
    <div className="flex flex-1 flex-col pb-20 md:pb-0">
      <Hero />
      <main className="flex flex-col">
        <Problems />
        <Benefits />
        <Steps />
        <section id="tarifs" className="scroll-mt-4 bg-muted px-5 py-16 sm:px-8" aria-labelledby="titre-tarifs">
          <div className="mx-auto max-w-6xl">
            <SectionTitle id="titre-tarifs" title="Choisissez le forfait de votre salle">
              Vous ne payez que votre abonnement, au mois ou à l&apos;année. Le premier mois est offert dans les deux cas.
            </SectionTitle>
            <Suspense fallback={<p className="text-center text-sm text-muted-foreground">Chargement des forfaits…</p>}>
              <Pricing />
            </Suspense>
            <p className="mx-auto mt-8 max-w-2xl text-center text-sm text-muted-foreground">
              Aucun frais d&apos;installation, rien à payer à l&apos;envoi du formulaire. La première facture arrive après les{" "}
              {BILLING_RULES.trialDays} jours offerts et se règle sous {BILLING_RULES.paymentTermsDays} jours.
            </p>
          </div>
        </section>
        <Questions />
        <FinalCall />
      </main>
      <footer className="flex flex-col items-center gap-2 px-6 py-8 text-center text-sm text-muted-foreground">
        <p>ZAHFIT · par ZahDigit</p>
        <p className="flex flex-wrap justify-center gap-4">
          <Link href="/connexion" className="hover:underline">
            Se connecter
          </Link>
          <Link href="/statut" className="hover:underline">
            État du service
          </Link>
        </p>
        <p>Vous êtes adhérent d&apos;une salle ? Inscrivez-vous depuis la page de votre salle.</p>
      </footer>
      {/* Sur téléphone, l'action reste sous le pouce pendant la lecture. */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 p-3 backdrop-blur md:hidden">
        <CallToAction className="w-full" />
      </div>
    </div>
  );
}

function CallToAction({ className }: { className?: string }) {
  return (
    <Button
      nativeButton={false}
      render={<Link href="/souscrire" />}
      className={cn("h-12 bg-brand px-7 text-base font-semibold text-brand-foreground hover:bg-brand/90", className)}
    >
      Ouvrir ma salle
    </Button>
  );
}

function SectionTitle({ id, title, children }: { id: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto mb-10 max-w-2xl text-center">
      <h2 id={id} className="text-2xl font-bold tracking-tight text-balance sm:text-3xl">
        {title}
      </h2>
      {children && <p className="mt-3 text-muted-foreground">{children}</p>}
    </div>
  );
}

/**
 * Photo de fond du hero (dossier `public/`). Changer ce chemin suffit à changer la photo.
 * Les photos actuelles portent un filigrane : elles restent hors du dépôt
 * public, donc absentes en production. Sans le fichier, le hero garde son
 * fond uni au lieu de demander une image inexistante (erreur 404).
 */
const HERO_PHOTO = "/sallefitnne.jpg";
const heroPhotoDisponible = existsSync(join(process.cwd(), "public", HERO_PHOTO));

function Hero() {
  const reassurances = [
    "Premier mois offert",
    "Aucun frais d'installation",
    "Sans carte bancaire",
    "Souscription 100 % en ligne",
  ];
  return (
    <header className="relative isolate overflow-hidden bg-[var(--brand-navy)] text-white">
      <div aria-hidden className="absolute inset-0 -z-10">
        {heroPhotoDisponible && (
          <Image
            src={HERO_PHOTO}
            alt=""
            fill
            // Sur téléphone le hero est plus haut que large : la photo y est agrandie.
            sizes="(max-width: 1023px) 1500px, 100vw"
            loading="eager"
            fetchPriority="high"
            className="object-cover"
          />
        )}
        {/* Voile dense sous le texte, plus léger là où la salle doit se voir. */}
        <div className="absolute inset-0 bg-linear-to-b from-(--brand-navy)/92 via-(--brand-navy)/78 to-(--brand-navy)/60 lg:bg-linear-to-r lg:from-(--brand-navy)/95 lg:via-(--brand-navy)/82 lg:to-(--brand-navy)/25" />
        {/* Le plafond est très clair : les liens du haut ont leur propre ombre. */}
        <div className="absolute inset-x-0 top-0 h-32 bg-linear-to-b from-(--brand-navy)/80 to-transparent" />
      </div>
      <nav className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5 sm:px-8" aria-label="Navigation">
        <Logo />
        <div className="flex items-center gap-5 text-sm">
          <a href="#tarifs" className="underline-offset-4 hover:underline">
            Tarifs
          </a>
          <Link href="/connexion" className="underline-offset-4 hover:underline">
            Se connecter
          </Link>
        </div>
      </nav>
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-8 sm:px-8 lg:grid-cols-[1.15fr_1fr] lg:pb-24 lg:pt-14">
        <div className="flex flex-col items-start gap-6">
          <p className="text-sm font-semibold uppercase tracking-widest text-brand">
            Logiciel de salle de sport · Côte d&apos;Ivoire
          </p>
          <h1 className="text-4xl font-black leading-[1.05] tracking-tight text-balance sm:text-6xl">
            Chaque entrée vérifiée. Chaque abonnement suivi.
          </h1>
          <p className="max-w-xl text-lg text-white/80">
            ZAHFIT réunit vos adhérents, leurs abonnements, la caisse, le Mobile Money et le contrôle d&apos;accès par QR
            Code, sur le téléphone ou l&apos;ordinateur de l&apos;accueil.
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <CallToAction />
            <a href="#tarifs" className="text-sm font-medium underline underline-offset-4">
              Voir les forfaits et les prix
            </a>
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-white/80">
            {reassurances.map((item) => (
              <li key={item} className="flex items-center gap-1.5">
                <Check aria-hidden className="size-4 text-brand" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <Verdicts />
      </div>
    </header>
  );
}

/** Le produit en une image : ce que voit l'accueil quand quelqu'un se présente. */
function Verdicts() {
  return (
    <figure className="mx-auto flex w-full max-w-sm flex-col gap-3">
      <div className="rotate-1 rounded-2xl bg-emerald-700 p-5 shadow-2xl">
        <p className="flex items-center gap-2 text-2xl font-black">
          <Check aria-hidden className="size-7" /> ACCÈS AUTORISÉ
        </p>
        <p className="mt-2 text-sm">Abonnement mensuel en cours</p>
      </div>
      <div className="-rotate-1 rounded-2xl bg-red-700 p-5 shadow-2xl">
        <p className="flex items-center gap-2 text-2xl font-black">
          <X aria-hidden className="size-7" /> ACCÈS REFUSÉ
        </p>
        <p className="mt-2 text-sm">Abonnement expiré</p>
      </div>
      <figcaption className="mt-1 self-center rounded-lg bg-(--brand-navy)/85 px-3 py-1.5 text-center text-xs text-balance text-white backdrop-blur">
        Exemple d&apos;écran à l&apos;accueil, avec le module {FEATURE_LABELS.ACCESS_CONTROL}.
      </figcaption>
    </figure>
  );
}

function Problems() {
  const problems = [
    {
      icon: QrCode,
      title: "Des abonnements expirés continuent d'entrer",
      text: "Sans contrôle à la porte, une séance non payée passe inaperçue.",
    },
    {
      icon: Wallet,
      title: "La caisse du soir ne tombe pas juste",
      text: "Entre le cahier, les espèces et le Mobile Money, l'écart ne s'explique plus.",
    },
    {
      icon: CalendarClock,
      title: "Les renouvellements s'oublient",
      text: "Personne n'a le temps de relire la liste pour savoir qui arrive à échéance.",
    },
  ];
  return (
    <section className="px-5 py-16 sm:px-8" aria-labelledby="titre-problemes">
      <div className="mx-auto max-w-6xl">
        <SectionTitle id="titre-problemes" title="Chaque oubli est un revenu perdu" />
        <ul className="grid gap-8 md:grid-cols-3">
          {problems.map(({ icon: Icon, title, text }) => (
            <li key={title} className="border-t-4 border-brand pt-4">
              <Icon aria-hidden className="mb-3 size-7 text-brand" />
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/**
 * Chaque bénéfice nomme son module, jamais un forfait : la composition des
 * forfaits se règle dans la console et se lit dans le tableau des prix.
 */
const BENEFITS: { title: string; modules: SaasFeature[]; text: string }[] = [
  {
    title: "Seuls les abonnés à jour entrent",
    modules: ["ACCESS_CONTROL"],
    text: "QR Code du téléphone qui change en permanence, badge, ou QR de la salle. L'accueil continue de scanner même sans Internet.",
  },
  {
    title: "Chaque franc encaissé est tracé",
    modules: [],
    text: "Reçus numérotés en PDF, caisse ouverte et clôturée chaque jour, tout écart expliqué, dépenses suivies.",
  },
  {
    title: "Vos adhérents paient depuis leur téléphone",
    modules: ["ONLINE_PAYMENTS"],
    text: "Inscription et renouvellement en ligne par Mobile Money, avec le compte de paiement de votre salle.",
  },
  {
    title: "Les relances partent à votre place",
    modules: ["MESSAGING"],
    text: "Rappels d'échéance par WhatsApp ou SMS aux adhérents qui les acceptent.",
  },
  {
    title: "Vos cours se remplissent",
    modules: ["CLASSES"],
    text: "Planning, réservations depuis le téléphone, liste d'attente automatique et présences pointées par le coach.",
  },
  {
    title: "Vous savez ce que rapporte la salle",
    modules: ["ADVANCED_REPORTS", "SHOP"],
    text: "Statistiques détaillées, boutique avec stocks et tickets de vente.",
  },
];

function Benefits() {
  return (
    <section className="bg-[var(--brand-navy)] px-5 py-16 text-white sm:px-8" aria-labelledby="titre-benefices">
      <div className="mx-auto max-w-6xl">
        <h2 id="titre-benefices" className="mb-10 max-w-2xl text-2xl font-bold tracking-tight text-balance sm:text-3xl">
          Votre accueil sait quoi faire, et vous savez ce qui se passe
        </h2>
        <ul className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {BENEFITS.map((benefit) => (
            <li key={benefit.title}>
              <p className="text-xs font-semibold uppercase tracking-wider text-brand">
                {benefit.modules.map((m) => FEATURE_LABELS[m]).join(" · ") || "Dans tous les forfaits"}
              </p>
              <h3 className="mt-1 text-lg font-semibold">{benefit.title}</h3>
              <p className="mt-1 text-sm text-white/75">{benefit.text}</p>
            </li>
          ))}
        </ul>
        <div className="mt-10">
          <CallToAction />
        </div>
      </div>
    </section>
  );
}

function Steps() {
  const steps = [
    { title: "Choisissez votre forfait", text: "Indiquez le nom de votre salle et vos coordonnées." },
    { title: "Confirmez par e-mail", text: "Ouvrez le lien reçu et choisissez votre mot de passe : votre salle est créée aussitôt." },
    { title: "Mettez l'accueil au travail", text: "Importez vos adhérents depuis Excel, créez vos formules et encaissez." },
  ];
  return (
    <section className="px-5 py-16 sm:px-8" aria-labelledby="titre-etapes">
      <div className="mx-auto max-w-5xl">
        <SectionTitle id="titre-etapes" title="Votre salle en ligne en trois étapes">
          Sans attendre qu&apos;un commercial vous rappelle.
        </SectionTitle>
        <ol className="grid gap-8 md:grid-cols-3">
          {steps.map((step, index) => (
            <li key={step.title} className="flex gap-4 md:flex-col">
              <span
                aria-hidden
                className="grid size-11 shrink-0 place-items-center rounded-full bg-brand text-lg font-black text-brand-foreground"
              >
                {index + 1}
              </span>
              <div>
                <h3 className="font-semibold">{step.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const QUESTIONS: [question: string, answer: string][] = [
  [
    "Faut-il acheter du matériel ?",
    "Non. Un téléphone, une tablette ou un ordinateur suffit. Une douchette USB est possible, mais facultative.",
  ],
  [
    "Et si Internet coupe à l'accueil ?",
    "Le scan à l'accueil continue hors connexion et se synchronise au retour du réseau. Les paiements en ligne, eux, exigent une connexion.",
  ],
  [
    "J'ai déjà un fichier d'adhérents.",
    "Importez-le depuis Excel ou CSV : les lignes en erreur et les doublons sont signalés avant l'enregistrement.",
  ],
  [
    "Quand dois-je payer ZAHFIT ?",
    `Après le premier mois, offert (${BILLING_RULES.trialDays} jours). Chaque facture, mensuelle ou annuelle, se règle en Mobile Money sous ${BILLING_RULES.paymentTermsDays} jours. Il n'y a aucun frais d'installation.`,
  ],
  [
    "Mensuel ou annuel : quelle différence ?",
    `En annuel, la première année vous coûte ${BILLING_RULES.annualDiscountMonths} mois de moins : vous en payez ${12 - BILLING_RULES.annualDiscountMonths} au lieu de 12. À partir de la deuxième année, l'abonnement annuel vaut 12 mois.`,
  ],
  [
    "Que se passe-t-il si une facture reste impayée ?",
    `Après ${BILLING_RULES.readOnlyAfterDays} jours de retard, votre équipe consulte sans pouvoir modifier ; après ${BILLING_RULES.suspendAfterDays} jours, l'accès est suspendu. Vos données sont conservées et le paiement rétablit l'accès.`,
  ],
  ["Puis-je changer de forfait ou de formule ?", "Oui. Demandez-le à ZahDigit depuis la rubrique Support de votre espace."],
  [
    "Mes données sont-elles séparées des autres salles ?",
    "Oui. Chaque salle n'accède qu'à ses propres données, et la base de données elle-même l'impose.",
  ],
];

function Questions() {
  return (
    <section className="px-5 py-16 sm:px-8" aria-labelledby="titre-questions">
      <div className="mx-auto max-w-3xl">
        <SectionTitle id="titre-questions" title="Les questions des gérants" />
        <div className="divide-y border-y">
          {QUESTIONS.map(([question, answer]) => (
            <details key={question} className="group py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                {question}
                <span aria-hidden className="text-2xl leading-none text-brand group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="mt-2 text-sm text-muted-foreground">{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function FinalCall() {
  return (
    <section className="bg-[var(--brand-navy)] px-5 py-16 text-center text-white sm:px-8" aria-labelledby="titre-final">
      <h2 id="titre-final" className="mx-auto max-w-2xl text-3xl font-black tracking-tight text-balance">
        Demain matin, votre accueil peut scanner au lieu de chercher dans un cahier
      </h2>
      <p className="mx-auto mt-3 max-w-xl text-white/80">
        Premier mois offert, sans frais d&apos;installation. Vous ouvrez votre salle vous-même.
      </p>
      <div className="mt-6">
        <CallToAction />
      </div>
    </section>
  );
}
