"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { toFormState } from "@/lib/actions";
import { auth } from "@/lib/auth";
import { PUBLIC_LIMITS, clientIp, consumeRateLimit, fingerprint } from "@/lib/rate-limit";
import { ACTIVE_TENANT_COOKIE } from "@/lib/session";
import { parseForm, type FormState } from "@/lib/validation";
import { activationSchema, signupRequestSchema } from "@/modules/signup/signup.schema";
import { activateSignup, requestSignup, sendSignupConfirmation } from "@/modules/signup/signup.service";

const appUrl = () => (process.env.APP_URL || process.env.BETTER_AUTH_URL || "http://localhost:3100").replace(/\/$/, "");

/** Sans service d'e-mail en production, le lien ne parviendrait jamais au prospect. */
const mailReady = () => Boolean(process.env.RESEND_API_KEY) || process.env.NODE_ENV !== "production";

const TOO_MANY = "Trop de demandes. Réessayez dans une heure.";

/** Étape 2 du tunnel : coordonnées et forfait reçus, envoi du lien de confirmation. */
export async function requestSignupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  // Piège à robots rempli : même écran de succès, rien n'est enregistré.
  if (formData.get("website")) redirect("/souscrire/verifier");
  try {
    if (!mailReady()) return { ok: false, message: "La souscription en ligne n'est pas disponible pour le moment." };
    const parsed = parseForm(signupRequestSchema, formData);
    if (parsed.state) return parsed.state;
    const byIp = await consumeRateLimit(`saas:ip:${fingerprint(await clientIp())}`, PUBLIC_LIMITS.saasSignupPerIp);
    const byEmail = byIp.allowed
      ? await consumeRateLimit(`saas:email:${fingerprint(parsed.data.email)}`, PUBLIC_LIMITS.saasSignupPerEmail)
      : byIp;
    // Plafond global : borne les envois même si les adresses IP sont falsifiées.
    const overall = byEmail.allowed ? await consumeRateLimit("saas:global", PUBLIC_LIMITS.saasSignupGlobal) : byEmail;
    if (!overall.allowed) return { ok: false, message: TOO_MANY };

    const { token, planName } = await requestSignup(parsed.data);
    await sendSignupConfirmation(parsed.data.email, parsed.data.ownerName, planName, `${appUrl()}/souscrire/confirmer?jeton=${token}`);
  } catch (error) {
    return toFormState(error);
  }
  // Même réponse que l'adresse ait déjà un compte ou non.
  redirect("/souscrire/verifier");
}

/** Étape 3 : le lien ouvert, la salle est créée et son administrateur connecté. */
export async function activateSignupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  let destination: string;
  try {
    const parsed = parseForm(activationSchema, formData);
    if (parsed.state) return parsed.state;
    const { allowed } = await consumeRateLimit(`saas:activate:${fingerprint(await clientIp())}`, PUBLIC_LIMITS.saasActivationPerIp);
    if (!allowed) return { ok: false, message: TOO_MANY };

    const result = await activateSignup(parsed.data);
    (await cookies()).set(ACTIVE_TENANT_COOKIE, result.tenantId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
    if (result.passwordWasSet) {
      await auth.api.signInEmail({ body: { email: result.email, password: parsed.data.password! }, headers: await headers() });
      destination = "/souscrire/bienvenue";
    } else {
      // Compte existant : il se connecte avec son mot de passe habituel.
      destination = "/souscrire/bienvenue?compte=existant";
    }
  } catch (error) {
    return toFormState(error);
  }
  redirect(destination);
}
