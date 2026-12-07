"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, LoaderCircle, Lock, Mail } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { FormError, authErrorMessage } from "@/components/auth/form-message";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Icône posée à gauche d'un champ ; elle ne capte pas les clics. */
const FIELD_ICON = "pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);

    const { data, error } = await authClient.signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });

    if (error) {
      setError(authErrorMessage(error));
      setPending(false);
      return;
    }
    // 2FA activée : le plugin client redirige vers /connexion/2fa.
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) return;

    router.replace("/espace");
    router.refresh();
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5" noValidate>
      <FormError message={error} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">Adresse e-mail</Label>
        <div className="relative">
          <Mail className={FIELD_ICON} aria-hidden />
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            placeholder="vous@exemple.com"
            className="pl-10"
            required
          />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Mot de passe</Label>
          {/* Marge négative : la zone touchable ne pousse pas le champ vers le bas. */}
          <Link href="/mot-de-passe-oublie" className="-my-3 text-xs text-muted-foreground hover:underline">
            Mot de passe oublié ?
          </Link>
        </div>
        <div className="relative">
          <Lock className={FIELD_ICON} aria-hidden />
          <Input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Votre mot de passe"
            className="pr-12 pl-10"
            required
          />
          <button
            type="button"
            onClick={() => setShowPassword((shown) => !shown)}
            aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
            aria-controls="password"
            className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        </div>
      </div>
      <Button type="submit" size="lg" disabled={pending} className="group/submit mt-1 gap-2">
        {pending && <LoaderCircle className="animate-spin" aria-hidden />}
        {pending ? "Connexion…" : "Se connecter"}
        {!pending && (
          <ArrowRight className="transition-transform group-hover/submit:translate-x-0.5" aria-hidden />
        )}
      </Button>
    </form>
  );
}
