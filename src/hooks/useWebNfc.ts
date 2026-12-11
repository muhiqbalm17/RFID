"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeUid } from "@/lib/utils/uid";
import type { DecodedNdefRecord } from "@/types/database";

function decodeNdefRecords(message?: NDEFMessage): DecodedNdefRecord[] {
  if (!message || !message.records) return [];
  const list: DecodedNdefRecord[] = [];

  for (const record of message.records) {
    let text = "";
    try {
      if (record.data) {
        const decoder = new TextDecoder(record.encoding || "utf-8");
        text = decoder.decode(record.data);
      }
    } catch {
      text = "[Data biner tidak dapat didekode sebagai teks]";
    }
    list.push({
      recordType: record.recordType,
      mediaType: record.mediaType,
      encoding: record.encoding,
      lang: record.lang,
      text,
    });
  }
  return list;
}

export function useWebNfc() {
  const [isScanning, setIsScanning] = useState(false);
  const [isWriting, setIsWriting] = useState(false);
  const [lastSerial, setLastSerial] = useState<string | null>(null);
  const [lastRecords, setLastRecords] = useState<DecodedNdefRecord[]>([]);
  const [nfcError, setNfcError] = useState<string | null>(null);

  const scanControllerRef = useRef<AbortController | null>(null);
  const writeControllerRef = useRef<AbortController | null>(null);

  const stopScan = useCallback(() => {
    if (scanControllerRef.current) {
      scanControllerRef.current.abort();
      scanControllerRef.current = null;
    }
    setIsScanning(false);
  }, []);

  const cancelWrite = useCallback(() => {
    if (writeControllerRef.current) {
      writeControllerRef.current.abort();
      writeControllerRef.current = null;
    }
    setIsWriting(false);
  }, []);

  useEffect(() => {
    return () => {
      scanControllerRef.current?.abort();
      writeControllerRef.current?.abort();
    };
  }, []);

  const startScan = useCallback(
    async (onCardRead: (uid: string, records: DecodedNdefRecord[]) => void) => {
      setNfcError(null);

      if (typeof window === "undefined" || !("NDEFReader" in window) || !window.NDEFReader) {
        const msg = "Perangkat/browser ini belum mendukung Web NFC API. Gunakan Chrome di HP Android.";
        setNfcError(msg);
        throw new Error(msg);
      }

      if (!window.isSecureContext) {
        const msg = "Web NFC wajib dijalankan melalui HTTPS (atau localhost).";
        setNfcError(msg);
        throw new Error(msg);
      }

      stopScan();
      const controller = new AbortController();
      scanControllerRef.current = controller;

      const reader = new window.NDEFReader();
      reader.onreading = (event: NDEFReadingEvent) => {
        const uid = normalizeUid(event.serialNumber || "");
        const records = decodeNdefRecords(event.message);
        setLastSerial(uid || null);
        setLastRecords(records);
        setNfcError(null);
        if (uid) {
          onCardRead(uid, records);
        } else {
          setNfcError("Kartu terbaca tanpa Serial Number / UID. Coba tempel ulang lebih rapat.");
        }
      };

      reader.onreadingerror = () => {
        setNfcError("Gagal membaca chip NFC. Pastikan kartu berada stabil di belakang antena NFC HP.");
      };

      try {
        setIsScanning(true);
        await reader.scan({ signal: controller.signal });
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          setIsScanning(false);
          return;
        }
        setIsScanning(false);
        const raw = err instanceof Error ? err.message : String(err);
        let friendly = `Gagal mengaktifkan NFC HP: ${raw}`;
        if (raw.toLowerCase().includes("permission") || raw.toLowerCase().includes("notallowed")) {
          friendly = "Izin NFC ditolak di browser. Aktifkan izin NFC pada pengaturan situs Chrome.";
        } else if (raw.toLowerCase().includes("notsupported")) {
          friendly = "Sensor NFC HP mati atau tidak tersedia pada perangkat ini.";
        }
        setNfcError(friendly);
        throw new Error(friendly);
      }
    },
    [stopScan]
  );

  const writeTagText = useCallback(
    async (text: string): Promise<void> => {
      setNfcError(null);
      if (typeof window === "undefined" || !("NDEFReader" in window) || !window.NDEFReader) {
        throw new Error("Web NFC hanya tersedia di Chrome/Edge Android.");
      }
      if (!window.isSecureContext) {
        throw new Error("Penulisan Web NFC wajib dijalankan di koneksi HTTPS.");
      }

      cancelWrite();
      const controller = new AbortController();
      writeControllerRef.current = controller;

      const reader = new window.NDEFReader();
      setIsWriting(true);
      try {
        await reader.write(
          {
            records: [
              {
                recordType: "text",
                lang: "id",
                encoding: "utf-8",
                data: text,
              },
            ],
          },
          { overwrite: true, signal: controller.signal }
        );
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err);
        if ((err as Error).name === "AbortError") {
          throw new Error("Proses penulisan NFC dibatalkan.");
        }
        if (raw.toLowerCase().includes("read-only") || raw.toLowerCase().includes("notallowed")) {
          throw new Error("Kartu terkunci (read-only) atau tidak mendukung penulisan NDEF.");
        }
        throw new Error(`Gagal menulis ke kartu NFC: ${raw}`);
      } finally {
        writeControllerRef.current = null;
        setIsWriting(false);
      }
    },
    [cancelWrite]
  );

  return {
    isScanning,
    isWriting,
    lastSerial,
    lastRecords,
    nfcError,
    startScan,
    stopScan,
    writeTagText,
    cancelWrite,
  };
}
