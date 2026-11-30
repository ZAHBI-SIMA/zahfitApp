import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { TenantSettingsForm } from "@/components/tenants/tenant-forms";
import { BrandingForm } from "@/components/tenants/branding-form";
import { logoUrl } from "@/components/tenants/tenant-brand";
import { BillingSettingsForm } from "@/components/payments/payment-forms";
import { AccessSettingsForm } from "@/components/access/access-forms";
import { BookingSettingsForm } from "@/components/bookings/booking-forms";
import { withTenant } from "@/lib/db";
import { can } from "@/lib/rbac/permissions";
import { requireSpace } from "@/lib/session";
import { formatPublicLandingEntries, readOpeningHours, readSocials } from "@/modules/tenants/tenants.schema";

export const metadata: Metadata = { title: "Paramètres" };

export default async function SettingsPage() {
  const ctx = await requireSpace("admin");
  if (!can(ctx.role, "tenant.settings.manage")) redirect("/admin");
  const tenant = await withTenant(ctx.tenant.id, ctx.user.id, (tx) =>
    tx.tenant.findUniqueOrThrow({
      where: { id: ctx.tenant.id },
      include: { publicHeroImage: { select: { mimeType: true } }, logo: { select: { updatedAt: true } } },
    }),
  );

  return (
    <>
      <PageHeader
        title="Paramètres de la salle"
        description="Gérez les informations, les horaires et le contenu public de votre salle."
      >
        <Link
          href={`/s/${tenant.slug}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-8 items-center rounded-lg border px-3 text-sm hover:bg-muted"
        >
          Voir la page publique
        </Link>
      </PageHeader>
      <section className="mb-6 max-w-4xl rounded-xl border bg-card p-5" aria-labelledby="charte">
        <h2 id="charte" className="mb-1 text-sm font-medium">
          Charte graphique et logo
        </h2>
        <p className="mb-4 text-xs text-muted-foreground">
          Appliqués à votre page publique et aux espaces de votre salle (administration, réception, coach, adhérent).
        </p>
        <BrandingForm
          tenantName={tenant.name}
          colors={{ primary: tenant.brandPrimaryColor, accent: tenant.brandAccentColor }}
          logoSrc={tenant.logo ? logoUrl(tenant.slug, tenant.logo.updatedAt) : null}
        />
      </section>
      <div className="max-w-4xl rounded-xl border bg-card p-5">
        <TenantSettingsForm
          tenant={tenant}
          description={tenant.description}
          hours={readOpeningHours(tenant.openingHours)}
          socials={readSocials(tenant.socials)}
          publicPage={{
            heroTitle: tenant.publicHeroTitle,
            heroImageMimeType: tenant.publicHeroImage?.mimeType ?? null,
            heroImagePreviewUrl: `/api/public/${tenant.slug}/hero?v=${tenant.updatedAt.getTime()}`,
            sectionType: tenant.publicLandingSectionType,
            entries: formatPublicLandingEntries(tenant.publicLandingSectionType, tenant.publicLandingItems),
          }}
        />
      </div>

      <section className="mt-6 max-w-4xl rounded-xl border bg-card p-5" aria-labelledby="controle-acces">
        <h2 id="controle-acces" className="mb-1 text-sm font-medium">
          Contrôle d&apos;accès
        </h2>
        <p className="mb-4 text-xs text-muted-foreground">
          {tenant.openingHours
            ? "Les horaires d'ouverture enregistrés ci-dessus sont appliqués à l'entrée."
            : "Tant que les horaires d'ouverture ne sont pas enregistrés, l'entrée n'est pas limitée par l'heure."}
        </p>
        <AccessSettingsForm antiPassbackMinutes={tenant.antiPassbackMinutes} />
      </section>

      <section className="mt-6 max-w-4xl rounded-xl border bg-card p-5" aria-labelledby="reservations">
        <h2 id="reservations" className="mb-1 text-sm font-medium">
          Réservations des cours
        </h2>
        <p className="mb-4 text-xs text-muted-foreground">
          Quand les adhérents peuvent réserver, et jusqu&apos;à quand ils peuvent annuler eux-mêmes.
        </p>
        <BookingSettingsForm openDays={tenant.bookingOpenDays} cancelHours={tenant.bookingCancelHours} />
      </section>

      {can(ctx.role, "billing.settings.manage") && (
        <section className="mt-6 max-w-4xl rounded-xl border bg-card p-5" aria-labelledby="encaissements">
          <h2 id="encaissements" className="mb-1 text-sm font-medium">
            Encaissements et reçus
          </h2>
          <p className="mb-4 text-xs text-muted-foreground">
            Réservé à l&apos;administrateur. Prochain reçu : REC-{String(tenant.receiptSeq + 1).padStart(6, "0")}.
          </p>
          <BillingSettingsForm
            settings={{
              allowPartialPayment: tenant.allowPartialPayment,
              minDepositPercent: tenant.minDepositPercent,
              receiptFooter: tenant.receiptFooter,
            }}
          />
        </section>
      )}
    </>
  );
}
