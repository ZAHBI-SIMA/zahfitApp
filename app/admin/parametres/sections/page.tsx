import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { AddSectionForm, SectionPanel } from "@/components/tenants/section-forms";
import { withTenant } from "@/lib/db";
import { can } from "@/lib/rbac/permissions";
import { requireSpace } from "@/lib/session";
import { formatEntries, MAX_SECTIONS, PLACEMENTS } from "@/modules/tenants/sections.schema";
import { listSections } from "@/modules/tenants/sections.service";

export const metadata: Metadata = { title: "Sections de la page publique" };

export default async function PublicSectionsPage() {
  const ctx = await requireSpace("admin");
  if (!can(ctx.role, "tenant.settings.manage")) redirect("/admin");
  const sections = await withTenant(ctx.tenant.id, ctx.user.id, (tx) => listSections(tx));

  return (
    <>
      <PageHeader
        title="Sections de la page publique"
        description="Ajoutez vos propres blocs à la vitrine et choisissez leur contenu, leur couleur et leur ordre."
      >
        <Link
          href={`/s/${ctx.tenant.slug}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-8 items-center rounded-lg border px-3 text-sm hover:bg-muted"
        >
          Voir la page publique
        </Link>
      </PageHeader>

      <div className="flex max-w-4xl flex-col gap-6">
        <section className="rounded-xl border bg-card p-5" aria-labelledby="ajouter">
          <h2 id="ajouter" className="mb-3 text-sm font-medium">
            Nouvelle section ({sections.length}/{MAX_SECTIONS})
          </h2>
          {sections.length < MAX_SECTIONS ? (
            <AddSectionForm />
          ) : (
            <p className="text-sm text-muted-foreground">Limite atteinte : supprimez une section pour en ajouter une autre.</p>
          )}
        </section>

        {sections.length === 0 && (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            Aucune section ajoutée. La bannière, « À propos », les horaires et le contact se règlent dans{" "}
            <Link href="/admin/parametres" className="text-brand hover:underline">
              Paramètres
            </Link>
            .
          </p>
        )}

        {(Object.keys(PLACEMENTS) as (keyof typeof PLACEMENTS)[]).map((placement) => {
          const group = sections.filter((s) => s.placement === placement);
          if (group.length === 0) return null;
          return (
            <section key={placement} className="flex flex-col gap-3" aria-labelledby={placement}>
              <h2 id={placement} className="text-sm font-medium">
                {PLACEMENTS[placement]}
              </h2>
              {group.map((section, index) => (
                <SectionPanel
                  key={section.id}
                  first={index === 0}
                  last={index === group.length - 1}
                  section={{
                    id: section.id,
                    kind: section.kind,
                    title: section.title,
                    eyebrow: section.eyebrow,
                    body: section.body,
                    entries: formatEntries(section.items),
                    background: section.background,
                    placement: section.placement,
                    buttonLabel: section.buttonLabel,
                    buttonTarget: section.buttonTarget,
                    isVisible: section.isVisible,
                    showInMenu: section.showInMenu,
                    imageIds: section.images.map((image) => image.id),
                  }}
                />
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}
