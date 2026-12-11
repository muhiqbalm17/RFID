"use client";

import { useEffect, useRef } from "react";
import { isValidUid, normalizeUid } from "@/lib/utils/uid";

interface UseKeyboardWedgeOptions {
  enabled: boolean;
  onScan: (uid: string) => void;
}

/**
 * Listens for USB RFID/NFC Keyboard Wedge readers globally when focus is not inside
 * another editable form field. Fast burst + Enter captures the card UID reliably.
 */
export function useKeyboardWedge({ enabled, onScan }: UseKeyboardWedgeOptions) {
  const bufferRef = useRef<string>("");
  const lastKeyTimeRef = useRef<number>(0);
  const lastTriggeredRef = useRef<{ uid: string; at: number }>({ uid: "", at: 0 });
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() ?? "";
      const isDedicatedScannerInput = target?.getAttribute("data-scanner-input") === "true";
      const isEditable =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(target?.isContentEditable);

      // Dedicated scanner input handles its own Enter submission
      if (isDedicatedScannerInput || isEditable) {
        return;
      }

      const now = performance.now();
      const elapsed = now - lastKeyTimeRef.current;

      if (event.key === "Enter") {
        const candidate = normalizeUid(bufferRef.current);
        bufferRef.current = "";
        lastKeyTimeRef.current = 0;

        if (isValidUid(candidate)) {
          const dupWindow =
            lastTriggeredRef.current.uid === candidate && now - lastTriggeredRef.current.at < 800;
          if (!dupWindow) {
            event.preventDefault();
            lastTriggeredRef.current = { uid: candidate, at: now };
            onScanRef.current(candidate);
          }
        }
        return;
      }

      if (event.key.length === 1 && /^[a-zA-Z0-9:\-_]$/.test(event.key)) {
        // Reset buffer if idle longer than 180ms (likely incidental key press, not reader burst)
        if (elapsed > 180) {
          bufferRef.current = "";
        }
        bufferRef.current += event.key;
        lastKeyTimeRef.current = now;
      } else if (event.key === "Escape") {
        bufferRef.current = "";
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [enabled]);
}
