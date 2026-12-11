"use client";

import React, { useState } from "react";
import type { AppTab } from "./AppHeader";
import {
  CloseIcon,
  DirectoryIcon,
  LogsIcon,
  MenuMoreIcon,
  RefreshIcon,
  ScanWaveIcon,
  VolumeIcon,
  WriteTagIcon,
} from "../ui/Icons";

interface MobileNavProps {
  activeTab: AppTab;
  onChangeTab: (tab: AppTab) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onRefresh: () => void;
}

export function MobileNav({
  activeTab,
  onChangeTab,
  soundEnabled,
  onToggleSound,
  onRefresh,
}: MobileNavProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const primaryTabs: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
    { id: "scanner", label: "Scanner", icon: <ScanWaveIcon className="w-5 h-5" /> },
    { id: "ndef", label: "Read/Write", icon: <WriteTagIcon className="w-5 h-5" /> },
    { id: "logs", label: "Log", icon: <LogsIcon className="w-5 h-5" /> },
  ];

  const handleSelect = (tab: AppTab) => {
    onChangeTab(tab);
    setDrawerOpen(false);
  };

  return (
    <>
      {drawerOpen ? (
        <div
          className="fixed inset-0 z-40 md:hidden bg-slate-950/40 backdrop-blur-[1px]"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            className="absolute bottom-16 right-3 left-3 rounded-2xl bg-white border border-slate-200 shadow-xl p-3 space-y-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-2 py-1 border-b border-slate-100">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Menu Lainnya
              </span>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
                aria-label="Tutup menu"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleSelect("directory")}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                activeTab === "directory"
                  ? "bg-slate-900 text-white"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              <DirectoryIcon className="w-4 h-4" />
              Direktori Kartu &amp; Kelola Area
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleSound();
                setDrawerOpen(false);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <VolumeIcon className="w-4 h-4" muted={!soundEnabled} />
              {soundEnabled ? "Matikan Suara Beep & Getar" : "Aktifkan Suara Beep & Getar"}
            </button>

            <button
              type="button"
              onClick={() => {
                onRefresh();
                setDrawerOpen(false);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <RefreshIcon className="w-4 h-4" />
              Sinkronkan Ulang Data
            </button>
          </div>
        </div>
      ) : null}

      <nav
        className="fixed bottom-0 inset-x-0 z-30 md:hidden bg-white/95 backdrop-blur border-t border-slate-200 px-2 py-1.5"
        aria-label="Navigasi Mobile"
      >
        <div className="grid grid-cols-4 gap-1">
          {primaryTabs.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[11px] font-medium transition-colors cursor-pointer ${
                  active ? "text-slate-900 bg-slate-100 font-semibold" : "text-slate-500"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[11px] font-medium transition-colors cursor-pointer ${
              activeTab === "directory" || drawerOpen
                ? "text-slate-900 bg-slate-100 font-semibold"
                : "text-slate-500"
            }`}
          >
            <MenuMoreIcon className="w-5 h-5" />
            <span>Lainnya</span>
          </button>
        </div>
      </nav>
    </>
  );
}
