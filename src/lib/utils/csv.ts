import type { AccessLogRecord } from "@/types/database";
import { formatUidDisplay } from "./uid";

function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = value == null ? "" : String(value);
  const formulaSafe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  const escaped = formulaSafe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function formatJakartaDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function exportLogsToCsv(logs: AccessLogRecord[], filePrefix = "cardgate-access-logs"): void {
  const headers = [
    "Waktu (WIB)",
    "UID Kartu",
    "Nama Pemegang",
    "Perangkat",
    "Mode Scan",
    "Jenis Aksi",
    "Status Akses",
    "Keterangan",
  ];

  const rows = logs.map((row) => [
    sanitizeCsvCell(formatJakartaDateTime(row.tapped_at)),
    sanitizeCsvCell(formatUidDisplay(row.uid)),
    sanitizeCsvCell(row.owner_name_snapshot),
    sanitizeCsvCell(row.device_name),
    sanitizeCsvCell(row.scan_mode),
    sanitizeCsvCell(row.action_type),
    sanitizeCsvCell(row.status === "allowed" ? "Diizinkan" : "Ditolak"),
    sanitizeCsvCell(row.reason),
  ]);

  const csvBody = "\uFEFF" + [headers.map(sanitizeCsvCell).join(","), ...rows.map((r) => r.join(","))].join("\r\n");
  const blob = new Blob([csvBody], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate()
  ).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;

  const link = document.createElement("a");
  link.href = url;
  link.download = `${filePrefix}-${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
