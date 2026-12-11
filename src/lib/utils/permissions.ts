import type { CardRole, FacilityRecord } from "@/types/database";

const NON_STAFF_DEFAULT_CODES = new Set(["GERBANG_UTAMA", "KANTIN"]);

export const CARD_ROLE_LABELS: Record<CardRole, string> = {
  staff: "Staff",
  non_staff: "Non-Staff",
};

/**
 * Generates suggested facility permissions based on card role:
 * - staff: enables all active facilities
 * - non_staff: enables only general areas (Gerbang Utama & Kantin)
 */
export function buildRoleDefaultPermissions(
  role: CardRole,
  facilities: FacilityRecord[]
): Record<string, boolean> {
  const map: Record<string, boolean> = {};
  for (const fac of facilities) {
    if (!fac.is_active) continue;
    map[fac.code] = role === "staff" ? true : NON_STAFF_DEFAULT_CODES.has(fac.code);
  }
  return map;
}
