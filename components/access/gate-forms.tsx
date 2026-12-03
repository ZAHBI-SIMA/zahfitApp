"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Field, FormMessage } from "@/components/forms/form-feedback";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import type { GateQrMode } from "@/lib/generated/prisma/enums";
import { renewGateCodeAction, updateGateModeAction } from "@/modules/access/access.actions";
import type { GateScreenCode } from "@/modules/access/types";

// --- Réglages (administration) -------------------------------------------------

const MODES: { value: GateQrMode; label: string; hint: string }[] = [
  { value: "OFF", label: "Désactivé", hint: "Seule l'équipe scanne les QR codes et les badges des adhérents." },
  {
    value: "POSTER",
    label: "Affiche imprimée",
    hint: "Un code fixe à coller à l'entrée, sans matériel. Une photo de l'affiche permettrait de valider à distance : créez un nouveau code si elle circule.",
  },
  {
    value: "SCREEN",
    label: "Écran à l'accueil",
    hint: "Le code change toutes les 30 secondes sur une tablette ou un écran : l'adhérent doit être devant.",
  },
];

function printPoster(svg: string, gym: string) {
  const popup = window.open("", "_blank", "width=720,height=960");
  if (!popup) return;
  const doc = popup.document;
  doc.title = `Affiche d'entrée — ${gym}`;
  const style = doc.createElement("style");
  style.textContent =
    "body{font-family:system-ui,sans-serif;text-align:center;padding:32px}" +
    "h1{font-size:34px;margin:0 0 8px}p{font-size:18px;margin:8px 0}svg{width:130mm;height:130mm}";
  doc.head.appendChild(style);
  const title = doc.createElement("h1");
  title.textContent = gym;
  const lead = doc.createElement("p");
  lead.textContent = "Scannez ce code pour valider votre entrée";
  const qr = doc.createElement("div");
  qr.innerHTML = svg; // SVG généré par notre serveur (bibliothèque qrcode)
  const help = doc.createElement("p");
  help.textContent = "Espace adhérent ZAHFIT → Mon QR Code → Scanner le QR de la salle";
  doc.body.append(title, lead, qr, help);
  popup.focus();
  popup.print();
}

export function GateSettings({ mode, posterSvg, gym }: { mode: GateQrMode; posterSvg: string | null; gym: string }) {
  const save = useFormAction(updateGateModeAction);
  const renew = useFormAction(renewGateCodeAction);
  return (
    <div className="flex flex-col gap-4 text-sm">
      <FormMessage state={renew.state.message ? renew.state : save.state} />
      <form onSubmit={save.onSubmit} className="flex flex-col gap-3">
        <Field name="mode" label="QR code de la salle" state={save.state}>
          <div className="flex flex-col gap-2">
            {MODES.map((m) => (
              <label key={m.value} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3">
                <input type="radio" name="mode" value={m.value} defaultChecked={m.value === mode} className="mt-1" />
                <span>
                  <span className="font-medium">{m.label}</span>
                  <span className="block text-xs text-muted-foreground">{m.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </Field>
        <div>
          <Button type="submit" disabled={save.pending}>
            {save.pending ? "Enregistrement…" : "Enregistrer le mode"}
          </Button>
        </div>
      </form>

      {mode === "POSTER" && posterSvg && (
        <div className="flex flex-wrap items-center gap-4 border-t pt-4">
          <div
            className="size-44 shrink-0 rounded-xl border bg-white p-2 [&_svg]:size-full"
            role="img"
            aria-label="QR code d'entrée de la salle"
            dangerouslySetInnerHTML={{ __html: posterSvg }}
          />
          <Button type="button" onClick={() => printPoster(posterSvg, gym)}>
            Imprimer l&apos;affiche
          </Button>
        </div>
      )}
      {mode === "SCREEN" && (
        <p className="border-t pt-4">
          Ouvrez sur la tablette de l&apos;entrée :{" "}
          <Link href="/reception/qr-salle" className="font-medium text-brand hover:underline">
            écran d&apos;entrée
          </Link>
          .
        </p>
      )}
      {mode !== "OFF" && (
        <form
          onSubmit={(event) => {
            if (!confirm("Créer un nouveau code ? Les affiches et photos de l'ancien code seront refusées.")) {
              event.preventDefault();
              return;
            }
            renew.onSubmit(event);
          }}
        >
          <Button type="submit" variant="outline" size="sm" disabled={renew.pending}>
            Créer un nouveau code
          </Button>
        </form>
      )}
    </div>
  );
}

// --- Code affiché à la salle (accueil ou tablette d'entrée) --------------------

const RETRY_SECONDS = 5;
const FETCH_TIMEOUT_MS = 10_000;

/** Mode « Écran » : va chercher le code du moment et le remplace à chaque nouvelle fenêtre de 30 s. */
function useScreenCode(active: boolean) {
  const [svg, setSvg] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    let nextAt = 0;
    let loading = false;
    let stopped = false;
    const tick = async () => {
      const left = Math.ceil((nextAt - Date.now()) / 1000);
      setSecondsLeft(Math.max(0, left));
      if (left > 0 || loading) return;
      loading = true;
      try {
        const response = await fetch("/api/reception/qr-salle", { cache: "no-store", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
        const body = (await response.json()) as Partial<GateScreenCode> & { message?: string };
        if (stopped) return;
        if (response.ok && body.svg && body.seconds) {
          setSvg(body.svg);
          setSecondsLeft(body.seconds);
          setProblem(null);
          nextAt = Date.now() + body.seconds * 1000;
        } else {
          setSvg(null);
          setProblem(body.message ?? "Code indisponible. Nouvel essai…");
          nextAt = Date.now() + RETRY_SECONDS * 1000;
        }
      } catch {
        if (stopped) return;
        // Un code périmé affiché serait refusé : mieux vaut le retirer.
        setSvg(null);
        setProblem("Connexion perdue. Nouvel essai…");
        nextAt = Date.now() + RETRY_SECONDS * 1000;
      } finally {
        loading = false;
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), 1000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [active]);

  return { svg, secondsLeft, problem };
}

type CodeView = {
  /** null tant que le code n'est pas disponible */
  svg: string | null;
  problem: string | null;
  /** null pour un code fixe (affiche) */
  secondsLeft: number | null;
};

function GateCode({ svg, problem, secondsLeft, className }: CodeView & { className: string }) {
  if (!svg) {
    return (
      <p role="status" className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
        {problem ?? "Chargement du code…"}
      </p>
    );
  }
  return (
    <>
      <div
        className={`aspect-square border bg-white [&_svg]:size-full ${className}`}
        role="img"
        aria-label="QR code d'entrée de la salle"
        dangerouslySetInnerHTML={{ __html: svg }} // SVG généré par notre serveur
      />
      {secondsLeft !== null && <p className="text-center text-xs text-muted-foreground">Nouveau code dans {secondsLeft} s</p>}
    </>
  );
}

function GateFullScreen({ gym, children, ...code }: CodeView & { gym: string; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex overflow-auto bg-background p-6">
      {/* `m-auto` centre sans couper le haut quand l'écran est trop petit. */}
      <div className="m-auto flex flex-col items-center gap-5 text-center">
        <h1 className="text-3xl font-bold">{gym}</h1>
        <p className="text-lg">Scannez ce code avec votre téléphone pour valider votre entrée</p>
        <GateCode {...code} className="w-[min(80vw,60vh)] rounded-3xl p-4" />
        {children}
      </div>
    </div>
  );
}

/** Écran dédié (tablette à l'entrée) : le code en plein écran. */
export function GateScreen({ gym }: { gym: string }) {
  const code = useScreenCode(true);
  return (
    <GateFullScreen gym={gym} {...code}>
      <Link href="/reception/scan" className="text-sm text-muted-foreground underline">
        Quitter l&apos;écran d&apos;entrée
      </Link>
    </GateFullScreen>
  );
}

/** Le QR de la salle sur la page « Contrôle d'accès », pour que l'adhérent le scanne avec son téléphone. */
export function GatePanel({
  mode,
  posterSvg,
  gym,
  canConfigure,
}: {
  mode: GateQrMode;
  posterSvg: string | null;
  gym: string;
  canConfigure: boolean;
}) {
  const screen = useScreenCode(mode === "SCREEN");
  const [enlarged, setEnlarged] = useState(false);
  const code: CodeView = mode === "SCREEN" ? screen : { svg: posterSvg, problem: null, secondsLeft: null };

  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-4" aria-labelledby="qr-de-la-salle">
      <h2 id="qr-de-la-salle" className="text-sm font-medium">
        QR code de la salle
      </h2>
      {mode === "OFF" ? (
        <p className="text-sm text-muted-foreground">
          Désactivé : les adhérents ne peuvent pas valider leur entrée eux-mêmes.{" "}
          {canConfigure ? (
            <Link href="/admin/parametres#qr-salle" className="text-brand underline">
              L&apos;activer dans les paramètres
            </Link>
          ) : (
            "Demandez à l'administrateur de l'activer."
          )}
        </p>
      ) : (
        // Côte à côte sur écran moyen (peu de hauteur), empilé sur téléphone et dans la colonne latérale.
        <div className="flex flex-col items-center gap-3 sm:flex-row lg:flex-col">
          <div className="flex w-full max-w-52 shrink-0 flex-col gap-2 sm:w-44 lg:w-full lg:max-w-72">
            <GateCode {...code} className="w-full rounded-xl p-2" />
          </div>
          <div className="flex flex-col items-center gap-3 text-center sm:items-start sm:text-left lg:items-center lg:text-center">
            <p className="text-xs text-muted-foreground">
              L&apos;adhérent le scanne depuis son espace : « Scanner le QR de la salle ».
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => setEnlarged(true)}>
              Afficher en grand
            </Button>
            {mode === "SCREEN" && (
              <Link href="/reception/qr-salle" className="text-xs text-brand hover:underline">
                Ouvrir l&apos;écran dédié (tablette à l&apos;entrée)
              </Link>
            )}
          </div>
          {enlarged && (
            <GateFullScreen gym={gym} {...code}>
              <Button type="button" autoFocus onClick={() => setEnlarged(false)}>
                Fermer
              </Button>
            </GateFullScreen>
          )}
        </div>
      )}
    </section>
  );
}
