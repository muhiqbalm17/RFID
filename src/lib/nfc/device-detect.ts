export type DevicePlatform = "android" | "ios" | "desktop";

export interface DeviceCapabilities {
  isSecureContext: boolean;
  hasWebNfc: boolean;
  hasWebUsb: boolean;
  hasWebSerial: boolean;
  platform: DevicePlatform;
  browserLabel: string;
  recommendedMode: "web_nfc" | "keyboard_wedge" | "manual";
  statusTitle: string;
  guidance: string[];
}

export const INITIAL_DEVICE_CAPABILITIES: DeviceCapabilities = {
  isSecureContext: false,
  hasWebNfc: false,
  hasWebUsb: false,
  hasWebSerial: false,
  platform: "desktop",
  browserLabel: "Memeriksa perangkat...",
  recommendedMode: "keyboard_wedge",
  statusTitle: "Memeriksa perangkat...",
  guidance: [],
};

export function detectDeviceCapabilities(): DeviceCapabilities {
  if (typeof window === "undefined") {
    return INITIAL_DEVICE_CAPABILITIES;
  }

  const ua = navigator.userAgent || "";
  const isIos = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const platform: DevicePlatform = isAndroid ? "android" : isIos ? "ios" : "desktop";

  const isSecureContext = Boolean(window.isSecureContext);
  const hasWebNfc = "NDEFReader" in window;
  const hasWebUsb = "usb" in navigator;
  const hasWebSerial = "serial" in navigator;

  if (platform === "android") {
    if (hasWebNfc && isSecureContext) {
      return {
        isSecureContext,
        hasWebNfc,
        hasWebUsb,
        hasWebSerial,
        platform,
        browserLabel: "HP Android (Chrome Web NFC)",
        recommendedMode: "web_nfc",
        statusTitle: "Web NFC HP Siap Digunakan",
        guidance: [
          "Pastikan fitur NFC di pengaturan cepat HP Android dalam kondisi aktif.",
          "Tekan tombol 'Scan via NFC HP' lalu tempelkan kartu ke bagian belakang HP.",
          "Mendukung baca UID sekaligus baca/tulis data NDEF 13.56 MHz.",
        ],
      };
    }

    return {
      isSecureContext,
      hasWebNfc,
      hasWebUsb,
      hasWebSerial,
      platform,
      browserLabel: isSecureContext ? "HP Android (Non-WebNFC Browser)" : "HP Android (Non-HTTPS)",
      recommendedMode: "manual",
      statusTitle: isSecureContext
        ? "Browser Ini Tidak Mendukung Web NFC"
        : "Web NFC Membutuhkan Koneksi HTTPS",
      guidance: [
        isSecureContext
          ? "Buka aplikasi menggunakan Google Chrome atau Microsoft Edge terbaru di Android."
          : "Deploy aplikasi ke Vercel/HTTPS atau buka melalui localhost agar Web NFC aktif.",
        "Sementara waktu Anda masih dapat memakai USB OTG reader mode Keyboard Wedge atau input UID manual.",
      ],
    };
  }

  if (platform === "ios") {
    return {
      isSecureContext,
      hasWebNfc,
      hasWebUsb,
      hasWebSerial,
      platform,
      browserLabel: "iPhone / iPad (iOS)",
      recommendedMode: "manual",
      statusTitle: "iOS Safari Tidak Mendukung Web NFC",
      guidance: [
        "Apple membatasi API Web NFC di browser iOS sehingga tombol NFC HP dinonaktifkan.",
        "Gunakan HP Android (Chrome) atau Laptop dengan USB RFID/NFC Reader untuk memindai kartu.",
        "Anda tetap dapat melihat perubahan data, mengedit hak akses, dan memantau log secara real-time di perangkat ini.",
      ],
    };
  }

  return {
    isSecureContext,
    hasWebNfc,
    hasWebUsb,
    hasWebSerial,
    platform,
    browserLabel: "Laptop / Desktop (USB Reader)",
    recommendedMode: "keyboard_wedge",
    statusTitle: "Mode Reader USB Laptop Aktif",
    guidance: [
      "Keyboard Wedge (Paling Praktis): colok reader USB, tap kartu — UID langsung tertangkap otomatis + Enter.",
      hasWebUsb
        ? "ACR122U (WebUSB CCID): tersedia untuk baca UID & tulis NDEF; di Windows pastikan driver WinUSB aktif jika terkunci layanan Smart Card."
        : "WebUSB tidak didukung browser ini; gunakan Google Chrome atau Microsoft Edge Desktop.",
      hasWebSerial
        ? "Web Serial API tersedia untuk reader UART/PN532/ESP32 (115200 bps)."
        : "Web Serial hanya tersedia di Chrome/Edge Desktop.",
    ],
  };
}
