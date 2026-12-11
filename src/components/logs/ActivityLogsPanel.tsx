"use client";

import React, { useEffect, useState } from "react";
import { fetchFilteredLogsForExport, type LogFilterParams } from "@/lib/supabase/repository";
import { exportLogsToCsv, formatJakartaDateTime } from "@/lib/utils/csv";
import { formatUidDisplay } from "@/lib/utils/uid";
import type { AccessLogRecord, LogStatus, PaginatedResult } from "@/types/database";
import { DownloadCsvIcon } from "../ui/Icons";

interface ActivityLogsPanelProps {
  logsPage: PaginatedResult<AccessLogRecord>;
  onQueryLogs: (params: LogFilterParams & { page?: number }) => Promise<void>;
  onNotify: (title: string, variant: "success" | "error" | "info", desc?: string) => void;
}

export function ActivityLogsPanel({ logsPage, onQueryLogs, onNotify }: ActivityLogsPanelProps) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<LogStatus | "all">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    void onQueryLogs({ page: 1 }).finally(() => {
      if (active) setIsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [onQueryLogs]);

  const runQuery = async (
    nextPage = 1,
    overrides?: Partial<{
      search: string;
      status: LogStatus | "all";
      dateFrom: string;
      dateTo: string;
    }>
  ) => {
    setIsLoading(true);
    try {
      await onQueryLogs({
        search: overrides?.search ?? search,
        status: overrides?.status ?? status,
        dateFrom: overrides?.dateFrom ?? dateFrom,
        dateTo: overrides?.dateTo ?? dateTo,
        page: nextPage,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runQuery(1);
  };

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const rows = await fetchFilteredLogsForExport({
        search,
        status,
        dateFrom,
        dateTo,
      });
      if (rows.length === 0) {
        onNotify("Tidak Ada Data untuk Diekspor", "info", "Sesuaikan filter tanggal atau pencarian terlebih dahulu.");
        return;
      }
      exportLogsToCsv(rows);
      onNotify("Export CSV Berhasil", "success", `${rows.length} baris riwayat tapping berhasil diunduh.`);
    } catch (err) {
      onNotify("Gagal Export CSV", "error", err instanceof Error ? err.message : String(err));
    } finally {
      setIsExporting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(logsPage.total / logsPage.pageSize));

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Log Aktivitas &amp; Riwayat Tapping
          </h2>
          <p className="text-xs text-slate-500">
            Mencatat setiap tap kartu, pemakaian kuota, dan penulisan tag NDEF secara real-time ({logsPage.total} entri).
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleExportCsv()}
          disabled={isExporting}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 transition-all cursor-pointer disabled:opacity-50 shadow-xs"
        >
          <DownloadCsvIcon className="w-4 h-4" />
          {isExporting ? "Menyiapkan CSV..." : "Export CSV"}
        </button>
      </div>

      {/* Filter Bar */}
      <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari UID, nama, atau perangkat..."
          className="lg:col-span-4 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
        />

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="Dari tanggal"
          className="lg:col-span-2 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
        />

        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          aria-label="Sampai tanggal"
          className="lg:col-span-2 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
        />

        <select
          value={status}
          onChange={(e) => {
            const next = e.target.value as LogStatus | "all";
            setStatus(next);
            void runQuery(1, { status: next });
          }}
          className="lg:col-span-2 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"
        >
          <option value="all">Semua Status</option>
          <option value="allowed">Diizinkan</option>
          <option value="denied">Ditolak</option>
        </select>

        <button
          type="submit"
          disabled={isLoading}
          className="lg:col-span-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 cursor-pointer disabled:opacity-50"
        >
          {isLoading ? "Memfilter..." : "Terapkan"}
        </button>
      </form>

      {/* Responsive Table (Fluid typography, full wrapped text, zero truncation) */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-[11px] sm:text-xs font-semibold text-slate-500 uppercase tracking-wide">
              <th className="py-2.5 pr-3">Waktu (WIB)</th>
              <th className="py-2.5 pr-3">UID &amp; Nama</th>
              <th className="py-2.5 pr-3">Perangkat &amp; Mode</th>
              <th className="py-2.5 pr-3">Status</th>
              <th className="py-2.5">Keterangan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-[11px] sm:text-xs md:text-sm">
            {logsPage.items.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-500">
                  {isLoading ? "Memuat riwayat log..." : "Belum ada catatan tapping pada filter ini."}
                </td>
              </tr>
            ) : (
              logsPage.items.map((log) => {
                const allowed = log.status === "allowed";
                return (
                  <tr key={log.id} className="hover:bg-slate-50/70 transition-colors align-top">
                    <td className="py-3 pr-3 tabular-nums text-slate-700 whitespace-nowrap">
                      {formatJakartaDateTime(log.tapped_at)}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-slate-900 break-words">
                        {log.owner_name_snapshot}
                      </div>
                      <div className="font-mono text-slate-500 text-[11px] sm:text-xs break-all mt-0.5">
                        {formatUidDisplay(log.uid)}
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      <div className="text-slate-800 break-words">{log.device_name}</div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        {log.scan_mode} • {log.action_type}
                      </div>
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${
                          allowed
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-rose-50 text-rose-700 border-rose-200"
                        }`}
                      >
                        {allowed ? "Diizinkan" : "Ditolak"}
                      </span>
                    </td>
                    <td className="py-3 text-slate-600 break-words min-w-[180px]">{log.reason}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-600">
        <span>
          Halaman {logsPage.page} dari {totalPages} (Total {logsPage.total} entri)
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={logsPage.page <= 1 || isLoading}
            onClick={() => void runQuery(logsPage.page - 1)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Sebelumnya
          </button>
          <button
            type="button"
            disabled={logsPage.page >= totalPages || isLoading}
            onClick={() => void runQuery(logsPage.page + 1)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            Berikutnya
          </button>
        </div>
      </div>
    </section>
  );
}
