import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { TenantSettingsForm } from "@/components/tenants/tenant-forms";
import { BrandingForm } from "@/components/tenants/branding-form";
import { logoUrl } from "@/components/tenants/tenant-brand";
import { BillingSettingsForm } from "@/components/payments/payment-forms";
import { AccessSettingsForm } from "@/components/access/access-forms";
import { GateSettings } from "@/components/access/gate-forms";
import { BookingSettingsForm } from "@/components/bookings/booking-forms";
import { IntegrationForm, RemoveIntegrationForm } from "@/components/integrations/integration-forms";
import { withTenant } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { can } from "@/lib/rbac/permissions";
import { requireSpace } from "@/lib/session";
import { gateQrSvg, posterCode } from "@/modules/access/gate";
import { providersFor, SANDBOX_LABEL } from "@/modules/integrations/catalog";
import { integrationSummaries, sandboxAllowed } from "@/modules/integrations/integrations.service";
import { formatPublicLandingEntries, readOpeningHours, readSocials } from "@/modules/tenants/tenants.schema";

export const metadata: Metadata = { title: "Paramètres" };

export default async function SettingsPage() {
  const ctx = await requireSpace("admin");
  if (!can(ctx.role, "tenant.settings.manage")) redirect("/admin");
  const canManageKeys = can(ctx.role, "billing.settings.manage");
  const { tenant, integrations } = await withTenant(ctx.tenant.id, ctx.user.id, async (tx) => ({
    tenant: await tx.tenant.findUniqueOrThrow({
      where: { id: ctx.tenant.id },
      include: { publicHeroImage: { select: { mimeType: true } }, logo: { select: { updatedAt: true } } },
    }),
    integrations: canManageKeys ? await integrationSummaries(tx, ctx.tenant.id) : [],
  }));
  const appUrl = (process.env.APP_URL || process.env.BETTER_AUTH_URL || "http://localhost:3100").replace(/\/$/, "");
  const posterSvg = tenant.gateQrMode === "POSTER" ? await gateQrSvg(posterCode(tenant.id, tenant.gateQrVersion)) : null;
  const services = [
    {
      kind: "PAYMENT" as const,
      title: "Paiement en ligne",
      included: ctx.features.includes("ONLINE_PAYMENTS"),
      off: "inscription, renouvellement et commandes en ligne ne sont pas proposés.",
      note: "L'argent arrive directement sur votre compte marchand.",
    },
    {
      kind: "SMS" as const,
      title: "SMS",
      included: ctx.features.includes("MESSAGING"),
      off: "aucun SMS n'est envoyé à vos adhérents.",
      note: "Les SMS sont facturés par votre fournisseur. Activez aussi le canal SMS dans Messages.",
    },
  ];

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
      <p className="mb-6 max-w-4xl rounded-xl border bg-card p-5 text-sm">
        Envie d&apos;un bloc en plus sur votre page publique (services, galerie, offre, FAQ…) ?{" "}
        <Link href="/admin/parametres/sections" className="font-medium text-brand hover:underline">
          Ajouter et personnaliser des sections
        </Link>
      </p>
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

      {ctx.features.includes("ACCESS_CONTROL") && (
        <section className="mt-6 max-w-4xl rounded-xl border bg-card p-5" aria-labelledby="qr-salle">
          <h2 id="qr-salle" className="mb-1 text-sm font-medium">
            QR code de la salle
          </h2>
          <p className="mb-4 text-xs text-muted-foreground">
            L&apos;adhérent le scanne avec son téléphone pour valider son entrée. Votre équipe peut toujours scanner son QR code
            ou son badge.
          </p>
          <GateSettings mode={tenant.gateQrMode} posterSvg={posterSvg} gym={tenant.name} />
        </section>
      )}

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

      {canManageKeys && (
        <section className="mt-6 max-w-4xl rounded-xl border bg-card p-5" aria-labelledby="prestataires">
          <h2 id="prestataires" className="mb-1 text-sm font-medium">
            Paiement en ligne et SMS
          </h2>
          <p className="mb-4 text-xs text-muted-foreground">
            Vos propres comptes, avec vos clés d&apos;API. Elles sont chiffrées et ne sont jamais réaffichées. Réservé à
            l&apos;administrateur.
          </p>
          <div className="flex flex-col gap-6">
            {services.map((service) => {
              const current = integrations.find((i) => i.kind === service.kind) ?? null;
              const definitions = providersFor(service.kind);
              const label = current ? (definitions[current.provider]?.label ?? SANDBOX_LABEL) : null;
              return (
                <div key={service.kind} className="flex flex-col gap-3 border-t pt-4 first:border-t-0 first:pt-0">
                  <h3 className="text-sm font-medium">{service.title}</h3>
                  <p className="text-sm" role="status">
                    {current ? (
                      <>
                        <strong>Configuré</strong> : {label}
                        {current.hint && <> · clé {current.hint}</>} · modifié le {formatDate(current.updatedAt)}
                      </>
                    ) : (
                      <>
                        <strong>Désactivé</strong> : {service.off}
                      </>
                    )}
                  </p>
                  {current?.unreadable && (
                    <p className="text-sm text-destructive" role="alert">
                      Les clés enregistrées sont illisibles : saisissez-les de nouveau.
                    </p>
                  )}
                  {service.included ? (
                    <>
                      <p className="text-xs text-muted-foreground">{service.note}</p>
                      <IntegrationForm
                        kind={service.kind}
                        current={current}
                        sandboxAllowed={sandboxAllowed()}
                        webhookUrl={service.kind === "PAYMENT" ? `${appUrl}/api/webhooks/wave/${tenant.id}` : undefined}
                      />
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">Non inclus dans votre forfait actuel.</p>
                  )}
                  {current && <RemoveIntegrationForm kind={service.kind} />}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
