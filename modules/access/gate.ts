import "server-only";
import { timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";
import type { GateQrMode } from "@/lib/generated/prisma/enums";
import { gateSignature } from "@/modules/access/keys";

/**
 * QR code d'entrée de la salle, scanné par l'adhérent avec son téléphone.
 * Deux formes, au choix de la salle :
 *  - affiche imprimée : ZP1.<salle>.<version>.<signature>  (code fixe) ;
 *  - écran d'accueil  : ZE1.<salle>.<version>.<fenêtre>.<signature>
 *    (nouveau code toutes les 30 s : prouve que l'adhérent est devant l'écran).
 * Changer la version révoque d'un coup tous les codes imprimés ou photographiés.
 */

export const GATE_WINDOW_SECONDS = 30;
/** Un code affiché reste accepté pendant les 3 fenêtres suivantes (90 à 120 s) : le temps de sortir son téléphone. */
const ACCEPTED_AGE = 3;
/** Tolérance d'une fenêtre d'avance entre deux instances du serveur. */
const ACCEPTED_LEAD = 1;

export const gateWindowOf = (ms: number) => Math.floor(ms / 1000 / GATE_WINDOW_SECONDS);

const sign = (tenantId: string, payload: string) => `${payload}.${gateSignature(tenantId, payload)}`;

export const posterCode = (tenantId: string, version: number) => sign(tenantId, `ZP1.${tenantId}.${version}`);

export const screenCode = (tenantId: string, version: number, nowMs: number) =>
  sign(tenantId, `ZE1.${tenantId}.${version}.${gateWindowOf(nowMs)}`);

/** Adresse encodée dans le QR : l'appareil photo du téléphone ouvre ainsi directement ZAHFIT. */
export const gateUrl = (baseUrl: string, code: string) => `${baseUrl.replace(/\/+$/, "")}/member/entree?c=${code}`;

const appUrl = () => process.env.APP_URL || process.env.BETTER_AUTH_URL || "http://localhost:3100";

/** Image du QR de la salle (affiche à imprimer ou écran d'entrée). */
export const gateQrSvg = (code: string) =>
  QRCode.toString(gateUrl(appUrl(), code), { type: "svg", margin: 1, errorCorrectionLevel: "M" });

export type GateCode = {
  tenantId: string;
  version: number;
  /** null pour une affiche imprimée */
  window: number | null;
  payload: string;
  signature: string;
};

const CODE_RE = /^((ZP1|ZE1)\.([0-9a-f-]{36})\.(\d{1,9})(?:\.(\d{1,12}))?)\.([A-Za-z0-9_-]{22})$/;

/** Lit le code scanné, brut ou contenu dans l'adresse affichée par la salle. Ne vérifie rien. */
export function readGateCode(raw: string): GateCode | null {
  let text = raw.trim();
  if (/^https?:\/\//i.test(text)) {
    try {
      text = new URL(text).searchParams.get("c") ?? "";
    } catch {
      return null;
    }
  }
  const match = CODE_RE.exec(text);
  if (!match) return null;
  const [, payload, kind, tenantId, version, window, signature] = match;
  if ((kind === "ZE1") !== (window !== undefined)) return null;
  return { tenantId, version: Number(version), window: window === undefined ? null : Number(window), payload, signature };
}

export type GateCodeStatus = "valid" | "invalid" | "expired";

/** Le code est-il celui que la salle affiche aujourd'hui ? La signature est contrôlée en premier. */
export function checkGateCode(code: GateCode, gate: { mode: GateQrMode; version: number }, nowMs: number): GateCodeStatus {
  const expected = Buffer.from(gateSignature(code.tenantId, code.payload));
  const received = Buffer.from(code.signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return "invalid";
  if (code.version !== gate.version) return "invalid";
  if (gate.mode === "POSTER") return code.window === null ? "valid" : "invalid";
  if (gate.mode !== "SCREEN" || code.window === null) return "invalid";
  const age = gateWindowOf(nowMs) - code.window;
  if (age < -ACCEPTED_LEAD) return "invalid";
  return age > ACCEPTED_AGE ? "expired" : "valid";
}
