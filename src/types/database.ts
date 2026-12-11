export type CardStatus = "active" | "blocked" | "expired";

export type CardRole = "staff" | "non_staff";

export type ScanMode =
  | "web_nfc"
  | "keyboard_wedge"
  | "web_usb"
  | "web_serial"
  | "manual";

export type ActionType = "card_tap" | "quota_use" | "ndef_write";

export type LogStatus = "allowed" | "denied";

export interface CardRecord {
  id: string;
  uid: string;
  owner_name: string;
  employee_id: string;
  card_role: CardRole;
  status: CardStatus;
  daily_quota_limit: number;
  remaining_quota: number;
  expires_at: string | null;
  last_quota_reset_at: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface FacilityRecord {
  id: string;
  code: string;
  name: string;
  description: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
}

export interface AccessPermissionRecord {
  id: string;
  card_id: string;
  facility_code: string;
  is_allowed: boolean;
  updated_at: string;
}

export interface CardWithPermissions extends CardRecord {
  permissions: Record<string, boolean>;
}

export interface AccessLogRecord {
  id: string;
  card_id: string | null;
  uid: string;
  owner_name_snapshot: string;
  device_name: string;
  scan_mode: ScanMode;
  action_type: ActionType;
  status: LogStatus;
  reason: string;
  tapped_at: string;
}

export interface UseQuotaResult {
  success: boolean;
  status: LogStatus;
  message: string;
  remaining_quota?: number;
  daily_quota_limit?: number;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DecodedNdefRecord {
  recordType: string;
  mediaType?: string;
  encoding?: string;
  lang?: string;
  text: string;
}
