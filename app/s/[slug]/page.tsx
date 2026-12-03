import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { PublicSections, sectionAnchor } from "@/components/public/public-sections";
import { Logo } from "@/components/shell/logo";
import { TenantLogoImage, logoUrl } from "@/components/tenants/tenant-brand";
import { formatXof } from "@/lib/format";
import { formatDuration } from "@/lib/labels";
import { formatPhone } from "@/lib/phone";
import { loadPublicTenant } from "@/modules/payments/online.service";
import { DAYS, DAY_LABELS, readOpeningHours, readPublicLandingItems } from "@/modules/tenants/tenants.schema";

export const metadata: Metadata = { title: "Salle de sport" };

/** Vitrine publique d'une salle : présentation, horaires, formules, inscription en ligne. */
export default function PublicTenantPage({ params }: PageProps<"/s/[slug]">) {
  return (
    <Suspense fallback={<p className="p-8 text-sm text-muted-foreground">Chargement…</p>}>
      <PublicTenant params={params} />
    </Suspense>
  );
}

async function PublicTenant({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const data = await loadPublicTenant(slug);
  if (!data) notFound();
  const { tenant, plans } = data;
  const hours = readOpeningHours(tenant.openingHours);
  const landingItems = readPublicLandingItems(tenant.publicLandingSectionType, tenant.publicLandingItems);
  const landingSectionTitle = tenant.publicLandingSectionType === "FAQ" ? "Questions fréquentes" : "Témoignages";
  const landingSectionId = tenant.publicLandingSectionType === "FAQ" ? "questions" : "temoignages";
  const heroImageUrl = tenant.publicHeroImage ? `/api/public/${tenant.slug}/hero?v=${tenant.updatedAt.getTime()}` : null;
  const beforePlans = data.sections.filter((s) => s.placement === "BEFORE_PLANS");
  const afterPlans = data.sections.filter((s) => s.placement === "AFTER_PLANS");
  // La section FAQ / témoignages des paramètres, vide, s'efface derrière les sections de la salle.
  const showLanding = landingItems.length > 0 || data.sections.length === 0;
  const menuLinks = (sections: typeof data.sections) =>
    sections
      .filter((s) => s.showInMenu)
      .map((s) => (
        <a key={s.id} href={`#${sectionAnchor(s.id)}`} className="text-muted-foreground hover:text-foreground">
          {s.title}
        </a>
      ));

  return (
    <main className="flex flex-1 flex-col">
      <header className="sticky top-0 z-20 border-b bg-background/95 px-5 backdrop-blur sm:px-8">
        <div className="mx-auto flex min-h-16 max-w-6xl flex-wrap items-center justify-between gap-3 py-3">
          <Link href={`/s/${tenant.slug}`} className="flex items-center gap-3 font-semibold tracking-tight">
            {tenant.logo && <TenantLogoImage src={logoUrl(tenant.slug, tenant.logo.updatedAt)} name={tenant.name} />}
            {tenant.name}
          </Link>
          {/* Sur téléphone, une seule ligne défilante : l'en-tête fixe ne grossit pas avec les sections. */}
          <nav
            aria-label="Navigation principale"
            className="flex w-full items-center gap-x-5 gap-y-2 overflow-x-auto text-sm whitespace-nowrap sm:w-auto sm:flex-wrap sm:overflow-visible"
          >
            <a href="#a-propos" className="text-muted-foreground hover:text-foreground">
              À propos
            </a>
            {menuLinks(beforePlans)}
            <a href="#formules" className="text-muted-foreground hover:text-foreground">
              Formules
            </a>
            {menuLinks(afterPlans)}
            {showLanding && (
              <a href={`#${landingSectionId}`} className="text-muted-foreground hover:text-foreground">
                {landingSectionTitle}
              </a>
            )}
            {data.shopEnabled && (
              <Link href={`/s/${tenant.slug}/boutique`} className="font-medium text-primary hover:underline">
                Boutique
              </Link>
            )}
          </nav>
        </div>
      </header>

      <section className="relative isolate flex min-h-[440px] items-center justify-center overflow-hidden bg-primary px-6 py-20 text-center text-primary-foreground dark:bg-sidebar sm:min-h-[520px]">
        {heroImageUrl && <Image src={heroImageUrl} alt="" fill sizes="100vw" className="-z-10 object-cover" unoptimized priority />}
        <div className="absolute inset-0 -z-10 bg-gradient-to-br from-black/70 via-black/45 to-black/65" />
        <div className="relative z-10 mx-auto max-w-4xl">
          <p className="mb-3 text-sm font-medium uppercase tracking-[0.2em] opacity-90">
            {[tenant.address, tenant.commune, tenant.city].filter(Boolean).join(" · ") || "Salle de sport"}
          </p>
          <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
            {tenant.publicHeroTitle || `Atteignez vos objectifs avec ${tenant.name}`}
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-lg opacity-90">
            {tenant.description || "Découvrez nos formules et trouvez l'accompagnement qui vous convient."}
          </p>
          <a
            href="#formules"
            className="mt-8 inline-flex h-11 items-center justify-center rounded-lg bg-brand px-6 text-sm font-semibold text-brand-foreground hover:bg-brand/90"
          >
            Découvrir nos formules
          </a>
        </div>
      </section>

      <section id="a-propos" className="mx-auto w-full max-w-6xl px-6 py-14 sm:px-8 sm:py-20" aria-labelledby="a-propos-titre">
        <div className="max-w-3xl">
          <p className="mb-2 text-sm font-medium uppercase tracking-wider text-primary">Notre salle</p>
          <h2 id="a-propos-titre" className="mb-4 text-2xl font-semibold">
            À propos de nous
          </h2>
          <p className="whitespace-pre-line leading-7 text-muted-foreground">
            {tenant.description || `${tenant.name} vous accompagne dans vos objectifs de forme et de bien-être.`}
          </p>
        </div>
      </section>

      <PublicSections sections={beforePlans} slug={tenant.slug} shopEnabled={data.shopEnabled} />

      <section id="formules" className="bg-muted/40">
        <div className="mx-auto w-full max-w-6xl px-6 py-14 sm:px-8 sm:py-20">
          <h2 className="mb-6 text-2xl font-semibold">Nos formules</h2>
          {plans.length === 0 ? (
            <p className="text-muted-foreground">Les formules seront bientôt disponibles en ligne.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {plans.map((p) => (
                <article key={p.id} className="flex flex-col gap-2 rounded-xl border bg-card p-5">
                  <h3 className="font-medium">{p.name}</h3>
                  <p className="text-2xl font-semibold">{formatXof(p.priceXof)}</p>
                  <p className="text-sm text-muted-foreground">{formatDuration(p.durationValue, p.durationUnit)}</p>
                  {p.benefits.length > 0 && (
                    <ul className="list-inside list-disc text-sm">
                      {p.benefits.map((b) => (
                        <li key={b}>{b}</li>
                      ))}
                    </ul>
                  )}
                  {p.priceXof > 0 && data.onlinePayments && (
                    <Link
                      href={`/s/${tenant.slug}/inscription?formule=${p.id}`}
                      className="mt-auto inline-flex h-9 items-center justify-center rounded-lg bg-brand px-4 text-sm font-medium text-brand-foreground hover:bg-brand/90"
                    >
                      S&apos;inscrire en ligne
                    </Link>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      <PublicSections sections={afterPlans} slug={tenant.slug} shopEnabled={data.shopEnabled} />

      {showLanding && (
      <section
        id={landingSectionId}
        className="mx-auto w-full max-w-6xl px-6 py-14 sm:px-8 sm:py-20"
        aria-labelledby="landing-section-title"
      >
        <p className="mb-2 text-sm font-medium uppercase tracking-wider text-primary">En savoir plus</p>
        <h2 id="landing-section-title" className="mb-6 text-2xl font-semibold">
          {landingSectionTitle}
        </h2>
        {landingItems.length === 0 ? (
          <p className="text-muted-foreground">
            {tenant.publicLandingSectionType === "FAQ"
              ? "Les réponses aux questions fréquentes seront bientôt publiées."
              : "Les témoignages de nos adhérents seront bientôt publiés."}
          </p>
        ) : tenant.publicLandingSectionType === "FAQ" ? (
          <div className="grid gap-3 md:grid-cols-2">
            {landingItems.map((item, index) =>
              "question" in item ? (
                <details key={`${item.question}-${index}`} className="rounded-xl border bg-card p-5">
                  <summary className="cursor-pointer font-medium">{item.question}</summary>
                  <p className="mt-3 whitespace-pre-line text-sm leading-6 text-muted-foreground">{item.answer}</p>
                </details>
              ) : null,
            )}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {landingItems.map((item, index) =>
              "quote" in item ? (
                <figure key={`${item.author}-${index}`} className="rounded-xl border bg-card p-5">
                  <blockquote className="leading-7">“{item.quote}”</blockquote>
                  <figcaption className="mt-4 text-sm font-medium text-muted-foreground">— {item.author}</figcaption>
                </figure>
              ) : null,
            )}
          </div>
        )}
      </section>
      )}

      <section id="contact" className="bg-muted/40">
        <div className="mx-auto grid w-full max-w-6xl gap-6 px-6 py-12 sm:grid-cols-2 sm:px-8" aria-label="Informations pratiques">
          <div className="rounded-xl border bg-card p-5 text-sm">
            <h2 className="mb-3 font-medium">Horaires</h2>
            <dl className="grid grid-cols-[100px_1fr] gap-y-1">
              {DAYS.map((d) => (
                <div key={d} className="contents">
                  <dt className="text-muted-foreground">{DAY_LABELS[d]}</dt>
                  <dd>{hours[d]?.replace("-", " – ") ?? "Fermé"}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="rounded-xl border bg-card p-5 text-sm">
            <h2 className="mb-3 font-medium">Contact</h2>
            {tenant.phone && <p>{formatPhone(tenant.phone)}</p>}
            {tenant.email && <p>{tenant.email}</p>}
            {data.shopEnabled && (
              <Link href={`/s/${tenant.slug}/boutique`} className="mt-4 inline-block font-medium text-primary hover:underline">
                Visiter notre boutique
              </Link>
            )}
          </div>
        </div>
      </section>

      <footer className="mt-auto flex items-center justify-center gap-2 border-t px-6 py-4 text-xs text-muted-foreground">
        Propulsé par <Logo className="text-sm text-primary dark:text-foreground" />
      </footer>
    </main>
  );
}
