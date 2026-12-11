"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityLogsPanel } from "@/components/logs/ActivityLogsPanel";
import { DirectoryPanel } from "@/components/directory/DirectoryPanel";
import { AppHeader, type AppTab } from "@/components/layout/AppHeader";
import { MobileNav } from "@/components/layout/MobileNav";
import { NdefTagPanel } from "@/components/ndef/NdefTagPanel";
import { CardProfileEditor } from "@/components/scanner/CardProfileEditor";
import { RegisterCardModal } from "@/components/scanner/RegisterCardModal";
import { ScannerPanel } from "@/components/scanner/ScannerPanel";
import { AlertTriangleIcon } from "@/components/ui/Icons";
import { useToast } from "@/components/ui/Toast";
import { useCardGateStore } from "@/hooks/useCardGateStore";
import { useKeyboardWedge } from "@/hooks/useKeyboardWedge";
import { useWebNfc } from "@/hooks/useWebNfc";
import {
  connectAcr122u,
  disconnectAcr122u,
  readAcr122uUid,
  type Acr122uConnection,
} from "@/lib/nfc/acr122u-webusb";
import {
  detectDeviceCapabilities,
  INITIAL_DEVICE_CAPABILITIES,
  type DeviceCapabilities,
} from "@/lib/nfc/device-detect";
import { connectSerialReader, type SerialConnection } from "@/lib/nfc/web-serial";
import {
  createFacility,
  deleteCard,
  deleteFacility,
  generateNextEmployeeId,
  processCardTap,
  recordAccessLog,
  registerNewCard,
  resetAllDailyQuotas,
  toggleFacilityActive,
  updateCardAndPermissions,
  consumeCardQuota,
} from "@/lib/supabase/repository";
import { playReaderFeedback } from "@/lib/utils/feedback";
import { formatUidDisplay, normalizeUid } from "@/lib/utils/uid";
import type { CardRole, CardStatus, CardWithPermissions, ScanMode } from "@/types/database";

export default function HomePage() {
  const { showToast } = useToast();
  const store = useCardGateStore();
  const webNfc = useWebNfc();

  const [activeTab, setActiveTab] = useState<AppTab>("scanner");
  const [capabilities, setCapabilities] = useState<DeviceCapabilities>(
    INITIAL_DEVICE_CAPABILITIES
  );
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [globalWedgeEnabled, setGlobalWedgeEnabled] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [isProcessingTap, setIsProcessingTap] = useState(false);
  const [isSavingCard, setIsSavingCard] = useState(false);
  const [isUsingQuota, setIsUsingQuota] = useState(false);

  const [registerModalOpen, setRegisterModalOpen] = useState(false);
  const [pendingRegisterUid, setPendingRegisterUid] = useState("");
  const [suggestedEmpId, setSuggestedEmpId] = useState("EMP-202612-001");
  const [isRegistering, setIsRegistering] = useState(false);

  const [acrConnection, setAcrConnection] = useState<Acr122uConnection | null>(null);
  const [acrAutoPoll, setAcrAutoPoll] = useState(false);
  const lastPolledAcrUidRef = useRef<string>("");

  const [serialConnection, setSerialConnection] = useState<SerialConnection | null>(null);
  const acrConnectionRef = useRef<Acr122uConnection | null>(null);
  const serialConnectionRef = useRef<SerialConnection | null>(null);
  acrConnectionRef.current = acrConnection;
  serialConnectionRef.current = serialConnection;

  useEffect(() => {
    setCapabilities(detectDeviceCapabilities());
  }, []);

  const handleCardTap = useCallback(
    async (rawUid: string, scanMode: ScanMode) => {
      const uid = normalizeUid(rawUid);
      if (!uid) return;

      if (!store.configured) {
        showToast(
          "Supabase Belum Dikonfigurasi",
          "error",
          "Isi .env.local terlebih dahulu untuk memeriksa UID di database."
        );
        return;
      }

      setIsProcessingTap(true);
      try {
        const result = await processCardTap({
          rawUid: uid,
          deviceName: capabilities.browserLabel,
          scanMode,
        });

        if (result.isRegistered && result.card) {
          store.setActiveCard(result.card);
          setRegisterModalOpen(false);
          playReaderFeedback(result.status === "allowed" ? "allowed" : "denied", soundEnabled);
          showToast(
            result.status === "allowed" ? "Kartu Terverifikasi" : "Akses Kartu Ditolak",
            result.status === "allowed" ? "success" : "error",
            result.reason
          );
        } else {
          store.setActiveCard(null);
          playReaderFeedback("denied", soundEnabled);
          const nextId = await generateNextEmployeeId("EMP").catch(() => "EMP-202612-001");
          setPendingRegisterUid(result.uid);
          setSuggestedEmpId(nextId);
          setRegisterModalOpen(true);
          showToast(
            "Kartu Belum Terdaftar",
            "info",
            `UID ${formatUidDisplay(result.uid)} siap didaftarkan.`
          );
        }

        // Refresh logs cache in background
        void store.loadAccessLogs(undefined, true).catch(() => undefined);
      } catch (err) {
        playReaderFeedback("denied", soundEnabled);
        showToast(
          "Gagal Memproses Tap Kartu",
          "error",
          err instanceof Error ? err.message : String(err)
        );
      } finally {
        setIsProcessingTap(false);
      }
    },
    [capabilities.browserLabel, showToast, soundEnabled, store]
  );

  // Global Keyboard Wedge Listener
  useKeyboardWedge({
    enabled: globalWedgeEnabled && activeTab === "scanner" && !registerModalOpen,
    onScan: (uid) => {
      void handleCardTap(uid, "keyboard_wedge");
    },
  });

  // Web NFC handlers
  const handleStartWebNfc = useCallback(async () => {
    try {
      await webNfc.startScan((uid) => {
        if (activeTab === "scanner") {
          void handleCardTap(uid, "web_nfc");
        } else {
          playReaderFeedback("tap", soundEnabled);
          showToast("Chip NFC Terbaca", "success", `UID ${formatUidDisplay(uid)} berhasil dibaca.`);
        }
      });
      showToast("Scanner NFC HP Aktif", "info", "Tempelkan kartu ke bagian belakang HP Android.");
    } catch (err) {
      showToast("Web NFC Tidak Dapat Diaktifkan", "error", err instanceof Error ? err.message : String(err));
    }
  }, [activeTab, handleCardTap, showToast, soundEnabled, webNfc]);

  // ACR122U WebUSB handlers
  const handleConnectAcr = async () => {
    try {
      const conn = await connectAcr122u();
      setAcrConnection(conn);
      showToast(
        "ACR122U Terhubung",
        "success",
        conn.device.productName ?? "Reader USB ACR122U siap digunakan."
      );
    } catch (err) {
      showToast("Gagal Menghubungkan ACR122U", "error", err instanceof Error ? err.message : String(err));
    }
  };

  const handleDisconnectAcr = async () => {
    setAcrAutoPoll(false);
    lastPolledAcrUidRef.current = "";
    await disconnectAcr122u(acrConnection);
    setAcrConnection(null);
    showToast("ACR122U Diputuskan", "info");
  };

  const handleReadAcrOnce = useCallback(async () => {
    if (!acrConnection) return;
    try {
      const uid = await readAcr122uUid(acrConnection);
      await handleCardTap(uid, "web_usb");
    } catch (err) {
      showToast("Gagal Membaca ACR122U", "error", err instanceof Error ? err.message : String(err));
    }
  }, [acrConnection, handleCardTap, showToast]);

  // Optional ACR122U Auto-Poll with resting-card debounce
  useEffect(() => {
    if (!acrConnection || !acrAutoPoll) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      if (cancelled || isProcessingTap) return;
      try {
        const uid = await readAcr122uUid(acrConnection);
        if (uid && uid !== lastPolledAcrUidRef.current) {
          lastPolledAcrUidRef.current = uid;
          await handleCardTap(uid, "web_usb");
        }
      } catch {
        // Card removed from reader field -> reset last UID so next tap registers cleanly
        lastPolledAcrUidRef.current = "";
      }
    }, 1200);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [acrConnection, acrAutoPoll, handleCardTap, isProcessingTap]);

  // Web Serial handlers
  const handleConnectSerial = async () => {
    try {
      const conn = await connectSerialReader(
        (uid) => {
          void handleCardTap(uid, "web_serial");
        },
        undefined,
        (msg) => showToast("Koneksi Serial Terputus", "error", msg)
      );
      setSerialConnection(conn);
      showToast("Serial Reader Terhubung", "success", "Siap menerima UID melalui port serial.");
    } catch (err) {
      showToast("Gagal Menghubungkan Serial", "error", err instanceof Error ? err.message : String(err));
    }
  };

  const handleDisconnectSerial = async () => {
    if (serialConnection) {
      await serialConnection.stopReading();
      setSerialConnection(null);
      showToast("Serial Reader Diputuskan", "info");
    }
  };

  // Cleanup USB/Serial only on true unmount
  useEffect(() => {
    return () => {
      void disconnectAcr122u(acrConnectionRef.current);
      void serialConnectionRef.current?.stopReading();
    };
  }, []);

  const handleSaveCard = async (payload: {
    cardId: string;
    ownerName: string;
    employeeId: string;
    cardRole: CardRole;
    status: CardStatus;
    dailyQuotaLimit: number;
    remainingQuota: number;
    expiresAt: string | null;
    notes: string;
    permissions: Record<string, boolean>;
  }) => {
    setIsSavingCard(true);
    try {
      const updated = await updateCardAndPermissions(payload);
      store.applyOptimisticCard(updated);
      void store.loadCardsDirectory(undefined, true).catch(() => undefined);
      showToast("Perubahan Tersimpan", "success", `Hak akses ${updated.owner_name} berhasil diperbarui.`);
    } catch (err) {
      showToast("Gagal Menyimpan Perubahan", "error", err instanceof Error ? err.message : String(err));
    } finally {
      setIsSavingCard(false);
    }
  };

  const handleUseQuota = async (cardId: string) => {
    setIsUsingQuota(true);
    try {
      const res = await consumeCardQuota(cardId, capabilities.browserLabel, "manual");
      if (store.activeCard && store.activeCard.id === cardId && typeof res.remaining_quota === "number") {
        store.applyOptimisticCard({
          ...store.activeCard,
          remaining_quota: res.remaining_quota,
        });
      }
      playReaderFeedback(res.success ? "allowed" : "denied", soundEnabled);
      showToast(
        res.success ? "Kuota Berhasil Digunakan" : "Pemakaian Kuota Ditolak",
        res.success ? "success" : "error",
        res.message
      );
      void store.loadAccessLogs(undefined, true).catch(() => undefined);
    } catch (err) {
      showToast("Gagal Memotong Kuota", "error", err instanceof Error ? err.message : String(err));
    } finally {
      setIsUsingQuota(false);
    }
  };

  const handleRegisterNewCard = async (payload: {
    uid: string;
    ownerName: string;
    employeeId: string;
    cardRole: CardRole;
    status: CardStatus;
    dailyQuotaLimit: number;
    remainingQuota: number;
    expiresAt: string | null;
    notes: string;
    permissions: Record<string, boolean>;
  }) => {
    setIsRegistering(true);
    try {
      const created = await registerNewCard(payload);
      store.applyOptimisticCard(created);
      setRegisterModalOpen(false);
      playReaderFeedback("allowed", soundEnabled);
      showToast("Kartu Baru Terdaftar", "success", `${created.owner_name} (${created.employee_id}) aktif.`);
      void store.loadCardsDirectory(undefined, true).catch(() => undefined);
    } catch (err) {
      showToast("Gagal Mendaftarkan Kartu", "error", err instanceof Error ? err.message : String(err));
    } finally {
      setIsRegistering(false);
    }
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await store.refreshAll();
      showToast("Data Disinkronkan", "success", "Cache lokal diperbarui dari Supabase.");
    } catch (err) {
      showToast("Gagal Refresh Data", "error", err instanceof Error ? err.message : String(err));
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleSelectCardToEdit = (card: CardWithPermissions) => {
    store.setActiveCard(card);
    setActiveTab("scanner");
  };

  const handleDeleteCard = async (cardId: string) => {
    try {
      await deleteCard(cardId);
      if (store.activeCard?.id === cardId) {
        store.setActiveCard(null);
      }
      await store.loadCardsDirectory(undefined, true);
      showToast("Kartu Dihapus", "success");
    } catch (err) {
      showToast("Gagal Menghapus Kartu", "error", err instanceof Error ? err.message : String(err));
    }
  };

  const handleResetAllQuotas = async () => {
    try {
      const count = await resetAllDailyQuotas();
      await store.refreshAll();
      showToast("Reset Kuota Selesai", "success", `${count} kartu aktif dikembalikan ke kuota harian penuh.`);
    } catch (err) {
      showToast("Gagal Reset Kuota", "error", err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreateFacility = async (input: { name: string; description: string }) => {
    try {
      await createFacility(input);
      await store.loadFacilities(true);
      showToast("Area Fasilitas Ditambahkan", "success", `Area "${input.name}" siap diatur di profil kartu.`);
    } catch (err) {
      showToast("Gagal Menambah Area", "error", err instanceof Error ? err.message : String(err));
    }
  };

  const handleToggleFacility = async (facilityId: string, isActive: boolean) => {
    try {
      await toggleFacilityActive(facilityId, isActive);
      await store.loadFacilities(true);
      showToast("Status Area Diperbarui", "success");
    } catch (err) {
      showToast("Gagal Mengubah Area", "error", err instanceof Error ? err.message : String(err));
    }
  };

  const handleDeleteFacility = async (facilityId: string) => {
    try {
      await deleteFacility(facilityId);
      await store.loadFacilities(true);
      showToast("Area Dihapus", "success");
    } catch (err) {
      showToast("Gagal Menghapus Area", "error", err instanceof Error ? err.message : String(err));
    }
  };

  const handleLogNdefWrite = async (
    uid: string,
    mode: "web_nfc" | "web_usb" | "web_serial",
    text: string
  ) => {
    playReaderFeedback("write_success", soundEnabled);
    if (!store.configured) return;
    try {
      await recordAccessLog({
        cardId: store.activeCard?.id ?? null,
        uid,
        ownerNameSnapshot: store.activeCard?.owner_name ?? "Tag NDEF",
        deviceName: capabilities.browserLabel,
        scanMode: mode,
        actionType: "ndef_write",
        status: "allowed",
        reason: `Menulis NDEF: ${text.slice(0, 80)}`,
      });
      void store.loadAccessLogs(undefined, true).catch(() => undefined);
    } catch {
      // Non-blocking audit log error
    }
  };

  return (
    <div className="min-h-screen flex flex-col pb-20 md:pb-8">
      <AppHeader
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        realtimeStatus={store.realtimeStatus}
        browserLabel={capabilities.browserLabel}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((v) => !v)}
        isRefreshing={isRefreshing}
        onRefresh={() => void handleRefresh()}
      />

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {!store.configured ? (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3 text-amber-950">
            <AlertTriangleIcon className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
            <div className="space-y-1 text-xs sm:text-sm">
              <div className="font-semibold">Konfigurasi Supabase Diperlukan</div>
              <p className="leading-relaxed text-amber-900">
                Salin file <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">.env.example</code> menjadi{" "}
                <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">.env.local</code>, isi{" "}
                <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">NEXT_PUBLIC_SUPABASE_URL</code> dan{" "}
                <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, lalu jalankan{" "}
                <code className="font-mono bg-amber-100 px-1.5 py-0.5 rounded">supabase/schema.sql</code> di SQL Editor Supabase Anda.
              </p>
            </div>
          </div>
        ) : null}

        {activeTab === "scanner" ? (
          <div className="space-y-5">
            <ScannerPanel
              capabilities={capabilities}
              isProcessingTap={isProcessingTap}
              isWebNfcScanning={webNfc.isScanning}
              webNfcError={webNfc.nfcError}
              onStartWebNfc={() => void handleStartWebNfc()}
              onStopWebNfc={webNfc.stopScan}
              globalWedgeEnabled={globalWedgeEnabled}
              onToggleGlobalWedge={() => setGlobalWedgeEnabled((v) => !v)}
              acrConnection={acrConnection}
              acrAutoPoll={acrAutoPoll}
              onConnectAcr={() => void handleConnectAcr()}
              onDisconnectAcr={() => void handleDisconnectAcr()}
              onReadAcrOnce={() => void handleReadAcrOnce()}
              onToggleAcrAutoPoll={() => setAcrAutoPoll((v) => !v)}
              serialConnection={serialConnection}
              onConnectSerial={() => void handleConnectSerial()}
              onDisconnectSerial={() => void handleDisconnectSerial()}
              onSubmitUid={(uid, mode) => void handleCardTap(uid, mode)}
            />

            <CardProfileEditor
              card={store.activeCard}
              facilities={store.facilities}
              lastNdefRecords={webNfc.lastRecords}
              isSaving={isSavingCard}
              isUsingQuota={isUsingQuota}
              onSave={handleSaveCard}
              onUseQuota={handleUseQuota}
              onClearCard={() => store.setActiveCard(null)}
            />
          </div>
        ) : null}

        {activeTab === "ndef" ? (
          <NdefTagPanel
            capabilities={capabilities}
            isWebNfcScanning={webNfc.isScanning}
            isWebNfcWriting={webNfc.isWriting}
            lastSerial={webNfc.lastSerial}
            lastRecords={webNfc.lastRecords}
            onStartWebNfcRead={() => void handleStartWebNfc()}
            onStopWebNfcRead={webNfc.stopScan}
            onWriteWebNfcText={webNfc.writeTagText}
            onCancelWebNfcWrite={webNfc.cancelWrite}
            acrConnection={acrConnection}
            serialConnection={serialConnection}
            onLogNdefWrite={handleLogNdefWrite}
            onNotify={showToast}
          />
        ) : null}

        {activeTab === "directory" ? (
          <DirectoryPanel
            cardsPage={store.cardsPage}
            facilities={store.facilities}
            onQueryCards={store.loadCardsDirectory}
            onSelectCardToEdit={handleSelectCardToEdit}
            onDeleteCard={handleDeleteCard}
            onResetAllQuotas={handleResetAllQuotas}
            onCreateFacility={handleCreateFacility}
            onToggleFacility={handleToggleFacility}
            onDeleteFacility={handleDeleteFacility}
          />
        ) : null}

        {activeTab === "logs" ? (
          <ActivityLogsPanel
            logsPage={store.logsPage}
            onQueryLogs={store.loadAccessLogs}
            onNotify={showToast}
          />
        ) : null}
      </main>

      <MobileNav
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((v) => !v)}
        onRefresh={() => void handleRefresh()}
      />

      <RegisterCardModal
        open={registerModalOpen}
        uid={pendingRegisterUid}
        suggestedEmployeeId={suggestedEmpId}
        facilities={store.facilities}
        isSubmitting={isRegistering}
        onClose={() => setRegisterModalOpen(false)}
        onRegister={handleRegisterNewCard}
      />
    </div>
  );
}
