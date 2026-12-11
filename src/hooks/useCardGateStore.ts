"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  fetchAccessLogsPaginated,
  fetchCardsPaginated,
  fetchFacilities,
  lookupCardById,
  type LogFilterParams,
} from "@/lib/supabase/repository";
import type {
  AccessLogRecord,
  CardRole,
  CardStatus,
  CardWithPermissions,
  FacilityRecord,
  PaginatedResult,
} from "@/types/database";

export type RealtimeStatus = "connecting" | "connected" | "offline" | "unconfigured";

export function useCardGateStore() {
  const configured = isSupabaseConfigured();

  const [facilities, setFacilities] = useState<FacilityRecord[]>([]);
  const [facilitiesLoaded, setFacilitiesLoaded] = useState(false);

  const [activeCard, setActiveCard] = useState<CardWithPermissions | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>(
    configured ? "connecting" : "unconfigured"
  );

  // In-memory cached directory & logs state for instant tab switching
  const [cardsPage, setCardsPage] = useState<PaginatedResult<CardWithPermissions>>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 10,
  });
  const [cardsLoadedOnce, setCardsLoadedOnce] = useState(false);

  const [logsPage, setLogsPage] = useState<PaginatedResult<AccessLogRecord>>({
    items: [],
    total: 0,
    page: 1,
    pageSize: 12,
  });
  const [logsLoadedOnce, setLogsLoadedOnce] = useState(false);

  const activeCardIdRef = useRef<string | null>(null);
  activeCardIdRef.current = activeCard?.id ?? null;

  const cardsQueryRef = useRef<{
    search: string;
    status: CardStatus | "all";
    cardRole: CardRole | "all";
    page: number;
    pageSize: number;
  }>({
    search: "",
    status: "all",
    cardRole: "all",
    page: 1,
    pageSize: 10,
  });

  const logsQueryRef = useRef<LogFilterParams & { page: number; pageSize: number }>({
    search: "",
    status: "all",
    dateFrom: "",
    dateTo: "",
    page: 1,
    pageSize: 12,
  });

  const loadFacilities = useCallback(async (force = false) => {
    if (!configured) return;
    if (facilitiesLoaded && !force) return;
    const list = await fetchFacilities(true);
    setFacilities(list);
    setFacilitiesLoaded(true);
  }, [configured, facilitiesLoaded]);

  const loadCardsDirectory = useCallback(
    async (
      params?: Partial<{
        search: string;
        status: CardStatus | "all";
        cardRole: CardRole | "all";
        page: number;
        pageSize: number;
      }>,
      force = false
    ) => {
      if (!configured) return;
      const merged = { ...cardsQueryRef.current, ...params };
      const unchanged =
        !force &&
        cardsLoadedOnce &&
        merged.search === cardsQueryRef.current.search &&
        merged.status === cardsQueryRef.current.status &&
        merged.cardRole === cardsQueryRef.current.cardRole &&
        merged.page === cardsQueryRef.current.page &&
        merged.pageSize === cardsQueryRef.current.pageSize;

      cardsQueryRef.current = merged;
      if (unchanged) return;

      const res = await fetchCardsPaginated(merged);
      setCardsPage(res);
      setCardsLoadedOnce(true);
    },
    [configured, cardsLoadedOnce]
  );

  const loadAccessLogs = useCallback(
    async (params?: Partial<LogFilterParams & { page: number; pageSize: number }>, force = false) => {
      if (!configured) return;
      const merged = { ...logsQueryRef.current, ...params };
      const unchanged =
        !force &&
        logsLoadedOnce &&
        merged.search === logsQueryRef.current.search &&
        merged.status === logsQueryRef.current.status &&
        merged.dateFrom === logsQueryRef.current.dateFrom &&
        merged.dateTo === logsQueryRef.current.dateTo &&
        merged.page === logsQueryRef.current.page &&
        merged.pageSize === logsQueryRef.current.pageSize;

      logsQueryRef.current = merged;
      if (unchanged) return;

      const res = await fetchAccessLogsPaginated(merged);
      setLogsPage(res);
      setLogsLoadedOnce(true);
    },
    [configured, logsLoadedOnce]
  );

  // Optimistic local card state update & cache invalidation
  const applyOptimisticCard = useCallback((updated: CardWithPermissions | null) => {
    setActiveCard(updated);
    if (!updated) return;
    setCardsPage((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === updated.id ? updated : item)),
    }));
  }, []);

  const refreshAll = useCallback(async () => {
    if (!configured) return;
    await Promise.all([
      loadFacilities(true),
      loadCardsDirectory(undefined, true),
      loadAccessLogs(undefined, true),
      activeCardIdRef.current
        ? lookupCardById(activeCardIdRef.current).then((fresh) => {
            if (fresh) setActiveCard(fresh);
          })
        : Promise.resolve(),
    ]);
  }, [configured, loadFacilities, loadCardsDirectory, loadAccessLogs]);

  // Initial load + Realtime subscriptions
  useEffect(() => {
    if (!configured) {
      setRealtimeStatus("unconfigured");
      return;
    }

    void loadFacilities(true).catch(() => undefined);

    const supabase = getSupabaseClient();
    let syncTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleRefresh = (scope: "cards" | "facilities" | "logs") => {
      if (syncTimer) clearTimeout(syncTimer);
      syncTimer = setTimeout(() => {
        if (scope === "facilities") {
          void loadFacilities(true).catch(() => undefined);
        }
        if (scope === "cards") {
          if (activeCardIdRef.current) {
            void lookupCardById(activeCardIdRef.current)
              .then((fresh) => setActiveCard(fresh))
              .catch(() => undefined);
          }
          if (cardsLoadedOnce) {
            void loadCardsDirectory(undefined, true).catch(() => undefined);
          }
        }
        if (scope === "logs" && logsLoadedOnce) {
          void loadAccessLogs(undefined, true).catch(() => undefined);
        }
      }, 220);
    };

    const channel = supabase
      .channel("cardgate-realtime-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "cards" }, () => {
        scheduleRefresh("cards");
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "access_permissions" }, () => {
        scheduleRefresh("cards");
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "facilities" }, () => {
        scheduleRefresh("facilities");
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "access_logs" }, () => {
        scheduleRefresh("logs");
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") setRealtimeStatus("connected");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setRealtimeStatus("offline");
        }
      });

    return () => {
      if (syncTimer) clearTimeout(syncTimer);
      void supabase.removeChannel(channel);
    };
  }, [configured, cardsLoadedOnce, logsLoadedOnce, loadFacilities, loadCardsDirectory, loadAccessLogs]);

  return {
    configured,
    realtimeStatus,
    facilities,
    activeCard,
    setActiveCard,
    applyOptimisticCard,
    cardsPage,
    logsPage,
    loadFacilities,
    loadCardsDirectory,
    loadAccessLogs,
    refreshAll,
  };
}
