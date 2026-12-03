"use client";

import Image from "next/image";
import { useState, type FormEvent } from "react";
import { Checkbox, FormMessage, NativeSelect } from "@/components/forms/form-feedback";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  addSectionImageAction,
  arrangeSectionAction,
  createSectionAction,
  removeSectionImageAction,
  updateSectionAction,
} from "@/modules/tenants/sections.actions";
import {
  BACKGROUNDS,
  BUTTON_TARGETS,
  ENTRY_FIELDS,
  IMAGE_LIMIT,
  KINDS,
  PLACEMENTS,
  SECTION_KINDS,
  type SectionKind,
} from "@/modules/tenants/sections.schema";

export type SectionDraft = {
  id: string;
  kind: SectionKind;
  title: string;
  eyebrow: string | null;
  body: string | null;
  entries: string;
  background: keyof typeof BACKGROUNDS;
  placement: keyof typeof PLACEMENTS;
  buttonLabel: string | null;
  buttonTarget: string | null;
  isVisible: boolean;
  showInMenu: boolean;
  imageIds: string[];
};

export function AddSectionForm() {
  const { state, pending, onSubmit } = useFormAction(createSectionAction);
  const [kind, setKind] = useState<SectionKind>("TEXT");
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <FormMessage state={state} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-56 flex-col gap-1.5">
          <Label htmlFor="kind">Type de section</Label>
          <NativeSelect id="kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value as SectionKind)}>
            {SECTION_KINDS.map((value) => (
              <option key={value} value={value}>
                {KINDS[value].label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? "Ajout…" : "Ajouter la section"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{KINDS[kind].description}</p>
    </form>
  );
}

/** Une section : résumé repliable, puis contenu, photos, ordre et suppression. */
export function SectionPanel({ section, first, last }: { section: SectionDraft; first: boolean; last: boolean }) {
  // L'état d'ouverture reste au navigateur : enregistrer ne referme pas le panneau.
  const [open, setOpen] = useState(false);
  const panelId = `panneau-${section.id}`;
  return (
    <article className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <button
          type="button"
          className="flex min-w-0 flex-1 flex-col items-start text-left"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
        >
          <span className="max-w-full truncate font-medium">{section.title}</span>
          <span className="text-xs text-muted-foreground">
            {KINDS[section.kind].label} · {section.isVisible ? "visible" : "masquée"} · {open ? "replier" : "modifier"}
          </span>
        </button>
        <ArrangeForm section={section} first={first} last={last} />
      </div>
      {open && (
        <div id={panelId} className="flex flex-col gap-5 border-t p-4">
          <ContentForm section={section} />
          {IMAGE_LIMIT[section.kind] > 0 && <ImagesEditor section={section} />}
        </div>
      )}
    </article>
  );
}

function ArrangeForm({ section, first, last }: { section: SectionDraft; first: boolean; last: boolean }) {
  const { state, pending, onSubmit } = useFormAction(arrangeSectionAction);
  const confirmThenSubmit = (event: FormEvent<HTMLFormElement>) => {
    const button = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    if (button?.value === "delete" && !window.confirm(`Supprimer la section « ${section.title} » et ses photos ?`)) {
      event.preventDefault();
      return;
    }
    onSubmit(event);
  };
  const button = (value: string, label: string, text: string, disabled = false) => (
    <Button type="submit" name="intent" value={value} variant="outline" size="sm" aria-label={label} disabled={pending || disabled}>
      {text}
    </Button>
  );
  return (
    <form onSubmit={confirmThenSubmit} className="flex flex-wrap items-center gap-2">
      {state.message && !state.ok && <FormMessage state={state} />}
      <input type="hidden" name="sectionId" value={section.id} />
      {button("up", `Monter « ${section.title} »`, "↑", first)}
      {button("down", `Descendre « ${section.title} »`, "↓", last)}
      {button("delete", `Supprimer « ${section.title} »`, "Supprimer")}
    </form>
  );
}

function ContentForm({ section }: { section: SectionDraft }) {
  const { state, pending, onSubmit } = useFormAction(updateSectionAction);
  const initialTarget = section.buttonTarget?.startsWith("https://") ? "url" : (section.buttonTarget ?? "");
  const [target, setTarget] = useState(initialTarget);
  const entryField = ENTRY_FIELDS[section.kind];

  // Plusieurs sections sur la même page : identifiants propres à chacune.
  const id = (name: string) => `${name}-${section.id}`;
  const error = (name: string) =>
    state.errors?.[name] && <p className="text-xs text-destructive">{state.errors[name][0]}</p>;
  const text = (name: string, label: string, value: string | null, placeholder?: string) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id(name)}>{label}</Label>
      <Input id={id(name)} name={name} defaultValue={value ?? ""} placeholder={placeholder} />
      {error(name)}
    </div>
  );
  const area = (name: string, label: string, value: string, rows: number, placeholder?: string, hint?: string) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id(name)}>{label}</Label>
      <Textarea id={id(name)} name={name} rows={rows} defaultValue={value} placeholder={placeholder} />
      {state.errors?.[name] ? error(name) : hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
  const select = (name: string, label: string, value: string, options: Record<string, string>) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id(name)}>{label}</Label>
      <NativeSelect id={id(name)} name={name} defaultValue={value}>
        {Object.entries(options).map(([key, option]) => (
          <option key={key} value={key}>
            {option}
          </option>
        ))}
      </NativeSelect>
    </div>
  );

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="sectionId" value={section.id} />
      <div className="grid gap-4 sm:grid-cols-2">
        {text("title", "Titre", section.title)}
        {text("eyebrow", "Sur-titre (facultatif)", section.eyebrow, "Nouveau")}
      </div>
      {area("body", "Texte (facultatif)", section.body ?? "", 3)}
      {entryField && area("entries", entryField.label, section.entries, 5, entryField.placeholder, entryField.hint)}
      <div className="grid gap-4 sm:grid-cols-2">
        {select("background", "Fond", section.background, BACKGROUNDS)}
        {select("placement", "Emplacement", section.placement, PLACEMENTS)}
        {text("buttonLabel", "Texte du bouton (facultatif)", section.buttonLabel, "Découvrir")}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={id("buttonTarget")}>Le bouton mène vers</Label>
          <NativeSelect id={id("buttonTarget")} name="buttonTarget" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Pas de bouton</option>
            {Object.entries(BUTTON_TARGETS).map(([key, option]) => (
              <option key={key} value={key}>
                {option}
              </option>
            ))}
          </NativeSelect>
          {error("buttonTarget")}
        </div>
        {target === "url" &&
          text("buttonUrl", "Adresse web", initialTarget === "url" ? section.buttonTarget : null, "https://…")}
      </div>
      <div className="flex flex-col gap-2">
        <Checkbox name="isVisible" label="Visible sur la page publique" defaultChecked={section.isVisible} />
        <Checkbox name="showInMenu" label="Lien dans le menu de la page" defaultChecked={section.showInMenu} />
      </div>
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "Enregistrement…" : "Enregistrer la section"}
        </Button>
      </div>
    </form>
  );
}

function ImagesEditor({ section }: { section: SectionDraft }) {
  const upload = useFormAction(addSectionImageAction);
  const removal = useFormAction(removeSectionImageAction);
  const limit = IMAGE_LIMIT[section.kind];
  return (
    <div className="flex flex-col gap-3 border-t pt-4">
      <h3 className="text-sm font-medium">{limit === 1 ? "Photo" : `Photos (${section.imageIds.length}/${limit})`}</h3>
      <FormMessage state={upload.state} />
      <FormMessage state={removal.state} />
      {section.imageIds.length > 0 && (
        <ul className="flex flex-wrap gap-3">
          {section.imageIds.map((imageId, index) => (
            <li key={imageId} className="flex flex-col items-start gap-1.5">
              <Image
                src={`/api/admin/page-publique/images/${imageId}`}
                alt={`Photo ${index + 1} de « ${section.title} »`}
                width={160}
                height={110}
                className="h-24 w-36 rounded-lg border object-cover"
                unoptimized
              />
              <form onSubmit={removal.onSubmit}>
                <input type="hidden" name="imageId" value={imageId} />
                <Button type="submit" variant="outline" size="sm" disabled={removal.pending}>
                  Retirer
                </Button>
              </form>
            </li>
          ))}
        </ul>
      )}
      {(limit === 1 || section.imageIds.length < limit) && (
        // La clé vide le champ fichier après un envoi réussi.
        <form key={section.imageIds.join()} onSubmit={upload.onSubmit} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="sectionId" value={section.id} />
          <Input
            name="image"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={`Ajouter une photo à « ${section.title} »`}
            className="max-w-72"
          />
          <Button type="submit" size="sm" disabled={upload.pending}>
            {upload.pending ? "Envoi…" : limit === 1 && section.imageIds.length ? "Remplacer" : "Ajouter la photo"}
          </Button>
          <span className="text-xs text-muted-foreground">JPEG, PNG ou WebP, 2 Mo maximum.</span>
        </form>
      )}
    </div>
  );
}
