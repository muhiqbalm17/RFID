# Product Requirements Document (PRD): CardGate Access

> **Status Dokumen:** Draft Final Menunggu Persetujuan (`OKE TERAPKAN`)  
> **Metode:** ZettBOT Core v4.1 — Arsitektur Modular (Next.js App Router + Supabase Realtime)

---

## ZONA ATAS: SPESIFIKASI KEBUTUHAN PRODUK (BLUEPRINT AWAL)

### 1. Nama Projek & Problem Statement
- **Nama Aplikasi:** **CardGate Access** (Sistem Manajemen Akses & Tag RFID/NFC Berbasis PWA)
- **Problem Statement:**  
  Pengelolaan kartu akses RFID/NFC (karyawan, tamu, maupun anggota) sering terhambat oleh perangkat lunak reader desktop yang kaku, tidak sinkron dengan ponsel di lapangan, serta menyulitkan operator saat ingin memeriksa izin area, memperbarui kuota harian, menulis ulang data tag NDEF 13.56 MHz, maupun mengaudit riwayat tap secara instan.  
  **CardGate Access** menyelesaikan masalah ini melalui satu aplikasi PWA responsif yang dapat dipakai bersamaan di **HP Android (Web NFC)** dan **Laptop (USB Keyboard Wedge / WebUSB ACR122U / Web Serial)** dengan sinkronisasi basis data real-time melalui **Supabase (PostgreSQL)**.

---

### 2. Peran Pengguna & Catatan Keamanan
- **Operator / Admin Internal (Mode Tanpa Login / Demo & Internal Lokal):**  
  Dapat langsung membuka seluruh modul aplikasi pada HP maupun Laptop untuk memindai kartu, mendaftarkan kartu baru, mengedit profil dan hak akses per fasilitas, memotong atau mereset kuota harian, membaca/menulis data NDEF 13.56 MHz, mengelola daftar area fasilitas, serta mencari dan mengekspor log aktivitas ke CSV.
- **Peringatan Keamanan Terbuka (Wajib Diketahui Sebelum Produksi):**  
  Karena pengguna memilih **Mode Tanpa Login**, kebijakan RLS (*Row Level Security*) pada tahap ini mengizinkan operasi baca/tulis dari aplikasi klien demi kelancaran pengujian lokal maupun demo HTTPS. Saat aplikasi di-deploy ke domain HTTPS publik (seperti Vercel) untuk kebutuhan produksi nyata, sangat disarankan mengaktifkan **Supabase Auth** dan membatasi kebijakan RLS hanya untuk peran `authenticated` agar tautan publik tidak dapat dipakai pihak luar untuk memblokir atau memodifikasi kartu.

---

### 3. Arsitektur & Lingkungan Kerja
- **Frontend & PWA:** **Next.js (App Router, TypeScript) + Tailwind CSS + PWA Manifest & Service Worker**.
  - **Pilihan Arsitektur:** **Modular** (memisahkan layer integrasi hardware `lib/nfc/*`, layer query & cache Supabase `lib/supabase/*`, utilitas audio/UID/CSV `lib/utils/*`, dan komponen antarmuka `components/*`).
  - **Desain Visual:** **Clean & Modern (Anti-AI Aesthetic)** — palet Slate/Navy profesional, ikon SVG vektor minimalis yang seragam, tanpa penggunaan emoji berlebihan, layout kartu grid 2–3 kolom, tabel dengan *fluid typography* agar tidak terpotong di layar HP, dan animasi transisi mikro (`hover`, `focus-visible`, *loading recovery*).
- **Backend & Database:** **Supabase (PostgreSQL + Realtime + PostgreSQL RPC Functions)** — seluruh data berasal 100% dari database tanpa data tiruan (*dummy*) yang di-hardcode di frontend.
- **Hosting & Deployment:** **Vercel (HTTPS Wajib)** agar API browser modern (`NDEFReader` Web NFC, `navigator.usb`, `navigator.serial`, dan PWA Service Worker) berjalan tanpa blokir konteks aman (*Secure Context*).

---

### 4. Alur Kerja Aplikasi (User Flow)

#### A. Deteksi Kapabilitas Perangkat & Panduan Otomatis
1. Saat aplikasi dibuka, komponen scanner otomatis mendeteksi lingkungan perangkat:
   - Apakah browser mendukung **Web NFC (`'NDEFReader' in window`)** dan berjalan di **HTTPS / localhost**.
   - Apakah browser mendukung **WebUSB (`navigator.usb`)** dan **Web Serial (`navigator.serial`)**.
   - Sistem operasi (Android Chrome vs iOS Safari vs Desktop Windows/Mac/Linux).
2. UI menampilkan status kapabilitas secara jelas beserta panduan ringkas sesuai perangkat yang sedang dipakai (termasuk peringatan jujur bila dibuka dari iOS Safari atau browser non-HTTPS).

#### B. Dual-Mode Scanner & Edit Hak Akses (Mode Admin Saja)
1. **Sumber Input Kartu:**
   - **HP Android:** Tekan tombol **"Scan via NFC HP"** (`NDEFReader.scan()`), tempelkan kartu ke punggung HP.
   - **Laptop (Keyboard Wedge):** Listener otomatis menangkap ketikan cepat reader USB (`<= 55ms` per karakter diakhiri `Enter`) baik melalui input fokus khusus maupun *global scanner listener*, tanpa mengganggu pengetikan manual di form lain.
   - **Laptop (WebUSB ACR122U / Web Serial):** Klik **"Hubungkan Reader USB"** untuk membaca UID melalui protokol CCID APDU (`FF CA 00 00 00`) atau port Serial UART.
2. **Normalisasi UID Lintas Perangkat:**  
   Semua hasil pembacaan UID (baik `04:a1:b2:c3` dari Android maupun `04A1B2C3` dari USB reader) dibersihkan dari pemisah (`:`, `-`, spasi) dan diseragamkan menjadi huruf kapital tanpa pemisah di basis data, sementara tampilan UI memformatnya agar mudah dibaca.
3. **Pencarian & Reaksi Instan:**
   - Sistem melakukan query real-time ke tabel `cards` berdasarkan `uid`.
   - **Jika Kartu Terdaftar:**
     * Memeriksa status kartu (`active`, `blocked`, `expired` termasuk validasi tanggal `expires_at`).
     * Jika `active` dan belum kedaluwarsa -> catat `access_logs` dengan status `allowed`, bunyikan suara *beep* tunggal + getar pendek.
     * Jika `blocked` atau `expired` -> catat `access_logs` dengan status `denied` beserta alasannya, bunyikan nada peringatan ganda + getar ganda.
     * Menampilkan Panel Profil Pemegang Kartu & Form Edit Real-Time (Nama Pemilik, ID Karyawan, Status Kartu, Tanggal Kedaluwarsa, Toggle Hak Akses per Area Fasilitas dari tabel `facilities`, Kuota Harian & Sisa Kuota, serta tombol aksi manual **"Gunakan 1 Kuota"**).
   - **Jika Kartu Belum Terdaftar:**
     * Catat `access_logs` dengan status `denied` (alasan: `Kartu belum terdaftar`), bunyikan nada peringatan.
     * Munculkan modal **"Daftarkan Kartu Baru"** dengan field `UID` sudah terisi otomatis dan `ID Karyawan` terisi rekomendasi nomor urut otomatis (`EMP-YYYYMM-XXX`).

#### C. Modul Read & Write Tag (Khusus Kartu NFC 13.56 MHz Writable)
1. Operator membuka tab **Read & Write Tag**.
2. Memilih jalur hardware yang mendukung tulis chip: **Web NFC HP (`NDEFReader`)** atau **Desktop Reader (ACR122U WebUSB / Web Serial)**.
3. **Baca Tag:** Menampilkan UID, daftar NDEF Record (jenis record seperti `text`, `url`, `mime`, bahasa, dan payload teks isi chip), serta indikator apakah chip dapat ditulis ulang.
4. **Tulis Tag:** Operator memasukkan teks/ID baru (misal ID Karyawan atau payload JSON ringkas), menekan tombol **"Tulis ke Kartu"**, lalu menempelkan kartu. Sistem menangani error bila kartu terkunci (*read-only*) atau gagal tulis tanpa membuat tombol macet.

#### D. Manajemen Direktori Kartu, Area Dinamis & Reset Kuota Harian
1. Operator membuka tab **Direktori Kartu & Area**.
2. Dapat mencari/memfilter daftar kartu (diproses di backend Supabase dengan *limit/offset pagination*), mengedit atau menghapus kartu, serta menekan tombol **"Reset Kuota Harian"** untuk mengembalikan `remaining_quota = daily_quota_limit` pada seluruh kartu aktif sekaligus.
3. Sub-panel **Kelola Area Fasilitas** memungkinkan penambahan, pengaktifan/penonaktifan, dan pengubahan nama area (preset awal: `Gerbang Utama`, `Kantin`, `Ruang Server`, `Workshop / Lab`).

#### E. Log Aktivitas & Riwayat Tapping
1. Operator membuka tab **Riwayat Log**.
2. Menampilkan tabel riwayat dengan pencarian (UID/Nama/Alasan), filter rentang tanggal, filter status (`Semua` / `Diizinkan` / `Ditolak`), serta *pagination* murni di backend Supabase.
3. Tombol **"Export CSV"** mengunduh data log sesuai filter aktif secara aman (mencegah *CSV injection* dan menjaga format kutip).

---

### 5. Desain Basis Data (Supabase PostgreSQL)

Catatan: Nama tabel inti (`cards`, `access_permissions`, `access_logs`) mengikuti permintaan eksplisit proyek serta dilengkapi tabel master `facilities` untuk mendukung area fasilitas dinamis.

#### Tabel 1: `cards`
| Kolom | Tipe Data | Keterangan & Constraint | Contoh Isi |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | Primary Key (`gen_random_uuid()`) | `8f14e45f-...` |
| `uid` | `text` | `NOT NULL`, `UNIQUE` (kapital tanpa pemisah) | `04A1B2C3D4E580` |
| `owner_name` | `text` | `NOT NULL`, nama pemegang kartu | `Budi Santoso` |
| `employee_id` | `text` | `NOT NULL`, `UNIQUE`, format `EMP-YYYYMM-XXX` | `EMP-202612-001` |
| `status` | `text` | `CHECK (status IN ('active','blocked','expired'))` | `active` |
| `daily_quota_limit` | `integer` | `NOT NULL`, `DEFAULT 1`, `>= 0` | `2` |
| `remaining_quota` | `integer` | `NOT NULL`, `DEFAULT 1`, `>= 0` | `2` |
| `expires_at` | `date` | Nullable, tanggal kedaluwarsa kartu | `2027-12-31` |
| `last_quota_reset_at` | `timestamptz` | Waktu reset kuota terakhir | `2026-12-11T07:00:00Z` |
| `notes` | `text` | Catatan opsional kartu | `Karyawan Divisi Produksi` |
| `created_at` | `timestamptz` | `DEFAULT now()` | `2026-12-11T10:00:00Z` |
| `updated_at` | `timestamptz` | `DEFAULT now()` (auto trigger) | `2026-12-11T10:05:00Z` |

#### Tabel 2: `facilities`
| Kolom | Tipe Data | Keterangan & Constraint | Contoh Isi |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | Primary Key (`gen_random_uuid()`) | `3c2a1b0f-...` |
| `code` | `text` | `NOT NULL`, `UNIQUE`, uppercase slug | `GERBANG_UTAMA` |
| `name` | `text` | `NOT NULL`, nama tampilan fasilitas | `Gerbang Utama` |
| `description` | `text` | Deskripsi ringkas fasilitas | `Akses pintu masuk utama kantor` |
| `is_active` | `boolean` | `NOT NULL`, `DEFAULT true` | `true` |
| `sort_order` | `integer` | `NOT NULL`, `DEFAULT 0` | `1` |
| `created_at` | `timestamptz` | `DEFAULT now()` | `2026-12-11T10:00:00Z` |

*Seed Awal Lingkungan Kantor / Perusahaan:* `GERBANG_UTAMA` (Gerbang Utama), `KANTIN` (Kantin), `RUANG_SERVER` (Ruang Server), `WORKSHOP_LAB` (Workshop / Lab).

#### Tabel 3: `access_permissions`
| Kolom | Tipe Data | Keterangan & Constraint | Contoh Isi |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | Primary Key (`gen_random_uuid()`) | `9a7b6c5d-...` |
| `card_id` | `uuid` | `NOT NULL`, FK -> `cards(id)` `ON DELETE CASCADE` | `8f14e45f-...` |
| `facility_code` | `text` | `NOT NULL`, FK -> `facilities(code)` `ON DELETE CASCADE ON UPDATE CASCADE` | `KANTIN` |
| `is_allowed` | `boolean` | `NOT NULL`, `DEFAULT false` | `true` |
| `updated_at` | `timestamptz` | `DEFAULT now()` | `2026-12-11T10:05:00Z` |

*Constraint Tambahan:* `UNIQUE (card_id, facility_code)`.

#### Tabel 4: `access_logs`
| Kolom | Tipe Data | Keterangan & Constraint | Contoh Isi |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | Primary Key (`gen_random_uuid()`) | `1e2d3c4b-...` |
| `card_id` | `uuid` | Nullable, FK -> `cards(id)` `ON DELETE SET NULL` | `8f14e45f-...` |
| `uid` | `text` | `NOT NULL`, UID yang terbaca saat tap | `04A1B2C3D4E580` |
| `owner_name_snapshot` | `text` | Nama pemilik saat kejadian (atau `Tidak Terdaftar`) | `Budi Santoso` |
| `device_name` | `text` | `NOT NULL`, label perangkat & browser | `HP Android (Chrome Web NFC)` |
| `scan_mode` | `text` | `web_nfc` \| `keyboard_wedge` \| `web_usb` \| `web_serial` \| `manual` | `web_nfc` |
| `action_type` | `text` | `card_tap` \| `quota_use` \| `ndef_write` | `card_tap` |
| `status` | `text` | `CHECK (status IN ('allowed','denied'))` | `allowed` |
| `reason` | `text` | Penjelasan hasil tap/aksi | `Kartu aktif & terverifikasi` |
| `tapped_at` | `timestamptz` | `NOT NULL`, `DEFAULT now()` | `2026-12-11T12:15:00Z` |

#### Fungsi RPC PostgreSQL Pendukung
1. `generate_next_employee_id(p_prefix text DEFAULT 'EMP')`: Memindai nomor urut tertinggi pada bulan berjalan (`MAX + 1`) dengan `pg_advisory_xact_lock` agar bebas duplikasi saat multi-operator mendaftarkan kartu bersamaan.
2. `use_card_quota(p_card_id uuid, p_device_name text, p_scan_mode text)`: Transaksi atomik mengecek status `active`, masa berlaku `expires_at`, dan `remaining_quota > 0`. Bila valid, mengurangi kuota 1 dan mencatat log `quota_use` (`allowed`); bila gagal, mencatat log (`denied`) tanpa memotong kuota.
3. `reset_all_daily_quotas()`: Mengembalikan `remaining_quota = daily_quota_limit` dan memperbarui `last_quota_reset_at = now()` untuk seluruh kartu berstatus `active`.

---

### 6. Aturan Validasi & Logika Khusus
1. **Normalisasi & Validasi UID:** Input UID wajib dibersihkan dari spasi/titik dua/strip dan diubah ke uppercase. Panjang minimal 4 karakter alfanumerik.
2. **Validasi Kedaluwarsa Otomatis:** Bila kartu berstatus `active` tetapi `expires_at < CURRENT_DATE`, aplikasi memperlakukan aksesnya sebagai **Kedaluwarsa (`denied`)** dan menawarkan sinkronisasi status ke `expired`.
3. **Penomoran Sekuensial Anti-Tabrakan:** Modal "Daftarkan Kartu Baru" otomatis mengisi rekomendasi ID (`EMP-YYYYMM-XXX`) dari fungsi database `generate_next_employee_id`.
4. **Search, Filter & Pagination Backend:** Pencarian dan penyaringan pada `cards` dan `access_logs` wajib dijalankan di sisi Supabase (`ilike`, `gte`/`lte`, `eq`, `.range(from, to)`), bukan memfilter array raksasa di browser.
5. **Client-Side Caching & Realtime Sync:** Perpindahan antar tab memakai cache memori klien agar instan (`0ms`), otomatis tervalidasi ulang lewat langganan **Supabase Realtime (`postgres_changes`)** dan *Optimistic UI* saat mutasi, ditambah tombol manual **"Refresh Data"**.
6. **Hardware Edge Cases:**
   - **Web NFC:** Memeriksa `'NDEFReader' in window && window.isSecureContext`. Membatalkan scan dengan `AbortController` saat unmount/pindah mode agar tidak memicu *listener* ganda.
   - **Keyboard Wedge:** Membedakan ketikan cepat scanner (`< 55ms/char` + `Enter`) vs ketikan normal manusia agar user tetap nyaman mengisi form saat scanner aktif.
   - **ACR122U (WebUSB):** Mengirim command APDU CCID standar (`Get UID: FF CA 00 00 00`) serta halaman baca/tulis NTAG/Mifare Ultralight, disertai pesan error ramah jika interface USB diklaim driver Smart Card OS.
   - **Anti-Button Deadlock:** Seluruh aksi database & NFC memakai `try / catch / finally` untuk mengembalikan status tombol dan memunculkan toast notifikasi kustom (tanpa `alert`/`confirm`).

---

### 7. Rencana Antarmuka (Clean & Modern Anti-AI)
- **Navigasi Pintar:**  
  - Desktop: Top header dengan 4 menu utama + badge status koneksi Realtime & perangkat scanner.  
  - Mobile: Bottom navigation bar ringkas (Scanner, Read/Write, Direktori, Log) + drawer/overflow menu untuk pengaturan tambahan.
- **Tab 1 — Scanner & Edit Akses:**  
  - Kartu status kapabilitas perangkat + tombol cepat (`Scan via NFC HP`, input `USB Keyboard Wedge`, tombol `Connect ACR122U / Web Serial`, plus simulator input UID manual untuk pengujian cepat di perangkat tanpa reader).
  - Grid ringkas profil pemegang kartu (2–3 kolom status kartu, sisa kuota, masa berlaku).
  - Form edit hak akses real-time (Nama, ID Karyawan, Status, Kuota Harian, Tanggal Kedaluwarsa, Toggle Area Fasilitas dinamis, dan tombol `"Gunakan 1 Kuota"`).
  - Modal `"Daftarkan Kartu Baru"` otomatis ketika UID tidak ditemukan.
- **Tab 2 — Read & Write Tag (13.56 MHz):**  
  - Panel Baca Chip NDEF (daftar record + tipe + status writable).
  - Panel Tulis Ulang Tag NDEF (input teks/ID, validasi panjang, tombol tulis dengan umpan balik proses).
- **Tab 3 — Direktori Kartu & Area Fasilitas:**  
  - Tabel responsif kartu terdaftar (search backend, filter status, pagination) + tombol `"Reset Kuota Harian"`.
  - Panel Kelola Area Fasilitas (tambah/nonaktifkan area seperti Kantin, Gerbang Utama, Workshop/Lab).
- **Tab 4 — Riwayat Log Aktivitas:**  
  - Tabel responsif (UID, Nama, Waktu, Perangkat & Mode Scan, Status Diizinkan/Ditolak, Alasan) dengan teks penuh (*wrap* rapi tanpa terpotong `...` pada info penting), search, filter tanggal & status di backend, pagination, dan tombol `"Export CSV"`.

---

### 8. Kriteria Pengujian (Acceptance Checklist)
- [ ] Aplikasi berjalan di Next.js App Router, terdeteksi sebagai PWA yang dapat di-install (*Add to Home Screen*) dan lolos `npm run build` tanpa error TypeScript/ESLint.
- [ ] **HP Android Chrome (HTTPS):** Tombol `Scan via NFC HP` aktif otomatis, berhasil membaca Serial/UID kartu dan NDEF record, serta menyinkronkan data ke Laptop secara real-time dalam `< 2 detik`.
- [ ] **Laptop (USB Keyboard Wedge):** Tap kartu tanpa klik ulang input langsung tertangkap ketika UID berakhir dengan `Enter`, atau melalui kotak fokus scanner.
- [ ] **Laptop (WebUSB / Web Serial):** Menampilkan tombol hubung reader ACR122U / Serial beserta panduan jika driver OS mengunci perangkat.
- [ ] **Kartu Belum Terdaftar:** Tap UID baru memunculkan modal `"Daftarkan Kartu Baru"` dengan UID terisi otomatis dan ID karyawan sekuensial `EMP-YYYYMM-XXX`.
- [ ] **Edit & Kuota:** Perubahan status (`Aktif`/`Diblokir`/`Kedaluwarsa`), toggle area fasilitas, dan tombol `"Gunakan 1 Kuota"` tersimpan di Supabase dan muncul real-time di perangkat lain.
- [ ] **Read & Write NDEF:** Berhasil membaca dan menulis teks baru ke kartu NTAG/13.56 MHz yang tidak terkunci, serta menampilkan pesan jelas bila kartu terkunci (*read-only*).
- [ ] **Log & CSV:** Setiap tap dan pemakaian kuota tercatat di `access_logs`, bisa dicari, difilter tanggal/status (query backend), dipaginasi, dan diekspor menjadi file `.csv` valid.
- [ ] **Feedback Reader:** Suara beep (Web Audio API) dan getar HP (`navigator.vibrate`) bekerja sesuai status `Diizinkan` vs `Ditolak`.

---

## ZONA BAWAH: MASTER CONTEXT & LOGIKA SISTEM TERKINI (LIVING CONTEXT)

### 1. Status Arsitektur & Lingkungan Aktif Saat Ini
- **Status Proyek:** Implementasi Kode Selesai (Next.js App Router + Tailwind CSS v4 + PWA + Supabase Realtime).
- **Stack Terpilih:** Next.js App Router (`src/app/*`), TypeScript, Tailwind CSS (`@tailwindcss/postcss`), PWA (`public/manifest.json`, `public/sw.js`), dan Supabase PostgreSQL (`supabase/schema.sql`).
- **Kebijakan Akses:** Mode Tanpa Login (Demo / Internal Lokal) — dilengkapi komentar konfigurasi RLS Auth di `supabase/schema.sql`.
- **Estetika UI:** Desain Anti-AI Clean & Modern (Slate/Navy, SVG vektor tajam di `src/components/ui/Icons.tsx`, mobile-first, 3 kolom metrik, fluid table).

### 2. Skema Kolom Database Terkini yang Sedang Berjalan
- `cards`: `id`, `uid` (UNIQUE), `owner_name`, `employee_id` (UNIQUE), `card_role` (`staff`|`non_staff`), `status` (`active`|`blocked`|`expired`), `daily_quota_limit`, `remaining_quota`, `expires_at`, `last_quota_reset_at`, `notes`, `created_at`, `updated_at`.
- `facilities`: `id`, `code` (UNIQUE), `name`, `description`, `is_active`, `sort_order`, `created_at`.
- `access_permissions`: `id`, `card_id` (FK), `facility_code` (FK), `is_allowed`, `updated_at`.
- `access_logs`: `id`, `card_id` (FK), `uid`, `owner_name_snapshot`, `device_name`, `scan_mode`, `action_type`, `status` (`allowed`|`denied`), `reason`, `tapped_at`.

### 3. Logika Bisnis & Formula Hitung yang Berlaku Saat Ini
- **Normalisasi UID:** Hapus `:`, `-`, dan spasi lalu konversi ke huruf kapital (`AA:BB:CC:DD` -> `AABBCCDD`) melalui `normalizeUid` di `src/lib/utils/uid.ts`.
- **Status Tap Mode Admin:**  
  - Terdaftar + `status = 'active'` + (`expires_at IS NULL` atau `expires_at >= hari ini`) -> `allowed` + Beep tunggal + tampilkan `CardProfileEditor`.  
  - Terdaftar + `blocked` / `expired` / lewat tanggal -> `denied` + Beep ganda + tampilkan `CardProfileEditor` dengan peringatan.  
  - Tidak terdaftar -> `denied` (`Kartu belum terdaftar di sistem.`) + Beep ganda + buka `RegisterCardModal` dengan `EMP-YYYYMM-XXX`.
- **Pemakaian Kuota:** Dilakukan manual oleh operator via tombol `"Gunakan 1 Kuota"` yang memanggil fungsi atomik `use_card_quota`.
- **Reset Kuota Massal:** Memanggil `reset_all_daily_quotas()` untuk menyamakan `remaining_quota = daily_quota_limit` pada seluruh kartu aktif.
- **Penomoran ID Karyawan:** Otomatis `EMP-YYYYMM-XXX` (`MAX + 1` pada bulan berjalan melalui `generate_next_employee_id`).
- **Kategori Kartu (`Staff` vs `Non-Staff`):** Kolom `card_role` (`'staff'` | `'non_staff'`, default `'non_staff'`). Helper `buildRoleDefaultPermissions` (`src/lib/utils/permissions.ts`) menyarankan seluruh area aktif untuk `Staff` atau area umum (`GERBANG_UTAMA`, `KANTIN`) untuk `Non-Staff`.

### 4. Log Pembaruan Resmi
- `v1.0`: Implementasi awal lengkap seluruh modul CardGate Access (Dual-Mode Scanner Web NFC + Keyboard Wedge + WebUSB ACR122U + Web Serial, CRUD Hak Akses & Area Dinamis, Read/Write NDEF, serta Riwayat Log & Export CSV).
- `v1.1`: Penambahan kategori kartu `Staff` vs `Non-Staff` (`card_role`) pada database (`supabase/migrations/002_add_card_role.sql`), form edit profil (`CardProfileEditor`), dan modal daftar baru (`RegisterCardModal`) beserta tombol *"Terapkan Izin Default"*.
- `v1.2`: Penyelarasan tab **Direktori & Area** (`DirectoryPanel`, `useCardGateStore`, `fetchCardsPaginated`) dengan badge `Staff / Non-Staff` dan filter backend kategori kartu.
