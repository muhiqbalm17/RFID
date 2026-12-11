/**
 * Normalizes RFID/NFC UID across Web NFC (`04:a1:b2:c3`), Keyboard Wedge (`04A1B2C3`),
 * and ACR122U/Serial readers into uppercase alphanumeric format without separators.
 */
export function normalizeUid(raw: string): string {
  return raw
    .trim()
    .replace(/[\s:\-_]+/g, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
}

/**
 * Formats hex UID cleanly with colons for display (e.g. `04A1B2C3` -> `04:A1:B2:C3`).
 * Decimal UIDs (all digits >= 10 chars) are shown intact for clarity.
 */
export function formatUidDisplay(uid: string): string {
  const clean = normalizeUid(uid);
  if (!clean) return "-";
  const isPureDecimalLong = /^[0-9]{10,}$/.test(clean);
  if (isPureDecimalLong) return clean;
  if (/^[0-9A-F]+$/.test(clean) && clean.length >= 6 && clean.length % 2 === 0) {
    return clean.match(/.{1,2}/g)?.join(":") ?? clean;
  }
  return clean;
}

export function isValidUid(raw: string): boolean {
  const clean = normalizeUid(raw);
  return clean.length >= 4 && clean.length <= 32;
}

export function isCardExpiredByDate(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, "0");
  const dd = String(today.getDate()).padStart(2, "0");
  const localToday = `${yyyy}-${mm}-${dd}`;
  return expiresAt < localToday;
}
