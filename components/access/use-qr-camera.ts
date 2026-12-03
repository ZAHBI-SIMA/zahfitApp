"use client";

import { useEffect, useEffectEvent, useRef, type RefObject } from "react";

const SAME_CODE_COOLDOWN_MS = 4000;

type BarcodeDetectorLike = { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> };
declare global {
  interface Window {
    BarcodeDetector?: new (options: { formats: string[] }) => BarcodeDetectorLike;
  }
}

/**
 * Lit les QR codes avec la caméra arrière tant que `active` est vrai.
 * Un même code n'est signalé qu'une fois toutes les 4 s ; rien n'est lu
 * tant que `busy` est vrai (une vérification est déjà en cours).
 */
export function useQrCamera(
  videoRef: RefObject<HTMLVideoElement | null>,
  options: { active: boolean; busy: RefObject<boolean>; onCode: (text: string) => void; onUnavailable: () => void },
) {
  const { active, busy } = options;
  const lastCode = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const found = useEffectEvent(options.onCode);
  const unavailable = useEffectEvent(options.onUnavailable);

  useEffect(() => {
    if (!active) return;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let cancelled = false;
    const release = () => stream?.getTracks().forEach((t) => t.stop());

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        // Arrêt demandé pendant que le navigateur demandait l'autorisation : on rend la caméra.
        if (cancelled || !videoRef.current) return release();
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();

        // BarcodeDetector (Android, macOS) sinon jsQR, chargé à la demande.
        const detector = window.BarcodeDetector ? new window.BarcodeDetector({ formats: ["qr_code"] }) : null;
        const jsQR = detector ? null : (await import("jsqr")).default;
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (cancelled) return;

        timer = setInterval(async () => {
          if (busy.current || video.readyState < 2) return;
          let text: string | null = null;
          if (detector) {
            text = (await detector.detect(video))[0]?.rawValue ?? null;
          } else if (jsQR && ctx) {
            const scale = Math.min(1, 480 / video.videoWidth);
            canvas.width = Math.round(video.videoWidth * scale);
            canvas.height = Math.round(video.videoHeight * scale);
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
            text = jsQR(image.data, image.width, image.height, { inversionAttempts: "dontInvert" })?.data ?? null;
          }
          if (!text || cancelled) return;
          const now = Date.now();
          if (text === lastCode.current.text && now - lastCode.current.at < SAME_CODE_COOLDOWN_MS) return;
          lastCode.current = { text, at: now };
          found(text);
        }, 250);
      } catch {
        release();
        if (!cancelled) unavailable();
      }
    })();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      release();
    };
  }, [active, busy, videoRef]);
}
