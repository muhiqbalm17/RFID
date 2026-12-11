export type FeedbackKind = "allowed" | "denied" | "write_success" | "tap";

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === "suspended") {
    sharedAudioCtx.resume().catch(() => undefined);
  }
  return sharedAudioCtx;
}

function beep(ctx: AudioContext, freq: number, startOffsetSec: number, durationSec: number, gainPeak = 0.14) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffsetSec);

  gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffsetSec);
  gain.gain.exponentialRampToValueAtTime(gainPeak, ctx.currentTime + startOffsetSec + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffsetSec + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffsetSec);
  osc.stop(ctx.currentTime + startOffsetSec + durationSec + 0.02);
}

/**
 * Emits hardware-style reader beep & mobile haptic feedback without blocking execution.
 */
export function playReaderFeedback(kind: FeedbackKind, enabled = true): void {
  if (!enabled || typeof window === "undefined") return;

  try {
    if ("vibrate" in navigator) {
      if (kind === "allowed") navigator.vibrate(55);
      else if (kind === "denied") navigator.vibrate([85, 55, 110]);
      else if (kind === "write_success") navigator.vibrate([40, 40, 80]);
      else navigator.vibrate(30);
    }
  } catch {
    // Ignore vibration errors on unsupported browsers
  }

  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (kind === "allowed") {
      beep(ctx, 1080, 0, 0.11);
    } else if (kind === "denied") {
      beep(ctx, 340, 0, 0.12);
      beep(ctx, 250, 0.15, 0.16);
    } else if (kind === "write_success") {
      beep(ctx, 880, 0, 0.09);
      beep(ctx, 1320, 0.11, 0.13);
    } else {
      beep(ctx, 760, 0, 0.06, 0.09);
    }
  } catch {
    // Ignore audio context autoplay errors
  }
}
