import { PageHeader } from "@/components/shell/page-header";

type AccountProfileProps = {
  name: string;
  email: string;
  spaceLabel: string;
  tenantName?: string;
  twoFactorEnabled: boolean;
};

export function AccountProfile({ name, email, spaceLabel, tenantName, twoFactorEnabled }: AccountProfileProps) {
  return (
    <>
      <PageHeader title="Mon profil" description="Informations de votre compte ZAHFIT." />
      <section className="max-w-2xl rounded-xl border bg-card p-5">
        <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-3 text-sm">
          <dt className="text-muted-foreground">Nom</dt>
          <dd className="font-medium">{name}</dd>
          <dt className="text-muted-foreground">Adresse e-mail</dt>
          <dd className="break-all font-medium">{email}</dd>
          <dt className="text-muted-foreground">Espace</dt>
          <dd className="font-medium">{spaceLabel}</dd>
          {tenantName && (
            <>
              <dt className="text-muted-foreground">Salle</dt>
              <dd className="font-medium">{tenantName}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Double authentification</dt>
          <dd className="font-medium">{twoFactorEnabled ? "Activée" : "Désactivée"}</dd>
        </dl>
      </section>
    </>
  );
}
