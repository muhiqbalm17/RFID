"use client";

import React, { useEffect, useState } from "react";
import { buildRoleDefaultPermissions, CARD_ROLE_LABELS } from "@/lib/utils/permissions";
import { formatUidDisplay, isCardExpiredByDate } from "@/lib/utils/uid";
import type {
  CardRole,
  CardStatus,
  CardWithPermissions,
  DecodedNdefRecord,
  FacilityRecord,
} from "@/types/database";
import { AlertTriangleIcon, CheckCircleIcon, NfcCardIcon } from "../ui/Icons";

interface CardProfileEditorProps {
  card: CardWithPermissions | null;
  facilities: FacilityRecord[];
  lastNdefRecords: DecodedNdefRecord[];
  isSaving: boolean;
  isUsingQuota: boolean;
  onSave: (payload: {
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
  }) => Promise<void>;
  onUseQuota: (cardId: string) => Promise<void>;
  onClearCard: () => void;
}

export function CardProfileEditor({
  card,
  facilities,
  lastNdefRecords,
  isSaving,
  isUsingQuota,
  onSave,
  onUseQuota,
  onClearCard,
}: CardProfileEditorProps) {
  const [ownerName, setOwnerName] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [cardRole, setCardRole] = useState<CardRole>("non_staff");
  const [status, setStatus] = useState<CardStatus>("active");
  const [dailyQuotaLimit, setDailyQuotaLimit] = useState(1);
  const [remainingQuota, setRemainingQuota] = useState(1);
  const [expiresAt, setExpiresAt] = useState("");
  const [notes, setNotes] = useState("");
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!card) return;
    setOwnerName(card.owner_name);
    setEmployeeId(card.employee_id);
    setCardRole(card.card_role === "staff" ? "staff" : "non_staff");
    setStatus(card.status);
    setDailyQuotaLimit(card.daily_quota_limit);
    setRemainingQuota(card.remaining_quota);
    setExpiresAt(card.expires_at ?? "");
    setNotes(card.notes ?? "");

    const permMap: Record<string, boolean> = {};
    for (const fac of facilities) {
      permMap[fac.code] = Boolean(card.permissions[fac.code]);
    }
    setPermissions(permMap);
  }, [card, facilities]);

  if (!card) {
    return (
      <section className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 sm:p-10 text-center space-y-2.5">
        <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
          <NfcCardIcon className="w-6 h-6" />
        </div>
        <h3 className="text-sm sm:text-base font-semibold text-slate-900">
          Menunggu Tap Kartu RFID / NFC
        </h3>
        <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
          Tap kartu di perangkat Anda, atau pilih kartu dari tab <strong>Direktori &amp; Area</strong>. Jika UID belum terdaftar, form pendaftaran otomatis akan muncul.
        </p>
      </section>
    );
  }

  const expiredByDate = isCardExpiredByDate(card.expires_at);
  const effectiveBlocked = card.status === "blocked" || card.status === "expired" || expiredByDate;

  const statusMeta: Record<CardStatus, { label: string; badge: string }> = {
    active: {
      label: expiredByDate ? "Kedaluwarsa (Tanggal Lewat)" : "Aktif",
      badge: expiredByDate
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : "bg-emerald-50 text-emerald-700 border-emerald-200",
    },
    blocked: {
      label: "Diblokir",
      badge: "bg-rose-50 text-rose-700 border-rose-200",
    },
    expired: {
      label: "Kedaluwarsa",
      badge: "bg-amber-50 text-amber-800 border-amber-200",
    },
  };

  const handleToggleFacility = (code: string) => {
    setPermissions((prev) => ({
      ...prev,
      [code]: !prev[code],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave({
      cardId: card.id,
      ownerName,
      employeeId,
      cardRole,
      status,
      dailyQuotaLimit,
      remainingQuota,
      expiresAt: expiresAt || null,
      notes,
      permissions,
    });
  };

  const activeFacilities = facilities.filter((f) => f.is_active);

  return (
    <div className="space-y-4">
      {/* 3-Column Metrics Summary Grid (Compact, Anti-Stack) */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-1.5">
          <div className="text-xs font-medium text-slate-500">UID Kartu</div>
          <div className="text-sm sm:text-base font-mono font-bold text-slate-900 break-all">
            {formatUidDisplay(card.uid)}
          </div>
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-xs font-semibold ${statusMeta[card.status].badge}`}
          >
            {effectiveBlocked ? (
              <AlertTriangleIcon className="w-3.5 h-3.5" />
            ) : (
              <CheckCircleIcon className="w-3.5 h-3.5" />
            )}
            {statusMeta[card.status].label}
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
          <div className="text-xs font-medium text-slate-500">Kuota Pemakaian Harian</div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl font-bold tabular-nums text-slate-900">
              {card.remaining_quota}
            </span>
            <span className="text-xs text-slate-500">/ {card.daily_quota_limit} sisa hari ini</span>
          </div>
          <button
            type="button"
            onClick={() => void onUseQuota(card.id)}
            disabled={isUsingQuota || effectiveBlocked || card.remaining_quota <= 0}
            className="w-full sm:w-auto px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 transition-all cursor-pointer disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
          >
            {isUsingQuota ? "Memproses..." : "Gunakan 1 Kuota"}
          </button>
        </div>

        <div className="col-span-2 md:col-span-1 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Pemegang Kartu</span>
            <button
              type="button"
              onClick={onClearCard}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Tutup
            </button>
          </div>
          <div className="text-sm sm:text-base font-semibold text-slate-900 break-words">
            {card.owner_name}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono text-slate-600">{card.employee_id}</span>
            <span
              className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                card.card_role === "staff"
                  ? "bg-sky-50 text-sky-700 border-sky-200"
                  : "bg-slate-100 text-slate-700 border-slate-200"
              }`}
            >
              {CARD_ROLE_LABELS[card.card_role === "staff" ? "staff" : "non_staff"]}
            </span>
          </div>
        </div>
      </div>

      {/* Warning banner if blocked/expired */}
      {effectiveBlocked ? (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs sm:text-sm">
          <AlertTriangleIcon className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <span>
            Kartu ini sedang tidak aktif ({statusMeta[card.status].label}). Ubah status ke{" "}
            <strong>Aktif</strong> dan simpan di bawah jika ingin mengizinkan akses kembali.
          </span>
        </div>
      ) : null}

      {/* NDEF Readout if present from recent tap */}
      {lastNdefRecords.length > 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2">
          <div className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
            Data NDEF Terbaca di Chip
          </div>
          <div className="space-y-1.5">
            {lastNdefRecords.map((rec, idx) => (
              <div
                key={idx}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs"
              >
                <span className="font-mono text-slate-500">
                  {rec.recordType}
                  {rec.lang ? ` (${rec.lang})` : ""}
                </span>
                <span className="font-mono font-medium text-slate-900 break-all">{rec.text}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Real-time Access & Profile Edit Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 bg-white shadow-sm p-4 sm:p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Edit Profil &amp; Hak Akses Real-Time
            </h3>
            <p className="text-xs text-slate-500">
              Perubahan langsung disinkronkan ke seluruh HP dan Laptop yang terhubung.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700">Nama Pemilik</span>
            <input
              type="text"
              required
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 transition-all"
            />
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700">ID Karyawan / Anggota</span>
            <input
              type="text"
              required
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 transition-all"
            />
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700">Kategori Kartu</span>
            <select
              value={cardRole}
              onChange={(e) => setCardRole(e.target.value as CardRole)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 transition-all"
            >
              <option value="non_staff">Non-Staff</option>
              <option value="staff">Staff</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700">Status Kartu</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as CardStatus)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 transition-all"
            >
              <option value="active">Aktif</option>
              <option value="blocked">Diblokir</option>
              <option value="expired">Kedaluwarsa</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700">Batas Kuota Harian</span>
            <input
              type="number"
              min={0}
              max={999}
              value={dailyQuotaLimit}
              onChange={(e) => setDailyQuotaLimit(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 transition-all"
            />
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700">Sisa Kuota Saat Ini</span>
            <input
              type="number"
              min={0}
              max={999}
              value={remainingQuota}
              onChange={(e) => setRemainingQuota(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 transition-all"
            />
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700">Tanggal Kedaluwarsa (Opsional)</span>
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 transition-all"
            />
          </label>
        </div>

        {/* Dynamic Area Facility Toggles */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-700">
              Hak Akses per Area / Fasilitas
            </div>
            <button
              type="button"
              onClick={() => setPermissions(buildRoleDefaultPermissions(cardRole, facilities))}
              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 text-slate-700 text-xs font-medium hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Terapkan Izin Default {CARD_ROLE_LABELS[cardRole]}
            </button>
          </div>
          {activeFacilities.length === 0 ? (
            <p className="text-xs text-slate-500">
              Belum ada fasilitas aktif. Tambahkan area di tab Direktori &amp; Area.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {activeFacilities.map((fac) => {
                const allowed = Boolean(permissions[fac.code]);
                return (
                  <button
                    key={fac.code}
                    type="button"
                    onClick={() => handleToggleFacility(fac.code)}
                    className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                      allowed
                        ? "border-slate-900 bg-slate-50 shadow-xs"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900">{fac.name}</div>
                      {fac.description ? (
                        <div className="text-xs text-slate-500 mt-0.5">{fac.description}</div>
                      ) : null}
                    </div>
                    <span
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                        allowed ? "bg-emerald-600" : "bg-slate-300"
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                          allowed ? "translate-x-6" : "translate-x-1"
                        }`}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <label className="block space-y-1.5 text-xs">
          <span className="font-medium text-slate-700">Catatan Tambahan</span>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Misal: Shift pagi, kendaraan terdaftar, dll."
            className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 transition-all"
          />
        </label>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
          <button
            type="submit"
            disabled={isSaving}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-all cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed shadow-sm"
          >
            {isSaving ? "Menyimpan Perubahan..." : "Simpan Perubahan Hak Akses"}
          </button>
        </div>
      </form>
    </div>
  );
}
