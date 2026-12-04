import * as z from "zod";
import { normalizePhone } from "@/lib/phone";
import { checkbox, optionalText, requiredEmail, requiredText } from "@/lib/validation";
import { BILLING_CYCLES } from "@/modules/billing/billing.rules";

/** Formulaires du tunnel de souscription en ligne (public, sans compte). */

const requiredPhone = z
  .string({ error: "Le téléphone est obligatoire." })
  .transform((value, ctx) => {
    const phone = normalizePhone(value);
    if (!phone) {
      ctx.addIssue({ code: "custom", message: "Numéro invalide (ex. 07 01 02 03 04)." });
      return z.NEVER;
    }
    return phone;
  });

export const signupRequestSchema = z.object({
  planCode: z.string({ error: "Choisissez un forfait." }).regex(/^[A-Z][A-Z0-9_]{1,29}$/, "Choisissez un forfait."),
  billingCycle: z.enum(BILLING_CYCLES, { error: "Choisissez une formule." }).default("MONTHLY"),
  gymName: requiredText("Le nom de la salle", 80),
  ownerName: requiredText("Votre nom", 80),
  email: requiredEmail,
  phone: requiredPhone,
  commune: optionalText(80),
  city: requiredText("La ville", 80),
  conditions: checkbox.refine(Boolean, "Cochez la case pour accepter les conditions de facturation."),
});
export type SignupRequest = z.infer<typeof signupRequestSchema>;

export const PASSWORD_MIN = 10;

export const activationSchema = z
  .object({
    token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, "Lien invalide."),
    // Absents quand l'adresse a déjà un compte ZAHFIT : son mot de passe ne change pas.
    password: z.string().max(128, "128 caractères maximum.").optional(),
    passwordConfirm: z.string().optional(),
  })
  .superRefine((input, ctx) => {
    if (input.password === undefined) return;
    if (input.password.length < PASSWORD_MIN) {
      ctx.addIssue({ code: "custom", path: ["password"], message: `${PASSWORD_MIN} caractères minimum.` });
    } else if (input.password !== input.passwordConfirm) {
      ctx.addIssue({ code: "custom", path: ["passwordConfirm"], message: "Les deux mots de passe diffèrent." });
    }
  });
export type ActivationInput = z.infer<typeof activationSchema>;
