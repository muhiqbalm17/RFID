# CardGate Access — PWA RFID/NFC Access Manager

Aplikasi Progressive Web App (PWA) responsif berbasis **Next.js (App Router)**, **Tailwind CSS**, dan **Supabase Realtime** untuk membaca kartu RFID/NFC serta mengelola hak akses secara sinkron antara **HP Android (Web NFC)** dan **Laptop (USB Keyboard Wedge / ACR122U WebUSB / Web Serial)**.

## 1. Persiapan Database Supabase
1. Buat project baru di [Supabase](https://supabase.com).
2. Buka menu **SQL Editor** -> **New Query**.
3. Salin seluruh isi file `supabase/schema.sql`, lalu klik **Run**.
   - Script ini membuat tabel `cards`, `facilities`, `access_permissions`, `access_logs`, fungsi RPC (`generate_next_employee_id`, `use_card_quota`, `reset_all_daily_quotas`), seed preset fasilitas kantor, dan mengaktifkan **Supabase Realtime**.
4. Buka **Project Settings -> API**, lalu salin **Project URL** dan **anon public key**.

## 2. Menjalankan Secara Lokal
1. Salin `.env.example` menjadi `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
2. Isi `.env.local`:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://PROJECT_ID_ANDA.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=KEY_ANON_ANDA
   ```
3. Install dependencies & jalankan server pengembangan:
   ```bash
   npm install
   npm run dev
   ```
4. Buka `http://localhost:3000` di Chrome/Edge Laptop untuk menguji USB Keyboard Wedge, WebUSB ACR122U, atau Web Serial.

## 3. Deploy ke HTTPS (Wajib untuk Web NFC HP Android)
Browser Chrome di HP Android mewajibkan **HTTPS** agar API `NDEFReader` (Web NFC) dan Service Worker PWA aktif.
1. Push repository ini ke GitHub/GitLab/Bitbucket.
2. Import project di [Vercel](https://vercel.com) (Next.js terdeteksi otomatis).
3. Tambahkan Environment Variables di Vercel (`NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
4. Klik **Deploy**. Setelah selesai, buka URL `https://nama-project.vercel.app` dari **Google Chrome di HP Android** (pastikan NFC HP aktif), lalu pilih menu browser **Install app / Tambahkan ke layar utama**.

## 4. Catatan Pengujian Lokal ke HP Tanpa Deploy (Opsional)
Jika ingin mengetes Web NFC langsung ke HP Android sebelum deploy ke Vercel:
- Gunakan tunnel HTTPS seperti Cloudflare Tunnel (`cloudflared tunnel --url http://localhost:3000`) atau `ngrok http 3000`, lalu buka URL `https://...` yang diberikan di Chrome Android.
- Untuk reader **ACR122U** di Windows via WebUSB (bukan Keyboard Wedge): bila interface dikunci layanan Smart Card Windows, gunakan driver **WinUSB** melalui tool Zadig atau gunakan mode **Keyboard Wedge** agar langsung plug-and-play.
