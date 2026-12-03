import type { ReactNode } from "react";
import { formatDate } from "@/lib/format";
import { ACCESS_METHOD_LABELS, ACCESS_REASON_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { ScanResult } from "@/modules/access/types";

/** Verdict d'un passage, partagé par l'écran de l'accueil et le téléphone de l'adhérent. */

export function reasonLabel(result: Pick<ScanResult, "reason" | "antiPassbackMinutes">) {
  return result.reason === "PASSBACK"
    ? `Déjà entré il y a moins de ${result.antiPassbackMinutes} min`
    : ACCESS_REASON_LABELS[result.reason];
}

const initials = (name: string) =>
  name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

export function ScanVerdict({ result, children }: { result: ScanResult; children?: ReactNode }) {
  return (
    <div
      role="status"
      aria-live="assertive"
      className={cn(
        "flex min-h-48 flex-col gap-4 rounded-2xl p-6 text-white sm:flex-row sm:items-center",
        result.granted ? "bg-emerald-600" : "bg-red-600",
      )}
    >
      <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/20 text-3xl font-semibold">
        {result.member?.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- photo d'adhérent, URL quelconque
          <img src={result.member.photoUrl} alt="" className="size-full object-cover" />
        ) : (
          (result.member && initials(result.member.name)) || "?"
        )}
      </div>
      <div className="flex flex-col gap-1">
        <p className="text-3xl font-bold">{result.granted ? "ACCÈS AUTORISÉ" : "ACCÈS REFUSÉ"}</p>
        {!result.granted && <p className="text-lg font-medium">{reasonLabel(result)}</p>}
        {result.member && (
          <p className="text-lg">
            {result.member.name} <span className="font-mono text-sm opacity-80">{result.member.code}</span>
          </p>
        )}
        {result.subscription && (
          <p className="text-sm opacity-90">
            {result.subscription.planName} · jusqu&apos;au {formatDate(new Date(`${result.subscription.endDate}T00:00:00Z`))}
            {result.subscription.entriesLeft !== null && ` · ${result.subscription.entriesLeft} entrée(s) restante(s)`}
          </p>
        )}
        <p className="text-xs opacity-80">
          {ACCESS_METHOD_LABELS[result.method]}
          {result.offline && " · décidé hors ligne, sera synchronisé"}
        </p>
        {children}
      </div>
    </div>
  );
}
