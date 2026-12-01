"use client";

import { useState, type FormEvent } from "react";
import { FormMessage, NativeSelect } from "@/components/forms/form-feedback";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { providersFor, SANDBOX_LABEL, type IntegrationKind } from "@/modules/integrations/catalog";
import { removeIntegrationAction, saveIntegrationAction } from "@/modules/integrations/integrations.actions";

export type IntegrationSummary = {
  provider: string;
  hint: string | null;
  updatedAt: Date;
  unreadable: boolean;
  publicValues: Record<string, string>;
};

/**
 * Fournisseur et clés d'une salle. Les secrets enregistrés ne reviennent
 * jamais au navigateur : un champ laissé vide les conserve.
 */
export function IntegrationForm({
  kind,
  current,
  sandboxAllowed,
  webhookUrl,
}: {
  kind: IntegrationKind;
  current: IntegrationSummary | null;
  sandboxAllowed: boolean;
  webhookUrl?: string;
}) {
  const definitions = providersFor(kind);
  const [provider, setProvider] = useState(current?.provider ?? Object.keys(definitions)[0]);
  const { state, pending, onSubmit } = useFormAction(saveIntegrationAction);
  const definition = Object.hasOwn(definitions, provider) ? definitions[provider] : null;
  const saved = current?.provider === provider && !current.unreadable ? current : null;

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3">
      <FormMessage state={state} />
      <input type="hidden" name="kind" value={kind} />
      <div className="flex max-w-sm flex-col gap-1.5">
        <Label htmlFor={`${kind}-provider`}>Fournisseur</Label>
        <NativeSelect id={`${kind}-provider`} name="provider" value={provider} onChange={(e) => setProvider(e.target.value)}>
          {Object.entries(definitions).map(([id, d]) => (
            <option key={id} value={id}>
              {d.label}
            </option>
          ))}
          {sandboxAllowed && <option value="sandbox">{SANDBOX_LABEL}</option>}
        </NativeSelect>
      </div>

      {definition && <p className="text-xs text-muted-foreground">{definition.help}</p>}
      {provider === "wave" && webhookUrl && (
        <p className="text-xs">
          Adresse du webhook à déclarer chez Wave :{" "}
          <code className="rounded bg-muted px-1.5 py-0.5 break-all select-all">{webhookUrl}</code>
        </p>
      )}

      {definition && (
        // La clé vide les champs secrets après un enregistrement réussi.
        <div key={`${provider}-${current?.updatedAt.getTime() ?? 0}`} className="grid gap-3 sm:grid-cols-2">
          {definition.fields.map((field) => {
            const id = `${kind}-${field.name}`;
            const errors = state.errors?.[field.name];
            return (
              <div key={field.name} className="flex flex-col gap-1.5">
                <Label htmlFor={id}>
                  {field.label}
                  {field.optional && <span className="font-normal text-muted-foreground"> (facultatif)</span>}
                </Label>
                <Input
                  id={id}
                  name={field.name}
                  type={field.secret ? "password" : "text"}
                  // « new-password » : le navigateur n'y glisse pas le mot de passe de connexion.
                  autoComplete={field.secret ? "new-password" : "off"}
                  spellCheck={false}
                  defaultValue={field.secret ? "" : (saved?.publicValues[field.name] ?? "")}
                  placeholder={field.secret && saved ? "Inchangé si laissé vide" : undefined}
                  aria-invalid={errors ? true : undefined}
                />
                {errors ? (
                  <p className="text-xs text-destructive">{errors[0]}</p>
                ) : (
                  field.hint && <p className="text-xs text-muted-foreground">{field.hint}</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Enregistrement…" : "Enregistrer"}
        </Button>
      </div>
    </form>
  );
}

export function RemoveIntegrationForm({ kind }: { kind: IntegrationKind }) {
  const { state, pending, onSubmit } = useFormAction(removeIntegrationAction);
  const confirmThenSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!window.confirm("Supprimer ces clés ? Le service sera désactivé pour votre salle.")) {
      event.preventDefault();
      return;
    }
    onSubmit(event);
  };
  return (
    <form onSubmit={confirmThenSubmit} className="flex flex-col items-start gap-2">
      <FormMessage state={state} />
      <input type="hidden" name="kind" value={kind} />
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        Supprimer les clés et désactiver
      </Button>
    </form>
  );
}
