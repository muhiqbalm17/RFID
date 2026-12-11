"use client";

import React, { useEffect, useState } from "react";
import { buildRoleDefaultPermissions } from "@/lib/utils/permissions";
import { formatUidDisplay } from "@/lib/utils/uid";
import type { CardRole, CardStatus, FacilityRecord } from "@/types/database";
import { CloseIcon } from "../ui/Icons";

interface RegisterCardModalProps {
  open: boolean;
  uid: string;
  suggestedEmployeeId: string;
  facilities: FacilityRecord[];
  isSubmitting: boolean;
  onClose: () => void;
  onRegister: (payload: {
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
  }) => Promise<void>;
}

export function RegisterCardModal({
  open,
  uid,
  suggestedEmployeeId,
  facilities,
  isSubmitting,
  onClose,
  onRegister,
}: RegisterCardModalProps) {
  const [ownerName, setOwnerName] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [cardRole, setCardRole] = useState<CardRole>("non_staff");
  const [status, setStatus] = useState<CardStatus>("active");
  const [dailyQuotaLimit, setDailyQuotaLimit] = useState(1);
  const [expiresAt, setExpiresAt] = useState("");
  const [notes, setNotes] = useState("");
  const [permissions, setPermissions] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!open) return;
    setOwnerName("");
    setEmployeeId(suggestedEmployeeId);
    setCardRole("non_staff");
    setStatus("active");
    setDailyQuotaLimit(1);
    setExpiresAt("");
    setNotes("");
    setPermissions(buildRoleDefaultPermissions("non_staff", facilities));
  }, [open, suggestedEmployeeId, facilities]);

  if (!open) return null;

  const activeFacilities = facilities.filter((f) => f.is_active);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onRegister({
      uid,
      ownerName,
      employeeId,
      cardRole,
      status,
      dailyQuotaLimit,
      remainingQuota: dailyQuotaLimit,
      expiresAt: expiresAt || null,
      notes,
      permissions,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-2xl p-4 sm:p-6 space-y-4 my-auto"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900">
              Daftarkan Kartu Baru
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              UID kartu belum terdaftar di database. Lengkapi profil pemegang kartu di bawah ini.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Tutup modal"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-700">UID Terdeteksi (Otomatis)</span>
            <input
              type="text"
              readOnly
              value={formatUidDisplay(uid)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-100 font-mono text-sm font-semibold text-slate-800"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-700">ID Karyawan / Anggota</span>
            <input
              type="text"
              required
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </label>

          <label className="space-y-1 text-xs sm:col-span-2">
            <span className="font-medium text-slate-700">Nama Pemilik Kartu</span>
            <input
              type="text"
              required
              autoFocus
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder="Contoh: Budi Santoso"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-700">Kategori Kartu</span>
            <select
              value={cardRole}
              onChange={(e) => {
                const nextRole = e.target.value as CardRole;
                setCardRole(nextRole);
                setPermissions(buildRoleDefaultPermissions(nextRole, facilities));
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="non_staff">Non-Staff</option>
              <option value="staff">Staff</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-700">Status Awal</span>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as CardStatus)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <option value="active">Aktif</option>
              <option value="blocked">Diblokir</option>
              <option value="expired">Kedaluwarsa</option>
            </select>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-700">Kuota Pemakaian Harian</span>
            <input
              type="number"
              min={0}
              max={999}
              value={dailyQuotaLimit}
              onChange={(e) => setDailyQuotaLimit(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-slate-700">Masa Berlaku (Opsional)</span>
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </label>

          <label className="space-y-1 text-xs sm:col-span-2">
            <span className="font-medium text-slate-700">Catatan</span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Divisi / Keterangan"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </label>
        </div>

        {/* Facility permissions */}
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-700">Hak Akses Area Awal</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {activeFacilities.map((fac) => {
              const checked = Boolean(permissions[fac.code]);
              return (
                <label
                  key={fac.code}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border cursor-pointer transition-colors ${
                    checked ? "border-slate-900 bg-slate-50" : "border-slate-200 bg-white"
                  }`}
                >
                  <span className="text-xs font-medium text-slate-800">{fac.name}</span>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setPermissions((prev) => ({
                        ...prev,
                        [fac.code]: !prev[fac.code],
                      }))
                    }
                    className="w-4 h-4 accent-slate-900 cursor-pointer"
                  />
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer disabled:bg-slate-300 disabled:cursor-not-allowed shadow-sm"
          >
            {isSubmitting ? "Mendaftarkan..." : "Simpan & Daftarkan Kartu"}
          </button>
        </div>
      </form>
    </div>
  );
}
