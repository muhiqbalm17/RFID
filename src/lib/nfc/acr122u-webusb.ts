import { normalizeUid } from "@/lib/utils/uid";
import type { DecodedNdefRecord } from "@/types/database";

const ACR122U_VENDOR_ID = 0x072f;
const ACR122U_PRODUCT_ID = 0x2200;

export interface Acr122uConnection {
  device: USBDevice;
  interfaceNumber: number;
  inEndpoint: number;
  outEndpoint: number;
  seq: number;
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join("");
}

function buildCcidPacket(msgType: number, payload: Uint8Array, seq: number): Uint8Array {
  const packet = new Uint8Array(10 + payload.length);
  packet[0] = msgType;
  packet[1] = payload.length & 0xff;
  packet[2] = (payload.length >> 8) & 0xff;
  packet[3] = (payload.length >> 16) & 0xff;
  packet[4] = (payload.length >> 24) & 0xff;
  packet[5] = 0x00; // Slot 0
  packet[6] = seq & 0xff;
  packet[7] = 0x00;
  packet[8] = 0x00;
  packet[9] = 0x00;
  packet.set(payload, 10);
  return packet;
}

function parseCcidData(raw: DataView): Uint8Array {
  if (raw.byteLength < 10) {
    throw new Error("Respons CCID dari ACR122U terlalu pendek.");
  }
  const dataLen =
    raw.getUint8(1) |
    (raw.getUint8(2) << 8) |
    (raw.getUint8(3) << 16) |
    (raw.getUint8(4) << 24);
  const available = Math.min(dataLen, raw.byteLength - 10);
  const out = new Uint8Array(available);
  for (let i = 0; i < available; i++) {
    out[i] = raw.getUint8(10 + i);
  }
  return out;
}

export async function connectAcr122u(): Promise<Acr122uConnection> {
  if (typeof navigator === "undefined" || !navigator.usb) {
    throw new Error("Browser ini tidak mendukung WebUSB API. Gunakan Google Chrome atau Edge Desktop.");
  }

  let device: USBDevice;
  try {
    device = await navigator.usb.requestDevice({
      filters: [{ vendorId: ACR122U_VENDOR_ID, productId: ACR122U_PRODUCT_ID }, { vendorId: ACR122U_VENDOR_ID }],
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes("no device selected")) {
      throw new Error("Pemilihan reader USB dibatalkan.");
    }
    throw err;
  }

  try {
    if (!device.opened) {
      await device.open();
    }
    if (!device.configuration) {
      await device.selectConfiguration(1);
    }

    const iface =
      device.configuration?.interfaces.find((i) =>
        i.alternates.some((alt) => alt.interfaceClass === 0x0b || alt.endpoints.length >= 2)
      ) ?? device.configuration?.interfaces[0];

    if (!iface) {
      throw new Error("Interface CCID tidak ditemukan pada perangkat USB.");
    }

    await device.claimInterface(iface.interfaceNumber);

    const alt = iface.alternates[0];
    const inEp = alt.endpoints.find((ep) => ep.direction === "in" && ep.type === "bulk");
    const outEp = alt.endpoints.find((ep) => ep.direction === "out" && ep.type === "bulk");

    if (!inEp || !outEp) {
      throw new Error("Endpoint bulk IN/OUT tidak ditemukan pada ACR122U.");
    }

    const conn: Acr122uConnection = {
      device,
      interfaceNumber: iface.interfaceNumber,
      inEndpoint: inEp.endpointNumber,
      outEndpoint: outEp.endpointNumber,
      seq: 1,
    };

    // Power on ICC slot (PC_to_RDR_IccPowerOn) — Abaikan error bila kartu belum ditempel
    try {
      const powerOn = buildCcidPacket(0x62, new Uint8Array(0), conn.seq++);
      await conn.device.transferOut(conn.outEndpoint, powerOn as unknown as BufferSource);
      await conn.device.transferIn(conn.inEndpoint, 64);
    } catch {
      // Slot mungkin belum ada kartu saat inisialisasi awal
    }

    return conn;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes("access denied") || msg.toLowerCase().includes("unable to claim")) {
      throw new Error(
        "Akses USB ACR122U ditolak OS (Windows biasanya mengunci reader lewat layanan Smart Card). Gunakan driver WinUSB via Zadig untuk WebUSB, atau gunakan mode Keyboard Wedge."
      );
    }
    throw new Error(`Gagal menghubungkan ACR122U: ${msg}`);
  }
}

export async function disconnectAcr122u(conn: Acr122uConnection | null): Promise<void> {
  if (!conn) return;
  try {
    await conn.device.releaseInterface(conn.interfaceNumber);
  } catch {
    // Ignore release errors
  }
  try {
    if (conn.device.opened) {
      await conn.device.close();
    }
  } catch {
    // Ignore close errors
  }
}

async function transmitApdu(conn: Acr122uConnection, apdu: Uint8Array): Promise<Uint8Array> {
  // Ensure card slot is powered before APDU
  const powerOn = buildCcidPacket(0x62, new Uint8Array(0), conn.seq++);
  await conn.device.transferOut(conn.outEndpoint, powerOn as unknown as BufferSource);
  await conn.device.transferIn(conn.inEndpoint, 64);

  const packet = buildCcidPacket(0x6f, apdu, conn.seq++);
  await conn.device.transferOut(conn.outEndpoint, packet as unknown as BufferSource);
  const res = await conn.device.transferIn(conn.inEndpoint, 256);
  if (!res.data) {
    throw new Error("Tidak ada respons dari ACR122U.");
  }
  const data = parseCcidData(res.data);
  if (data.length < 2) {
    throw new Error("Respons APDU tidak valid. Pastikan kartu menempel pada reader.");
  }
  const sw1 = data[data.length - 2];
  const sw2 = data[data.length - 1];
  if (sw1 !== 0x90 || sw2 !== 0x00) {
    if (sw1 === 0x63 && sw2 === 0x00) {
      throw new Error("Operasi gagal atau kartu belum ditempelkan pada ACR122U.");
    }
    throw new Error(`Status APDU gagal (SW=${sw1.toString(16)}${sw2.toString(16)}).`);
  }
  return data.slice(0, data.length - 2);
}

export async function readAcr122uUid(conn: Acr122uConnection): Promise<string> {
  // APDU Get UID: FF CA 00 00 00
  const uidBytes = await transmitApdu(conn, new Uint8Array([0xff, 0xca, 0x00, 0x00, 0x00]));
  const uid = normalizeUid(toHex(uidBytes));
  if (!uid) {
    throw new Error("UID kartu terbaca kosong.");
  }
  return uid;
}

function parseNdefTlvText(memory: Uint8Array): DecodedNdefRecord[] {
  const records: DecodedNdefRecord[] = [];
  let idx = 0;

  while (idx < memory.length) {
    const tag = memory[idx++];
    if (tag === 0x00) continue; // NULL TLV
    if (tag === 0xfe) break; // Terminator TLV

    let len = memory[idx++] ?? 0;
    if (len === 0xff && idx + 1 < memory.length) {
      len = (memory[idx] << 8) | memory[idx + 1];
      idx += 2;
    }

    if (tag === 0x03 && len > 0) {
      const ndef = memory.slice(idx, idx + len);
      let pos = 0;
      while (pos < ndef.length) {
        const header = ndef[pos++];
        const sr = (header & 0x10) !== 0;
        const il = (header & 0x08) !== 0;
        const typeLen = ndef[pos++] ?? 0;
        let payloadLen = 0;
        if (sr) {
          payloadLen = ndef[pos++] ?? 0;
        } else {
          payloadLen =
            ((ndef[pos] ?? 0) << 24) |
            ((ndef[pos + 1] ?? 0) << 16) |
            ((ndef[pos + 2] ?? 0) << 8) |
            (ndef[pos + 3] ?? 0);
          pos += 4;
        }
        const idLen = il ? ndef[pos++] ?? 0 : 0;
        const typeBytes = ndef.slice(pos, pos + typeLen);
        pos += typeLen + idLen;
        const payload = ndef.slice(pos, pos + payloadLen);
        pos += payloadLen;

        const recordType = new TextDecoder().decode(typeBytes);
        if (recordType === "T" && payload.length > 0) {
          const langLen = payload[0] & 0x3f;
          const lang = new TextDecoder().decode(payload.slice(1, 1 + langLen));
          const text = new TextDecoder().decode(payload.slice(1 + langLen));
          records.push({ recordType: "text", lang, text });
        } else {
          records.push({
            recordType: recordType || "unknown",
            text: new TextDecoder().decode(payload),
          });
        }
        if ((header & 0x40) !== 0) break; // Message End flag
      }
      break;
    }
    idx += len;
  }

  return records;
}

export async function readAcr122uNdef(conn: Acr122uConnection): Promise<{ uid: string; records: DecodedNdefRecord[] }> {
  const uid = await readAcr122uUid(conn);
  const chunks: number[] = [];

  // Read NTAG/Ultralight pages 4..31 (4 bytes/page)
  for (let page = 4; page < 32; page += 4) {
    try {
      const data = await transmitApdu(conn, new Uint8Array([0xff, 0xb0, 0x00, page, 16]));
      for (const byte of data) chunks.push(byte);
      if (data.includes(0xfe)) break;
    } catch {
      break;
    }
  }

  const records = parseNdefTlvText(new Uint8Array(chunks));
  return { uid, records };
}

export async function writeAcr122uNdefText(conn: Acr122uConnection, text: string): Promise<string> {
  const uid = await readAcr122uUid(conn);
  const textBytes = new TextEncoder().encode(text);
  const langBytes = new TextEncoder().encode("id");
  const payloadLen = 1 + langBytes.length + textBytes.length;

  if (payloadLen > 120) {
    throw new Error("Teks terlalu panjang untuk penulisan NTAG ringkas via ACR122U (maks ~115 byte).");
  }

  const ndefRecord = new Uint8Array(4 + payloadLen);
  ndefRecord[0] = 0xd1; // MB=1, ME=1, SR=1, TNF=1 (Well-known)
  ndefRecord[1] = 0x01; // Type length = 1 ('T')
  ndefRecord[2] = payloadLen;
  ndefRecord[3] = 0x54; // 'T'
  ndefRecord[4] = langBytes.length;
  ndefRecord.set(langBytes, 5);
  ndefRecord.set(textBytes, 5 + langBytes.length);

  const tlv = new Uint8Array(2 + ndefRecord.length + 1);
  tlv[0] = 0x03; // NDEF Message TLV
  tlv[1] = ndefRecord.length;
  tlv.set(ndefRecord, 2);
  tlv[tlv.length - 1] = 0xfe; // Terminator TLV

  const paddedLen = Math.ceil(tlv.length / 4) * 4;
  const padded = new Uint8Array(paddedLen);
  padded.set(tlv, 0);

  for (let offset = 0; offset < padded.length; offset += 4) {
    const page = 4 + offset / 4;
    const block = padded.slice(offset, offset + 4);
    await transmitApdu(
      conn,
      new Uint8Array([0xff, 0xd6, 0x00, page, 0x04, block[0], block[1], block[2], block[3]])
    );
  }

  return uid;
}
