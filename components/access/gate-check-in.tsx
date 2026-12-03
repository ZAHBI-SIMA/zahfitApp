"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { selfCheckInAction } from "@/modules/access/access.actions";
import type { ScanResult } from "@/modules/access/types";
import { ScanVerdict } from "./scan-display";
import { useQrCamera } from "./use-qr-camera";

/** Durée d'affichage du verdict : le temps de le montrer à l'accueil, pas davantage. */
const VERDICT_MS = 2 * 60_000;

/**
 * L'adhérent valide son entrée avec le QR code de la salle : en le scannant
 * ici avec la caméra, ou en arrivant par l'adresse que l'appareil photo du
 * téléphone a lue (`scanned`), qu'il confirme alors d'un geste.
 */
export function GateCheckIn({ scanned, autoStart = false }: { scanned?: string; autoStart?: boolean }) {
  // `autoStart` : l'adhérent vient de toucher « Scanner » sur son accueil, la caméra s'ouvre sans second geste.
  const [cameraOn, setCameraOn] = useState(autoStart && !scanned);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const inFlight = useRef(false);

  const submit = useCallback(async (code: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setCameraOn(false);
    setError(null);
    setResult(null);
    try {
      const response = await selfCheckInAction(code, crypto.randomUUID());
      if (response.ok) setResult(response.data);
      else setError(response.message);
    } catch {
      setError("Pas de connexion. Réessayez, ou présentez votre QR code à l'accueil.");
    }
    inFlight.current = false;
    setBusy(false);
  }, []);

  // Next.js conserve l'écran quitté (Activity) : sans cette remise à zéro, l'ancien
  // verdict réapparaîtrait avec son horloge « en direct » et la caméra ne se rouvrirait pas.
  useLayoutEffect(
    () => () => {
      setResult(null);
      setError(null);
      setCameraOn(autoStart && !scanned);
    },
    [autoStart, scanned],
  );

  // Même page laissée ouverte : le verdict s'efface pour ne pas resservir de laissez-passer.
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(null), VERDICT_MS);
    return () => clearTimeout(timer);
  }, [result]);

  useQrCamera(videoRef, {
    active: cameraOn,
    busy: inFlight,
    onCode: (text) => void submit(text),
    onUnavailable: () => {
      setError("Caméra indisponible : autorisez-la dans le navigateur, ou utilisez l'appareil photo du téléphone.");
      setCameraOn(false);
    },
  });

  return (
    <div className="flex w-full flex-col gap-3">
      {scanned && !result ? (
        <Button type="button" className="h-12 text-base" disabled={busy} onClick={() => void submit(scanned)}>
          {busy ? "Vérification…" : "Valider mon entrée"}
        </Button>
      ) : (
        <Button
          type="button"
          className="h-12 text-base"
          variant={cameraOn ? "outline" : "default"}
          disabled={busy}
          onClick={() => {
            setResult(null);
            setError(null);
            setCameraOn((on) => !on);
          }}
        >
          {busy ? "Vérification…" : cameraOn ? "Arrêter la caméra" : "Scanner le QR de la salle"}
        </Button>
      )}
      {cameraOn && <video ref={videoRef} muted playsInline className="aspect-square w-full rounded-xl bg-black object-cover" />}
      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {result && (
        <ScanVerdict result={result}>
          <LiveClock />
          {!result.granted && <p className="text-sm">Adressez-vous à l&apos;accueil.</p>}
        </ScanVerdict>
      )}
    </div>
  );
}

/** L'heure qui défile distingue l'écran en direct d'une capture d'écran montrée à l'accueil. */
function LiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <p className="font-mono text-2xl font-semibold tabular-nums">{now.toLocaleTimeString("fr-FR")}</p>;
}
