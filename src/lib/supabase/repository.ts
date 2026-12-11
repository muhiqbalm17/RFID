import { getSupabaseClient } from "./client";
import { isCardExpiredByDate, normalizeUid } from "@/lib/utils/uid";
import type {
  AccessLogRecord,
  AccessPermissionRecord,
  ActionType,
  CardRecord,
  CardRole,
  CardStatus,
  CardWithPermissions,
  FacilityRecord,
  LogStatus,
  PaginatedResult,
  ScanMode,
  UseQuotaResult,
} from "@/types/database";

export async function fetchFacilities(includeInactive = false): Promise<FacilityRecord[]> {
  const supabase = getSupabaseClient();
  let query = supabase
    .from("facilities")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (!includeInactive) {
    query = query.eq("is_active", true);
  }

  const { data, error } = await query;
  if (error) throw new Error(`Gagal memuat daftar area: ${error.message}`);
  return (data ?? []) as FacilityRecord[];
}

export async function createFacility(input: {
  name: string;
  description: string;
}): Promise<FacilityRecord> {
  const supabase = getSupabaseClient();
  const cleanName = input.name.trim();
  if (!cleanName) throw new Error("Nama area fasilitas wajib diisi.");

  const code = cleanName
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (!code) throw new Error("Nama area harus mengandung huruf atau angka.");

  const { data: maxRow } = await supabase
    .from("facilities")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextSort = (maxRow?.sort_order ?? 0) + 1;

  const { data, error } = await supabase
    .from("facilities")
    .insert({
      code,
      name: cleanName,
      description: input.description.trim(),
      is_active: true,
      sort_order: nextSort,
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error(`Area dengan kode ${code} sudah terdaftar.`);
    }
    throw new Error(`Gagal menambah area: ${error.message}`);
  }
  return data as FacilityRecord;
}

export async function toggleFacilityActive(facilityId: string, isActive: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("facilities")
    .update({ is_active: isActive })
    .eq("id", facilityId);
  if (error) throw new Error(`Gagal mengubah status area: ${error.message}`);
}

export async function deleteFacility(facilityId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("facilities").delete().eq("id", facilityId);
  if (error) throw new Error(`Gagal menghapus area: ${error.message}`);
}

export async function lookupCardByUid(rawUid: string): Promise<CardWithPermissions | null> {
  const uid = normalizeUid(rawUid);
  if (!uid) return null;

  const supabase = getSupabaseClient();
  const { data: card, error: cardErr } = await supabase
    .from("cards")
    .select("*")
    .eq("uid", uid)
    .maybeSingle();

  if (cardErr) throw new Error(`Gagal memeriksa UID di database: ${cardErr.message}`);
  if (!card) return null;

  const { data: perms, error: permErr } = await supabase
    .from("access_permissions")
    .select("*")
    .eq("card_id", card.id);

  if (permErr) throw new Error(`Gagal memuat hak akses kartu: ${permErr.message}`);

  const permMap: Record<string, boolean> = {};
  for (const p of (perms ?? []) as AccessPermissionRecord[]) {
    permMap[p.facility_code] = Boolean(p.is_allowed);
  }

  return {
    ...(card as CardRecord),
    permissions: permMap,
  };
}

export async function lookupCardById(cardId: string): Promise<CardWithPermissions | null> {
  const supabase = getSupabaseClient();
  const { data: card, error: cardErr } = await supabase
    .from("cards")
    .select("*")
    .eq("id", cardId)
    .maybeSingle();

  if (cardErr) throw new Error(`Gagal memuat kartu: ${cardErr.message}`);
  if (!card) return null;

  const { data: perms, error: permErr } = await supabase
    .from("access_permissions")
    .select("*")
    .eq("card_id", card.id);

  if (permErr) throw new Error(`Gagal memuat hak akses kartu: ${permErr.message}`);

  const permMap: Record<string, boolean> = {};
  for (const p of (perms ?? []) as AccessPermissionRecord[]) {
    permMap[p.facility_code] = Boolean(p.is_allowed);
  }

  return {
    ...(card as CardRecord),
    permissions: permMap,
  };
}

export async function recordAccessLog(params: {
  cardId: string | null;
  uid: string;
  ownerNameSnapshot: string;
  deviceName: string;
  scanMode: ScanMode;
  actionType: ActionType;
  status: LogStatus;
  reason: string;
}): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("access_logs").insert({
    card_id: params.cardId,
    uid: normalizeUid(params.uid),
    owner_name_snapshot: params.ownerNameSnapshot || "Tidak Terdaftar",
    device_name: params.deviceName,
    scan_mode: params.scanMode,
    action_type: params.actionType,
    status: params.status,
    reason: params.reason,
  });

  if (error) {
    throw new Error(`Gagal mencatat log aktivitas: ${error.message}`);
  }
}

export interface TapProcessResult {
  uid: string;
  isRegistered: boolean;
  status: LogStatus;
  reason: string;
  card: CardWithPermissions | null;
}

export async function processCardTap(params: {
  rawUid: string;
  deviceName: string;
  scanMode: ScanMode;
}): Promise<TapProcessResult> {
  const uid = normalizeUid(params.rawUid);
  const card = await lookupCardByUid(uid);

  if (!card) {
    const reason = "Kartu belum terdaftar di sistem.";
    await recordAccessLog({
      cardId: null,
      uid,
      ownerNameSnapshot: "Tidak Terdaftar",
      deviceName: params.deviceName,
      scanMode: params.scanMode,
      actionType: "card_tap",
      status: "denied",
      reason,
    });
    return {
      uid,
      isRegistered: false,
      status: "denied",
      reason,
      card: null,
    };
  }

  const expiredByDate = isCardExpiredByDate(card.expires_at);
  let status: LogStatus = "allowed";
  let reason = `Kartu aktif (${card.owner_name}). Sisa kuota: ${card.remaining_quota}/${card.daily_quota_limit}`;

  if (card.status === "blocked") {
    status = "denied";
    reason = `Kartu berstatus Diblokir (${card.owner_name}).`;
  } else if (card.status === "expired" || expiredByDate) {
    status = "denied";
    reason = `Kartu telah Kedaluwarsa (${card.owner_name}).`;
  }

  await recordAccessLog({
    cardId: card.id,
    uid,
    ownerNameSnapshot: card.owner_name,
    deviceName: params.deviceName,
    scanMode: params.scanMode,
    actionType: "card_tap",
    status,
    reason,
  });

  return {
    uid,
    isRegistered: true,
    status,
    reason,
    card,
  };
}

export async function generateNextEmployeeId(prefix = "EMP"): Promise<string> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("generate_next_employee_id", {
    p_prefix: prefix,
  });

  if (!error && typeof data === "string" && data.trim()) {
    return data.trim();
  }

  const now = new Date();
  const period = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
  return `${prefix}-${period}-001`;
}

export async function registerNewCard(input: {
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
}): Promise<CardWithPermissions> {
  const supabase = getSupabaseClient();
  const cleanUid = normalizeUid(input.uid);
  const cleanName = input.ownerName.trim();
  const cleanEmp = input.employeeId.trim().toUpperCase();

  if (!cleanUid) throw new Error("UID kartu tidak valid.");
  if (!cleanName) throw new Error("Nama pemilik kartu wajib diisi.");
  if (!cleanEmp) throw new Error("ID Karyawan/Anggota wajib diisi.");

  const { data: card, error } = await supabase
    .from("cards")
    .insert({
      uid: cleanUid,
      owner_name: cleanName,
      employee_id: cleanEmp,
      card_role: input.cardRole,
      status: input.status,
      daily_quota_limit: Math.max(0, Math.floor(input.dailyQuotaLimit)),
      remaining_quota: Math.max(0, Math.floor(input.remainingQuota)),
      expires_at: input.expiresAt || null,
      notes: input.notes.trim(),
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("UID kartu atau ID Karyawan sudah terdaftar di database.");
    }
    throw new Error(`Gagal mendaftarkan kartu: ${error.message}`);
  }

  const entries = Object.entries(input.permissions);
  if (entries.length > 0) {
    const payload = entries.map(([facilityCode, isAllowed]) => ({
      card_id: card.id,
      facility_code: facilityCode,
      is_allowed: Boolean(isAllowed),
    }));

    const { error: permErr } = await supabase
      .from("access_permissions")
      .upsert(payload, { onConflict: "card_id,facility_code" });

    if (permErr) {
      throw new Error(`Kartu tersimpan, namun gagal menyimpan izin area: ${permErr.message}`);
    }
  }

  return {
    ...(card as CardRecord),
    permissions: { ...input.permissions },
  };
}

export async function updateCardAndPermissions(input: {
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
}): Promise<CardWithPermissions> {
  const supabase = getSupabaseClient();
  const cleanName = input.ownerName.trim();
  const cleanEmp = input.employeeId.trim().toUpperCase();

  if (!cleanName) throw new Error("Nama pemilik kartu tidak boleh kosong.");
  if (!cleanEmp) throw new Error("ID Karyawan tidak boleh kosong.");

  const { data: card, error } = await supabase
    .from("cards")
    .update({
      owner_name: cleanName,
      employee_id: cleanEmp,
      card_role: input.cardRole,
      status: input.status,
      daily_quota_limit: Math.max(0, Math.floor(input.dailyQuotaLimit)),
      remaining_quota: Math.max(0, Math.floor(input.remainingQuota)),
      expires_at: input.expiresAt || null,
      notes: input.notes.trim(),
    })
    .eq("id", input.cardId)
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      throw new Error("ID Karyawan sudah digunakan kartu lain.");
    }
    throw new Error(`Gagal memperbarui profil kartu: ${error.message}`);
  }

  const entries = Object.entries(input.permissions);
  if (entries.length > 0) {
    const payload = entries.map(([facilityCode, isAllowed]) => ({
      card_id: input.cardId,
      facility_code: facilityCode,
      is_allowed: Boolean(isAllowed),
    }));

    const { error: permErr } = await supabase
      .from("access_permissions")
      .upsert(payload, { onConflict: "card_id,facility_code" });

    if (permErr) {
      throw new Error(`Gagal memperbarui izin fasilitas: ${permErr.message}`);
    }
  }

  return {
    ...(card as CardRecord),
    permissions: { ...input.permissions },
  };
}

export async function deleteCard(cardId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("cards").delete().eq("id", cardId);
  if (error) throw new Error(`Gagal menghapus kartu: ${error.message}`);
}

export async function consumeCardQuota(
  cardId: string,
  deviceName: string,
  scanMode: ScanMode
): Promise<UseQuotaResult> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("use_card_quota", {
    p_card_id: cardId,
    p_device_name: deviceName,
    p_scan_mode: scanMode,
  });

  if (error) throw new Error(`Gagal memproses pemakaian kuota: ${error.message}`);
  return data as UseQuotaResult;
}

export async function resetAllDailyQuotas(): Promise<number> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc("reset_all_daily_quotas");
  if (error) throw new Error(`Gagal mereset kuota harian: ${error.message}`);
  return typeof data === "number" ? data : 0;
}

export async function fetchCardsPaginated(params: {
  search?: string;
  status?: CardStatus | "all";
  cardRole?: CardRole | "all";
  page: number;
  pageSize: number;
}): Promise<PaginatedResult<CardWithPermissions>> {
  const supabase = getSupabaseClient();
  const from = (params.page - 1) * params.pageSize;
  const to = from + params.pageSize - 1;

  let query = supabase
    .from("cards")
    .select("*", { count: "exact" })
    .order("updated_at", { ascending: false })
    .range(from, to);

  if (params.status && params.status !== "all") {
    query = query.eq("status", params.status);
  }

  if (params.cardRole && params.cardRole !== "all") {
    query = query.eq("card_role", params.cardRole);
  }

  const q = params.search?.trim();
  if (q) {
    const cleanQ = q.replace(/[%_,]/g, "");
    const cleanUid = normalizeUid(q);
    query = query.or(
      `owner_name.ilike.%${cleanQ}%,employee_id.ilike.%${cleanQ}%,uid.ilike.%${cleanUid || cleanQ}%`
    );
  }

  const { data: cards, count, error } = await query;
  if (error) throw new Error(`Gagal memuat direktori kartu: ${error.message}`);

  const cardList = (cards ?? []) as CardRecord[];
  const cardIds = cardList.map((c) => c.id);
  const permsByCard: Record<string, Record<string, boolean>> = {};

  if (cardIds.length > 0) {
    const { data: perms, error: permErr } = await supabase
      .from("access_permissions")
      .select("*")
      .in("card_id", cardIds);

    if (permErr) throw new Error(`Gagal memuat izin kartu: ${permErr.message}`);

    for (const p of (perms ?? []) as AccessPermissionRecord[]) {
      if (!permsByCard[p.card_id]) permsByCard[p.card_id] = {};
      permsByCard[p.card_id][p.facility_code] = Boolean(p.is_allowed);
    }
  }

  return {
    items: cardList.map((c) => ({
      ...c,
      permissions: permsByCard[c.id] ?? {},
    })),
    total: count ?? 0,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export interface LogFilterParams {
  search?: string;
  status?: LogStatus | "all";
  dateFrom?: string;
  dateTo?: string;
}

function applyLogFilters<T extends { ilike: unknown; or: (f: string) => T; eq: (c: string, v: string) => T; gte: (c: string, v: string) => T; lte: (c: string, v: string) => T }>(
  query: T,
  filters: LogFilterParams
): T {
  let next = query;
  if (filters.status && filters.status !== "all") {
    next = next.eq("status", filters.status);
  }
  if (filters.dateFrom) {
    next = next.gte("tapped_at", `${filters.dateFrom}T00:00:00+07:00`);
  }
  if (filters.dateTo) {
    next = next.lte("tapped_at", `${filters.dateTo}T23:59:59+07:00`);
  }
  const q = filters.search?.trim();
  if (q) {
    const cleanQ = q.replace(/[%_,]/g, "");
    const cleanUid = normalizeUid(q);
    next = next.or(
      `owner_name_snapshot.ilike.%${cleanQ}%,uid.ilike.%${cleanUid || cleanQ}%,reason.ilike.%${cleanQ}%,device_name.ilike.%${cleanQ}%`
    );
  }
  return next;
}

export async function fetchAccessLogsPaginated(
  filters: LogFilterParams & { page: number; pageSize: number }
): Promise<PaginatedResult<AccessLogRecord>> {
  const supabase = getSupabaseClient();
  const from = (filters.page - 1) * filters.pageSize;
  const to = from + filters.pageSize - 1;

  let query = supabase
    .from("access_logs")
    .select("*", { count: "exact" })
    .order("tapped_at", { ascending: false })
    .range(from, to);

  query = applyLogFilters(query as never, filters);

  const { data, count, error } = await query;
  if (error) throw new Error(`Gagal memuat riwayat aktivitas: ${error.message}`);

  return {
    items: (data ?? []) as AccessLogRecord[],
    total: count ?? 0,
    page: filters.page,
    pageSize: filters.pageSize,
  };
}

export async function fetchFilteredLogsForExport(
  filters: LogFilterParams
): Promise<AccessLogRecord[]> {
  const supabase = getSupabaseClient();
  let query = supabase
    .from("access_logs")
    .select("*")
    .order("tapped_at", { ascending: false })
    .limit(5000);

  query = applyLogFilters(query as never, filters);

  const { data, error } = await query;
  if (error) throw new Error(`Gagal menyiapkan data export CSV: ${error.message}`);
  return (data ?? []) as AccessLogRecord[];
}
