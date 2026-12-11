"use client";

import React, { useEffect, useState } from "react";
import { CARD_ROLE_LABELS } from "@/lib/utils/permissions";
import { formatUidDisplay } from "@/lib/utils/uid";
import type {
  CardRole,
  CardStatus,
  CardWithPermissions,
  FacilityRecord,
  PaginatedResult,
} from "@/types/database";
import { ConfirmModal } from "../ui/ConfirmModal";
import { PlusIcon, TrashIcon } from "../ui/Icons";

interface DirectoryPanelProps {
  cardsPage: PaginatedResult<CardWithPermissions>;
  facilities: FacilityRecord[];
  onQueryCards: (params: {
    search?: string;
    status?: CardStatus | "all";
    cardRole?: CardRole | "all";
    page?: number;
  }) => Promise<void>;
  onSelectCardToEdit: (card: CardWithPermissions) => void;
  onDeleteCard: (cardId: string) => Promise<void>;
  onResetAllQuotas: () => Promise<void>;
  onCreateFacility: (input: { name: string; description: string }) => Promise<void>;
  onToggleFacility: (facilityId: string, isActive: boolean) => Promise<void>;
  onDeleteFacility: (facilityId: string) => Promise<void>;
}

export function DirectoryPanel({
  cardsPage,
  facilities,
  onQueryCards,
  onSelectCardToEdit,
  onDeleteCard,
  onResetAllQuotas,
  onCreateFacility,
  onToggleFacility,
  onDeleteFacility,
}: DirectoryPanelProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<CardStatus | "all">("all");
  const [roleFilter, setRoleFilter] = useState<CardRole | "all">("all");
  const [isLoadingCards, setIsLoadingCards] = useState(false);

  const [newFacilityName, setNewFacilityName] = useState("");
  const [newFacilityDesc, setNewFacilityDesc] = useState("");
  const [isSavingFacility, setIsSavingFacility] = useState(false);

  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [isResettingQuotas, setIsResettingQuotas] = useState(false);

  const [deleteTargetCard, setDeleteTargetCard] = useState<CardWithPermissions | null>(null);
  const [isDeletingCard, setIsDeletingCard] = useState(false);

  const [deleteTargetFacility, setDeleteTargetFacility] = useState<FacilityRecord | null>(null);
  const [isDeletingFacility, setIsDeletingFacility] = useState(false);

  useEffect(() => {
    let active = true;
    setIsLoadingCards(true);
    void onQueryCards({ page: 1 }).finally(() => {
      if (active) setIsLoadingCards(false);
    });
    return () => {
      active = false;
    };
  }, [onQueryCards]);

  const runSearch = async (
    nextPage = 1,
    nextStatus = statusFilter,
    nextRole = roleFilter,
    nextSearch = search
  ) => {
    setIsLoadingCards(true);
    try {
      await onQueryCards({
        search: nextSearch,
        status: nextStatus,
        cardRole: nextRole,
        page: nextPage,
      });
    } finally {
      setIsLoadingCards(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(1, statusFilter, roleFilter, search);
  };

  const handleAddFacility = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFacilityName.trim()) return;
    setIsSavingFacility(true);
    try {
      await onCreateFacility({ name: newFacilityName, description: newFacilityDesc });
      setNewFacilityName("");
      setNewFacilityDesc("");
    } finally {
      setIsSavingFacility(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(cardsPage.total / cardsPage.pageSize));
  const facilityNameMap = new Map(facilities.map((f) => [f.code, f.name]));

  return (
    <div className="space-y-5">
      {/* Cards Directory */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Direktori Kartu Terdaftar</h2>
            <p className="text-xs text-slate-500">
              Pencarian, filter status, dan paginasi diproses langsung di database Supabase ({cardsPage.total} kartu).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-all cursor-pointer shadow-sm"
          >
            Reset Kuota Harian Semua Kartu
          </button>
        </div>

        <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama pemilik, ID karyawan, atau UID..."
            className="sm:col-span-4 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
          <select
            value={roleFilter}
            onChange={(e) => {
              const next = e.target.value as CardRole | "all";
              setRoleFilter(next);
              void runSearch(1, statusFilter, next, search);
            }}
            aria-label="Filter kategori kartu"
            className="sm:col-span-3 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
          >
            <option value="all">Semua Kategori</option>
            <option value="staff">Staff</option>
            <option value="non_staff">Non-Staff</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              const next = e.target.value as CardStatus | "all";
              setStatusFilter(next);
              void runSearch(1, next, roleFilter, search);
            }}
            aria-label="Filter status kartu"
            className="sm:col-span-3 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
          >
            <option value="all">Semua Status</option>
            <option value="active">Aktif</option>
            <option value="blocked">Diblokir</option>
            <option value="expired">Kedaluwarsa</option>
          </select>
          <button
            type="submit"
            disabled={isLoadingCards}
            className="sm:col-span-2 px-4 py-2 rounded-xl border border-slate-300 bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold hover:bg-slate-100 cursor-pointer disabled:opacity-50"
          >
            {isLoadingCards ? "Memuat..." : "Cari"}
          </button>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] sm:text-xs font-semibold text-slate-500 uppercase tracking-wide">
                <th className="py-2.5 pr-3">Pemilik &amp; ID</th>
                <th className="py-2.5 pr-3">UID Kartu</th>
                <th className="py-2.5 pr-3">Izin Area</th>
                <th className="py-2.5 pr-3">Kuota</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[11px] sm:text-xs md:text-sm">
              {cardsPage.items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    {isLoadingCards ? "Memuat daftar kartu..." : "Belum ada kartu yang sesuai filter."}
                  </td>
                </tr>
              ) : (
                cardsPage.items.map((card) => {
                  const allowedAreas = Object.entries(card.permissions)
                    .filter(([, allowed]) => allowed)
                    .map(([code]) => facilityNameMap.get(code) ?? code);

                  const badgeCls =
                    card.status === "active"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : card.status === "blocked"
                        ? "bg-rose-50 text-rose-700 border-rose-200"
                        : "bg-amber-50 text-amber-800 border-amber-200";

                  const statusLabel =
                    card.status === "active"
                      ? "Aktif"
                      : card.status === "blocked"
                        ? "Diblokir"
                        : "Kedaluwarsa";

                  return (
                    <tr key={card.id} className="hover:bg-slate-50/70 transition-colors align-top">
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-slate-900 break-words">{card.owner_name}</div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="font-mono text-slate-500 text-[11px] sm:text-xs">
                            {card.employee_id}
                          </span>
                          <span
                            className={`inline-flex px-1.5 py-0.5 rounded-md border text-[10px] sm:text-[11px] font-semibold ${card.card_role === "staff"
                                ? "bg-sky-50 text-sky-700 border-sky-200"
                                : "bg-slate-100 text-slate-700 border-slate-200"
                              }`}
                          >
                            {CARD_ROLE_LABELS[card.card_role === "staff" ? "staff" : "non_staff"]}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 pr-3 font-mono text-slate-800 break-all">
                        {formatUidDisplay(card.uid)}
                      </td>
                      <td className="py-3 pr-3">
                        {allowedAreas.length === 0 ? (
                          <span className="text-slate-400">Tidak ada izin</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {allowedAreas.map((name) => (
                              <span
                                key={name}
                                className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium"
                              >
                                {name}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3 tabular-nums font-medium text-slate-800 whitespace-nowrap">
                        {card.remaining_quota} / {card.daily_quota_limit}
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <span className={`inline-flex px-2 py-0.5 rounded-full border text-[11px] font-semibold ${badgeCls}`}>
                          {statusLabel}
                        </span>
                      </td>
                      <td className="py-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectCardToEdit(card)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-100 cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTargetCard(card)}
                          className="p-1.5 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 cursor-pointer align-middle"
                          aria-label={`Hapus kartu ${card.owner_name}`}
                        >
                          <TrashIcon className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Backend Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-600">
          <span>
            Halaman {cardsPage.page} dari {totalPages} (Total {cardsPage.total} kartu)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={cardsPage.page <= 1 || isLoadingCards}
              onClick={() => void runSearch(cardsPage.page - 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={cardsPage.page >= totalPages || isLoadingCards}
              onClick={() => void runSearch(cardsPage.page + 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </section>

      {/* Dynamic Facilities Management */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm p-4 sm:p-5 space-y-4">
        <div className="pb-3 border-b border-slate-100">
          <h3 className="text-base font-semibold text-slate-900">Kelola Area / Fasilitas Dinamis</h3>
          <p className="text-xs text-slate-500">
            Area yang ditambahkan di sini langsung muncul sebagai pilihan toggle hak akses pada setiap kartu.
          </p>
        </div>

        <form onSubmit={handleAddFacility} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            required
            value={newFacilityName}
            onChange={(e) => setNewFacilityName(e.target.value)}
            placeholder="Nama area baru (misal: Gudang Bahan)"
            className="sm:col-span-4 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
          <input
            type="text"
            value={newFacilityDesc}
            onChange={(e) => setNewFacilityDesc(e.target.value)}
            placeholder="Deskripsi singkat fasilitas (opsional)"
            className="sm:col-span-5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
          <button
            type="submit"
            disabled={isSavingFacility}
            className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            <PlusIcon className="w-4 h-4" />
            {isSavingFacility ? "Menambah..." : "Tambah Area"}
          </button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {facilities.map((fac) => (
            <div
              key={fac.id}
              className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-slate-900">{fac.name}</span>
                  <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-700">
                    {fac.code}
                  </span>
                </div>
                {fac.description ? (
                  <p className="text-xs text-slate-500 mt-0.5">{fac.description}</p>
                ) : null}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void onToggleFacility(fac.id, !fac.is_active)}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${fac.is_active
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      : "border-slate-200 bg-white text-slate-500 hover:bg-slate-100"
                    }`}
                >
                  {fac.is_active ? "Aktif" : "Nonaktif"}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTargetFacility(fac)}
                  className="p-1.5 rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 cursor-pointer"
                  aria-label={`Hapus area ${fac.name}`}
                >
                  <TrashIcon className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Modals */}
      <ConfirmModal
        open={confirmResetOpen}
        title="Reset Kuota Harian Semua Kartu Aktif?"
        description="Sisa kuota seluruh kartu yang berstatus Aktif akan dikembalikan sesuai batas kuota harian masing-masing."
        confirmLabel="Ya, Reset Sekarang"
        loading={isResettingQuotas}
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={async () => {
          setIsResettingQuotas(true);
          try {
            await onResetAllQuotas();
            setConfirmResetOpen(false);
          } finally {
            setIsResettingQuotas(false);
          }
        }}
      />

      <ConfirmModal
        open={Boolean(deleteTargetCard)}
        title="Hapus Data Kartu?"
        description={`Kartu milik ${deleteTargetCard?.owner_name ?? ""} (${formatUidDisplay(deleteTargetCard?.uid ?? "")}) beserta izin aksesnya akan dihapus permanen.`}
        confirmLabel="Hapus Kartu"
        danger
        loading={isDeletingCard}
        onCancel={() => setDeleteTargetCard(null)}
        onConfirm={async () => {
          if (!deleteTargetCard) return;
          setIsDeletingCard(true);
          try {
            await onDeleteCard(deleteTargetCard.id);
            setDeleteTargetCard(null);
          } finally {
            setIsDeletingCard(false);
          }
        }}
      />

      <ConfirmModal
        open={Boolean(deleteTargetFacility)}
        title="Hapus Area Fasilitas?"
        description={`Area "${deleteTargetFacility?.name ?? ""}" beserta seluruh relasi izinnya pada kartu akan dihapus.`}
        confirmLabel="Hapus Area"
        danger
        loading={isDeletingFacility}
        onCancel={() => setDeleteTargetFacility(null)}
        onConfirm={async () => {
          if (!deleteTargetFacility) return;
          setIsDeletingFacility(true);
          try {
            await onDeleteFacility(deleteTargetFacility.id);
            setDeleteTargetFacility(null);
          } finally {
            setIsDeletingFacility(false);
          }
        }}
      />
    </div>
  );
}
