"use client";

import React, { useEffect, useRef, useState } from "react";
import type { DeviceCapabilities } from "@/lib/nfc/device-detect";
import type { Acr122uConnection } from "@/lib/nfc/acr122u-webusb";
import type { SerialConnection } from "@/lib/nfc/web-serial";
import { isValidUid, normalizeUid } from "@/lib/utils/uid";
import {
  AlertTriangleIcon,
  KeyboardReaderIcon,
  NfcCardIcon,
  ScanWaveIcon,
  UsbPlugIcon,
} from "../ui/Icons";

interface ScannerPanelProps {
  capabilities: DeviceCapabilities;
  isProcessingTap: boolean;
  isWebNfcScanning: boolean;
  webNfcError: string | null;
  onStartWebNfc: () => void;
  onStopWebNfc: () => void;
  globalWedgeEnabled: boolean;
  onToggleGlobalWedge: () => void;
  acrConnection: Acr122uConnection | null;
  acrAutoPoll: boolean;
  onConnectAcr: () => void;
  onDisconnectAcr: () => void;
  onReadAcrOnce: () => void;
  onToggleAcrAutoPoll: () => void;
  serialConnection: SerialConnection | null;
  onConnectSerial: () => void;
  onDisconnectSerial: () => void;
  onSubmitUid: (uid: string, mode: "keyboard_wedge" | "manual") => void;
}

export function ScannerPanel({
  capabilities,
  isProcessingTap,
  isWebNfcScanning,
  webNfcError,
  onStartWebNfc,
  onStopWebNfc,
  globalWedgeEnabled,
  onToggleGlobalWedge,
  acrConnection,
  acrAutoPoll,
  onConnectAcr,
  onDisconnectAcr,
  onReadAcrOnce,
  onToggleAcrAutoPoll,
  serialConnection,
  onConnectSerial,
  onDisconnectSerial,
  onSubmitUid,
}: ScannerPanelProps) {
  const [manualInput, setManualInput] = useState("");
  const [showGuide, setShowGuide] = useState(false);
  const wedgeInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (capabilities.platform === "desktop") {
      wedgeInputRef.current?.focus();
    }
  }, [capabilities.platform]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeUid(manualInput);
    if (!isValidUid(cleaned)) return;
    setManualInput("");
    onSubmitUid(cleaned, globalWedgeEnabled ? "keyboard_wedge" : "manual");
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm p-4 sm:p-5 space-y-4">
      {/* Top Status & Auto-Detection Banner */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-slate-100">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-semibold text-slate-900">Terminal Pemindai Kartu</h2>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                capabilities.hasWebNfc && capabilities.isSecureContext
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : capabilities.platform === "desktop"
                    ? "bg-sky-50 text-sky-700 border-sky-200"
                    : "bg-amber-50 text-amber-700 border-amber-200"
              }`}
            >
              {capabilities.statusTitle}
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Tempelkan kartu pada HP Android atau USB Reader Laptop untuk cek dan edit hak akses secara real-time.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 text-xs font-medium hover:bg-slate-100 transition-colors cursor-pointer"
        >
          {showGuide ? "Tutup Panduan" : "Panduan Perangkat"}
        </button>
      </div>

      {showGuide && capabilities.guidance.length > 0 ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
          <div className="text-xs font-semibold text-slate-800">
            Deteksi Perangkat: {capabilities.browserLabel}
          </div>
          <ul className="list-disc pl-4 space-y-1 text-xs text-slate-600 leading-relaxed">
            {capabilities.guidance.map((tip, i) => (
              <li key={i}>{tip}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {webNfcError ? (
        <div className="flex items-start gap-2.5 p-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs">
          <AlertTriangleIcon className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <p className="leading-relaxed">{webNfcError}</p>
        </div>
      ) : null}

      {/* Dual-Mode Controls Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Mode HP: Web NFC */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <NfcCardIcon className="w-4 h-4 text-sky-600" />
                Mode HP (Web NFC API)
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {capabilities.hasWebNfc && capabilities.isSecureContext
                  ? "Siap membaca Serial/UID & NDEF di Chrome Android."
                  : "Hanya aktif di Chrome/Edge Android via HTTPS."}
              </p>
            </div>
          </div>

          {isWebNfcScanning ? (
            <button
              type="button"
              onClick={onStopWebNfc}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition-all cursor-pointer shadow-sm"
            >
              <span className="w-2 h-2 rounded-full bg-white animate-ping" />
              Scanning NFC Aktif — Ketuk untuk Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={onStartWebNfc}
              disabled={!capabilities.hasWebNfc || !capabilities.isSecureContext || isProcessingTap}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-all cursor-pointer disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed shadow-sm"
            >
              <ScanWaveIcon className="w-4 h-4" />
              Scan via NFC HP
            </button>
          )}
        </div>

        {/* Mode Laptop: USB Keyboard Wedge & Manual Lookup */}
        <form
          onSubmit={handleFormSubmit}
          className="lg:col-span-5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
              <KeyboardReaderIcon className="w-4 h-4 text-sky-600" />
              Mode Laptop (USB Keyboard Wedge)
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={globalWedgeEnabled}
                onChange={onToggleGlobalWedge}
                className="w-3.5 h-3.5 accent-slate-900 rounded cursor-pointer"
              />
              Listener Global
            </label>
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={wedgeInputRef}
              type="text"
              data-scanner-input="true"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="Tap kartu di USB Reader atau ketik UID..."
              className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900 transition-all"
            />
            <button
              type="submit"
              disabled={!isValidUid(manualInput) || isProcessingTap}
              className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-all cursor-pointer disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed shrink-0"
            >
              {isProcessingTap ? "Cek..." : "Cek UID"}
            </button>
          </div>
        </form>

        {/* Mode Laptop Lanjutan: ACR122U WebUSB & Web Serial */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-2.5">
          <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
            <UsbPlugIcon className="w-4 h-4 text-sky-600" />
            USB Native (ACR122U / Serial)
          </div>

          <div className="space-y-2">
            {acrConnection ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onReadAcrOnce}
                    disabled={isProcessingTap}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Baca ACR122U
                  </button>
                  <button
                    type="button"
                    onClick={onDisconnectAcr}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-100 cursor-pointer"
                  >
                    Putus
                  </button>
                </div>
                <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={acrAutoPoll}
                    onChange={onToggleAcrAutoPoll}
                    className="w-3.5 h-3.5 accent-sky-600"
                  />
                  Auto-Poll kartu ACR122U (tiap 1.2 dtk)
                </label>
              </div>
            ) : (
              <button
                type="button"
                onClick={onConnectAcr}
                disabled={!capabilities.hasWebUsb}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {capabilities.hasWebUsb ? "Hubungkan ACR122U (WebUSB)" : "WebUSB Tidak Tersedia"}
              </button>
            )}

            {serialConnection ? (
              <button
                type="button"
                onClick={onDisconnectSerial}
                className="w-full px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-medium hover:bg-emerald-100 transition-colors cursor-pointer"
              >
                Serial Terhubung (Klik untuk Putus)
              </button>
            ) : (
              <button
                type="button"
                onClick={onConnectSerial}
                disabled={!capabilities.hasWebSerial}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {capabilities.hasWebSerial ? "Hubungkan Web Serial Reader" : "Web Serial Tidak Tersedia"}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
