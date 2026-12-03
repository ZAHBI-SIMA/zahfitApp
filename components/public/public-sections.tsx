import Image from "next/image";
import { cn } from "@/lib/utils";
import { readEntries } from "@/modules/tenants/sections.schema";
import type { PublicSectionView } from "@/modules/tenants/sections.service";

/** Sections libres d'une salle, dans le style des blocs fixes de la vitrine. */

export const sectionAnchor = (id: string) => `section-${id}`;

const BACKGROUND_CLASSES = {
  PLAIN: "",
  MUTED: "bg-muted/40",
  BRAND: "bg-primary text-primary-foreground dark:bg-sidebar",
} as const;

function buttonHref(target: string, slug: string, shopEnabled: boolean): string | null {
  if (target === "formules") return "#formules";
  if (target === "contact") return "#contact";
  // Boutique retirée du forfait : le bouton disparaît plutôt que de mener à une erreur.
  if (target === "boutique") return shopEnabled ? `/s/${slug}/boutique` : null;
  return target.startsWith("https://") ? target : null;
}

function Section({ section, slug, shopEnabled }: { section: PublicSectionView; slug: string; shopEnabled: boolean }) {
  const entries = readEntries(section.items);
  const brand = section.background === "BRAND";
  const soft = brand ? "opacity-90" : "text-muted-foreground";
  const photos = section.images.map((image, index) => ({
    src: `/api/public/${slug}/sections/${image.id}`,
    alt: `${section.title} — photo ${index + 1}`,
  }));
  const side = section.kind === "TEXT" || section.kind === "CTA" ? photos[0] : undefined;
  const centered = section.kind === "CTA" && !side;
  const href = section.buttonTarget ? buttonHref(section.buttonTarget, slug, shopEnabled) : null;
  const external = href?.startsWith("https://");
  const titleId = `${sectionAnchor(section.id)}-titre`;

  return (
    <section id={sectionAnchor(section.id)} className={BACKGROUND_CLASSES[section.background]} aria-labelledby={titleId}>
      <div className="mx-auto w-full max-w-6xl px-6 py-14 sm:px-8 sm:py-20">
        <div className={cn(side && "grid items-center gap-10 md:grid-cols-2")}>
          <div className={cn("max-w-3xl", centered && "mx-auto text-center")}>
            {section.eyebrow && (
              <p className={cn("mb-2 text-sm font-medium uppercase tracking-wider", brand ? "opacity-80" : "text-primary")}>
                {section.eyebrow}
              </p>
            )}
            <h2 id={titleId} className="text-2xl font-semibold">
              {section.title}
            </h2>
            {section.body && <p className={cn("mt-4 whitespace-pre-line leading-7", soft)}>{section.body}</p>}
            {href && (
              <a
                href={href}
                {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="mt-6 inline-flex h-11 items-center justify-center rounded-lg bg-brand px-6 text-sm font-semibold text-brand-foreground hover:bg-brand/90"
              >
                {section.buttonLabel}
              </a>
            )}
          </div>
          {side && (
            <Image src={side.src} alt={side.alt} width={720} height={480} className="w-full rounded-xl object-cover" unoptimized />
          )}
        </div>

        {section.kind === "CARDS" && entries.length > 0 && (
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {entries.map(([title, text], index) => (
              <article key={index} className="rounded-xl border bg-card p-5 text-card-foreground">
                <h3 className="font-medium">{title}</h3>
                <p className="mt-2 whitespace-pre-line text-sm leading-6 text-muted-foreground">{text}</p>
              </article>
            ))}
          </div>
        )}
        {section.kind === "FAQ" && entries.length > 0 && (
          <div className="mt-8 grid items-start gap-3 md:grid-cols-2">
            {entries.map(([question, answer], index) => (
              <details key={index} className="rounded-xl border bg-card p-5 text-card-foreground">
                <summary className="cursor-pointer font-medium">{question}</summary>
                <p className="mt-3 whitespace-pre-line text-sm leading-6 text-muted-foreground">{answer}</p>
              </details>
            ))}
          </div>
        )}
        {section.kind === "TESTIMONIALS" && entries.length > 0 && (
          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {entries.map(([quote, author], index) => (
              <figure key={index} className="rounded-xl border bg-card p-5 text-card-foreground">
                <blockquote className="leading-7">“{quote}”</blockquote>
                <figcaption className="mt-4 text-sm font-medium text-muted-foreground">— {author}</figcaption>
              </figure>
            ))}
          </div>
        )}
        {section.kind === "GALLERY" && photos.length > 0 && (
          <ul className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {photos.map((photo) => (
              <li key={photo.src}>
                <Image
                  src={photo.src}
                  alt={photo.alt}
                  width={480}
                  height={480}
                  className="aspect-square w-full rounded-xl object-cover"
                  unoptimized
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function PublicSections({
  sections,
  slug,
  shopEnabled,
}: {
  sections: PublicSectionView[];
  slug: string;
  shopEnabled: boolean;
}) {
  return sections.map((section) => <Section key={section.id} section={section} slug={slug} shopEnabled={shopEnabled} />);
}
