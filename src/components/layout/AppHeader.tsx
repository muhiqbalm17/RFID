"use client";

import React from "react";
import type { RealtimeStatus } from "@/hooks/useCardGateStore";
import {
  DirectoryIcon,
  LogsIcon,
  NfcCardIcon,
  RefreshIcon,
  ScanWaveIcon,
  VolumeIcon,
  WriteTagIcon,
} from "../ui/Icons";

export type AppTab = "scanner" | "ndef" | "directory" | "logs";

interface AppHeaderProps {
  activeTab: AppTab;
  onChangeTab: (tab: AppTab) => void;
  realtimeStatus: RealtimeStatus;
  browserLabel: string;
  soundEnabled: boolean;
  onToggleSound: () => void;
  isRefreshing: boolean;
  onRefresh: () => void;
}

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
  { id: "scanner", label: "Scanner & Edit", icon: <ScanWaveIcon className="w-4 h-4" /> },
  { id: "ndef", label: "Read / Write Tag", icon: <WriteTagIcon className="w-4 h-4" /> },
  { id: "directory", label: "Direktori & Area", icon: <DirectoryIcon className="w-4 h-4" /> },
  { id: "logs", label: "Riwayat Log", icon: <LogsIcon className="w-4 h-4" /> },
];

export function AppHeader({
  activeTab,
  onChangeTab,
  realtimeStatus,
  browserLabel,
  soundEnabled,
  onToggleSound,
  isRefreshing,
  onRefresh,
}: AppHeaderProps) {
  const statusConfig: Record<RealtimeStatus, { dot: string; label: string; pill: string }> = {
    connected: {
      dot: "bg-emerald-500",
      label: "Realtime Aktif",
      pill: "bg-emerald-50 text-emerald-700 border-emerald-200",
    },
    connecting: {
      dot: "bg-amber-500 animate-pulse",
      label: "Menghubungkan...",
      pill: "bg-amber-50 text-amber-700 border-amber-200",
    },
    offline: {
      dot: "bg-rose-500",
      label: "Sinkronisasi Terputus",
      pill: "bg-rose-50 text-rose-700 border-rose-200",
    },
    unconfigured: {
      dot: "bg-slate-400",
      label: "Supabase Belum Diset",
      pill: "bg-slate-100 text-slate-600 border-slate-200",
    },
  };

  const st = statusConfig[realtimeStatus];

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0 shadow-sm">
              <NfcCardIcon className="w-5 h-5 text-sky-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
                  CardGate Access
                </h1>
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-medium">
                  PWA
                </span>
              </div>
              <p className="text-xs text-slate-500">{browserLabel}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium ${st.pill}`}
            >
              <span className={`w-2 h-2 rounded-full ${st.dot}`} />
              {st.label}
            </span>

            <button
              type="button"
              onClick={onToggleSound}
              title={soundEnabled ? "Suara Beep & Getar Aktif" : "Suara Beep Dimatikan"}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all cursor-pointer ${
                soundEnabled
                  ? "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  : "border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200"
              }`}
            >
              <VolumeIcon className="w-3.5 h-3.5" muted={!soundEnabled} />
              <span className="hidden sm:inline">{soundEnabled ? "Beep On" : "Beep Off"}</span>
            </button>

            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 transition-all cursor-pointer disabled:opacity-50"
            >
              <RefreshIcon className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Refresh Data</span>
            </button>
          </div>
        </div>

        {/* Desktop & Tablet Tab Bar */}
        <nav className="hidden md:flex items-center gap-1.5 pt-1" aria-label="Navigasi Utama">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${
                  active
                    ? "bg-slate-900 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
