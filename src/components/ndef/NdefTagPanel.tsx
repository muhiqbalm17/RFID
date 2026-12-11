"use client";

import React, { useState } from "react";
import type { DeviceCapabilities } from "@/lib/nfc/device-detect";
import {
  readAcr122uNdef,
  writeAcr122uNdefText,
  type Acr122uConnection,
} from "@/lib/nfc/acr122u-webusb";
import { sendSerialCommand, type SerialConnection } from "@/lib/nfc/web-serial";
import { formatUidDisplay } from "@/lib/utils/uid";
import type { DecodedNdefRecord } from "@/types/database";
import { AlertTriangleIcon, CheckCircleIcon, ScanWaveIcon, WriteTagIcon } from "../ui/Icons";

interface NdefTagPanelProps {
  capabilities: DeviceCapabilities;
  isWebNfcScanning: boolean;
  isWebNfcWriting: boolean;
  lastSerial: string | null;
  lastRecords: DecodedNdefRecord[];
  onStartWebNfcRead: () => void;
  onStopWebNfcRead: () => void;
  onWriteWebNfcText: (text: string) => Promise<void>;
  onCancelWebNfcWrite: () => void;
  acrConnection: Acr122uConnection | null;
  serialConnection: SerialConnection | null;
  onLogNdefWrite: (uid: string, mode: "web_nfc" | "web_usb" | "web_serial", text: string) => Promise<void>;
  onNotify: (title: string, variant: "success" | "error" | "info", desc?: string) => void;
}

export function NdefTagPanel({
  capabilities,
  isWebNfcScanning,
  isWebNfcWriting,
  lastSerial,
  lastRecords,
  onStartWebNfcRead,
  onStopWebNfcRead,
  onWriteWebNfcText,
  onCancelWebNfcWrite,
  acrConnection,
  serialConnection,
  onLogNdefWrite,
  onNotify,
}: NdefTagPanelProps) {
  const [payloadText, setPayloadText] = useState("");
  const [acrReadResult, setAcrReadResult] = useState<{
    uid: string;
    records: DecodedNdefRecord[];
  } | null>(null);
  const [isBusyHardware, setIsBusyHardware] = useState(false);

  const displayedUid = acrReadResult?.uid ?? lastSerial;
  const displayedRecords = acrReadResult?.records ?? lastRecords;

  const handleWriteViaWebNfc = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = payloadText.trim();
    if (!clean) {
      onNotify("Isi Teks Kosong", "error", "Masukkan teks atau ID yang ingin ditulis ke kartu.");
      return;
    }
    try {
      await onWriteWebNfcText(clean);
      await onLogNdefWrite(displayedUid ?? "NDEF_TAG", "web_nfc", clean);
      onNotify("Berhasil Menulis Tag NFC", "success", `Data "${clean}" tersimpan ke chip kartu.`);
    } catch (err) {
      onNotify("Gagal Menulis Tag", "error", err instanceof Error ? err.message : String(err));
    }
  };

  const handleReadAcrNdef = async () => {
    if (!acrConnection) return;
    setIsBusyHardware(true);
    try {
      const res = await readAcr122uNdef(acrConnection);
      setAcrReadResult(res);
      onNotify(
        "Isi Tag ACR122U Terbaca",
        "success",
        `${res.records.length} record NDEF ditemukan pada UID ${formatUidDisplay(res.uid)}`
      );
    } catch (err) {
      onNotify("Gagal Membaca NDEF ACR122U", "error", err instanceof Error ? err.message : String(err));
    } finally {
      setIsBusyHardware(false);
    }
  };

  const handleWriteAcrNdef = async () => {
    if (!acrConnection) return;
    const clean = payloadText.trim();
    if (!clean) {
      onNotify("Isi Teks Kosong", "error", "Masukkan teks yang ingin ditulis ke tag.");
      return;
    }
    setIsBusyHardware(true);
    try {
      const uid = await writeAcr122uNdefText(acrConnection, clean);
      await onLogNdefWrite(uid, "web_usb", clean);
      const fresh = await readAcr122uNdef(acrConnection);
      setAcrReadResult(fresh);
      onNotify("Berhasil Tulis NDEF via ACR122U", "success", `Data tersimpan pada UID ${formatUidDisplay(uid)}.`);
    } catch (err) {
      onNotify("Gagal Tulis ACR122U", "error", err instanceof Error ? err.message : String(err));
    } finally {
      setIsBusyHardware(false);
    }
  };

  const handleWriteSerial = async () => {
    if (!serialConnection) return;
    const clean = payloadText.trim();
    if (!clean) {
      onNotify("Isi Teks Kosong", "error", "Masukkan teks yang ingin dikirim ke reader serial.");
      return;
    }
    setIsBusyHardware(true);
    try {
      await sendSerialCommand(serialConnection.port, `WRITE:${clean}`);
      await onLogNdefWrite(displayedUid ?? "SERIAL_TAG", "web_serial", clean);
      onNotify("Perintah Write Serial Terkirim", "success", `Perintah WRITE:${clean} dikirim ke port serial.`);
    } catch (err) {
      onNotify("Gagal Kirim Serial", "error", err instanceof Error ? err.message : String(err));
    } finally {
      setIsBusyHardware(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-2">
        <h2 className="text-base font-semibold text-slate-900">
          Modul Read &amp; Write Tag NFC (13.56 MHz Writable)
        </h2>
        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
          Membaca isi record NDEF dan menulis ulang payload teks/ID ke chip NFC yang tidak terkunci (seperti NTAG213/215/216 atau Mifare Ultralight). Reader Keyboard Wedge hanya dapat membaca UID, sehingga proses tulis memerlukan <strong>Web NFC HP</strong> atau <strong>ACR122U / Web Serial</strong>.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Read NDEF Panel */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-slate-900">Baca Isi Memori NDEF</h3>
              <p className="text-xs text-slate-500">Tempelkan kartu NFC 13.56 MHz untuk melihat record di chip.</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {isWebNfcScanning ? (
              <button
                type="button"
                onClick={onStopWebNfcRead}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer"
              >
                Hentikan Scan Baca
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartWebNfcRead}
                disabled={!capabilities.hasWebNfc || !capabilities.isSecureContext}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
              >
                <ScanWaveIcon className="w-4 h-4" />
                Baca via NFC HP
              </button>
            )}

            {acrConnection ? (
              <button
                type="button"
                onClick={() => void handleReadAcrNdef()}
                disabled={isBusyHardware}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 cursor-pointer disabled:opacity-50"
              >
                {isBusyHardware ? "Membaca..." : "Baca NDEF via ACR122U"}
              </button>
            ) : null}
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-500 font-medium">Serial / UID Terbaca</span>
              <span className="font-mono font-semibold text-slate-900">
                {displayedUid ? formatUidDisplay(displayedUid) : "Belum ada kartu dibaca"}
              </span>
            </div>

            {displayedRecords.length === 0 ? (
              <div className="text-xs text-slate-500 py-4 text-center border-t border-slate-200">
                Belum ada record NDEF terbaca (atau chip masih kosong).
              </div>
            ) : (
              <div className="space-y-2 border-t border-slate-200 pt-3">
                {displayedRecords.map((rec, i) => (
                  <div key={i} className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-slate-700">
                        Record #{i + 1}: {rec.recordType}
                      </span>
                      {rec.lang ? (
                        <span className="text-slate-500 font-mono">lang: {rec.lang}</span>
                      ) : null}
                    </div>
                    <div className="text-xs sm:text-sm font-mono text-slate-900 break-all bg-slate-50 p-2 rounded-lg border border-slate-100">
                      {rec.text || "(kosong)"}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Write NDEF Panel */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
          <div className="pb-3 border-b border-slate-100">
            <h3 className="text-sm sm:text-base font-semibold text-slate-900">Tulis Ulang Data NDEF</h3>
            <p className="text-xs text-slate-500">
              Menimpa isi record teks chip dengan data baru. Pastikan kartu tidak dikunci permanen (read-only).
            </p>
          </div>

          <form onSubmit={handleWriteViaWebNfc} className="space-y-3.5">
            <label className="block space-y-1.5 text-xs">
              <span className="font-medium text-slate-700">Teks / ID Baru untuk Ditulis ke Chip</span>
              <textarea
                rows={4}
                value={payloadText}
                onChange={(e) => setPayloadText(e.target.value)}
                placeholder="Contoh: EMP-202612-001|Budi Santoso|KANTIN"
                className="w-full p-3 rounded-xl border border-slate-300 bg-white font-mono text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </label>

            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Panjang payload: {new TextEncoder().encode(payloadText).length} byte</span>
              <button
                type="button"
                onClick={() => setPayloadText("EMP-202612-001|AKSES-AKTIF")}
                className="text-sky-600 hover:text-sky-700 font-medium cursor-pointer"
              >
                Isi contoh format ID
              </button>
            </div>

            {isWebNfcWriting ? (
              <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-sky-900 font-medium">
                  <CheckCircleIcon className="w-4 h-4 text-sky-600 animate-pulse" />
                  Tempelkan kartu ke belakang HP Android sekarang...
                </div>
                <button
                  type="button"
                  onClick={onCancelWebNfcWrite}
                  className="px-2.5 py-1 rounded-lg bg-white border border-sky-200 text-xs font-medium text-sky-800 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="submit"
                disabled={!capabilities.hasWebNfc || !capabilities.isSecureContext || isWebNfcWriting}
                className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 cursor-pointer disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed shadow-sm"
              >
                <WriteTagIcon className="w-4 h-4" />
                {isWebNfcWriting ? "Menunggu Tap Kartu..." : "Tulis via NFC HP"}
              </button>

              {acrConnection ? (
                <button
                  type="button"
                  onClick={() => void handleWriteAcrNdef()}
                  disabled={isBusyHardware}
                  className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 text-white text-xs sm:text-sm font-semibold hover:bg-sky-700 cursor-pointer disabled:opacity-50"
                >
                  {isBusyHardware ? "Menulis..." : "Tulis via ACR122U"}
                </button>
              ) : null}

              {serialConnection ? (
                <button
                  type="button"
                  onClick={() => void handleWriteSerial()}
                  disabled={isBusyHardware}
                  className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Kirim WRITE via Serial
                </button>
              ) : null}
            </div>
          </form>

          {!capabilities.hasWebNfc && !acrConnection && !serialConnection ? (
            <div className="flex items-start gap-2 p-3 rounded-xl border border-amber-200 bg-amber-50 text-xs text-amber-900">
              <AlertTriangleIcon className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
              <span>
                Buka aplikasi di <strong>Chrome Android (HTTPS)</strong> atau hubungkan <strong>ACR122U / Serial Reader</strong> di tab Scanner untuk mengaktifkan tombol penulisan tag.
              </span>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
