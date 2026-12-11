import { normalizeUid } from "@/lib/utils/uid";

export interface SerialConnection {
  port: SerialPort;
  stopReading: () => Promise<void>;
}

/**
 * Connects to UART-based RFID/NFC reader (PN532/ESP32/RC522 Serial Bridge) via Web Serial API.
 */
export async function connectSerialReader(
  onUid: (uid: string) => void,
  onRawLine?: (line: string) => void,
  onError?: (msg: string) => void,
  baudRate = 115200
): Promise<SerialConnection> {
  if (typeof navigator === "undefined" || !navigator.serial) {
    throw new Error("Browser ini tidak mendukung Web Serial API. Gunakan Google Chrome atau Microsoft Edge Desktop.");
  }

  const port = await navigator.serial.requestPort();
  await port.open({ baudRate });

  let cancelled = false;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

  const loop = async () => {
    if (!port.readable) return;
    const decoder = new TextDecoder();
    let buffer = "";
    reader = port.readable.getReader();

    try {
      while (!cancelled) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          onRawLine?.(line);

          const uidMatch = line.match(/^(?:UID\s*[:=]\s*)?([0-9A-Fa-f:\-\s]{4,32})$/);
          if (uidMatch) {
            const clean = normalizeUid(uidMatch[1]);
            if (clean.length >= 4) {
              onUid(clean);
            }
          }
        }
      }
    } catch (err) {
      if (!cancelled) {
        onError?.(err instanceof Error ? err.message : "Koneksi serial terputus.");
      }
    } finally {
      try {
        reader?.releaseLock();
      } catch {
        // Ignore release errors
      }
    }
  };

  void loop();

  return {
    port,
    stopReading: async () => {
      cancelled = true;
      try {
        await reader?.cancel();
      } catch {
        // Ignore cancel errors
      }
      try {
        await port.close();
      } catch {
        // Ignore close errors
      }
    },
  };
}

export async function sendSerialCommand(port: SerialPort, command: string): Promise<void> {
  if (!port.writable) {
    throw new Error("Port serial tidak mendukung pengiriman perintah tulis.");
  }
  const writer = port.writable.getWriter();
  try {
    const encoded = new TextEncoder().encode(`${command.trim()}\n`);
    await writer.write(encoded);
  } finally {
    writer.releaseLock();
  }
}
