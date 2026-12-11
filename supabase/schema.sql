-- ============================================================================
-- CardGate Access - Supabase PostgreSQL Schema (Idempotent)
-- Tables: cards, facilities, access_permissions, access_logs
-- Features: Atomic quota usage, sequential EMP ID generator, Realtime sync
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Trigger helper for updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 2. Table: cards (Master data kartu RFID/NFC & pemegang kartu)
CREATE TABLE IF NOT EXISTS public.cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  uid text NOT NULL UNIQUE,
  owner_name text NOT NULL,
  employee_id text NOT NULL UNIQUE,
  card_role text NOT NULL DEFAULT 'non_staff' CHECK (card_role IN ('staff', 'non_staff')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'blocked', 'expired')),
  daily_quota_limit integer NOT NULL DEFAULT 1 CHECK (daily_quota_limit >= 0),
  remaining_quota integer NOT NULL DEFAULT 1 CHECK (remaining_quota >= 0),
  expires_at date NULL,
  last_quota_reset_at timestamptz NOT NULL DEFAULT now(),
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_cards_updated_at ON public.cards;
CREATE TRIGGER trg_cards_updated_at
  BEFORE UPDATE ON public.cards
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_cards_uid ON public.cards (uid);
CREATE INDEX IF NOT EXISTS idx_cards_status ON public.cards (status);
CREATE INDEX IF NOT EXISTS idx_cards_role ON public.cards (card_role);
CREATE INDEX IF NOT EXISTS idx_cards_created_at ON public.cards (created_at DESC);

-- Safe migration for existing databases created before card_role was added
ALTER TABLE public.cards
  ADD COLUMN IF NOT EXISTS card_role text NOT NULL DEFAULT 'non_staff';
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'cards_card_role_check'
  ) THEN
    ALTER TABLE public.cards
      ADD CONSTRAINT cards_card_role_check CHECK (card_role IN ('staff', 'non_staff'));
  END IF;
END $$;

-- 3. Table: facilities (Master area fasilitas dinamis)
CREATE TABLE IF NOT EXISTS public.facilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_facilities_sort ON public.facilities (sort_order ASC, name ASC);

-- 4. Table: access_permissions (Hak akses per kartu & area fasilitas)
CREATE TABLE IF NOT EXISTS public.access_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id uuid NOT NULL REFERENCES public.cards(id) ON DELETE CASCADE,
  facility_code text NOT NULL REFERENCES public.facilities(code) ON DELETE CASCADE ON UPDATE CASCADE,
  is_allowed boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (card_id, facility_code)
);

DROP TRIGGER IF EXISTS trg_access_permissions_updated_at ON public.access_permissions;
CREATE TRIGGER trg_access_permissions_updated_at
  BEFORE UPDATE ON public.access_permissions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_access_permissions_card_id ON public.access_permissions (card_id);
CREATE INDEX IF NOT EXISTS idx_access_permissions_facility ON public.access_permissions (facility_code);

-- 5. Table: access_logs (Riwayat aktivitas & tapping kartu)
CREATE TABLE IF NOT EXISTS public.access_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id uuid NULL REFERENCES public.cards(id) ON DELETE SET NULL,
  uid text NOT NULL,
  owner_name_snapshot text NOT NULL DEFAULT 'Tidak Terdaftar',
  device_name text NOT NULL,
  scan_mode text NOT NULL CHECK (scan_mode IN ('web_nfc', 'keyboard_wedge', 'web_usb', 'web_serial', 'manual')),
  action_type text NOT NULL DEFAULT 'card_tap' CHECK (action_type IN ('card_tap', 'quota_use', 'ndef_write')),
  status text NOT NULL CHECK (status IN ('allowed', 'denied')),
  reason text NOT NULL DEFAULT '',
  tapped_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_access_logs_tapped_at ON public.access_logs (tapped_at DESC);
CREATE INDEX IF NOT EXISTS idx_access_logs_uid ON public.access_logs (uid);
CREATE INDEX IF NOT EXISTS idx_access_logs_status ON public.access_logs (status);

-- ============================================================================
-- RPC 1: Generate Sequential Employee/Member ID (EMP-YYYYMM-XXX)
-- Menggunakan advisory lock + MAX + 1 agar aman terhadap race condition
-- ============================================================================
CREATE OR REPLACE FUNCTION public.generate_next_employee_id(p_prefix text DEFAULT 'EMP')
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_prefix text;
  v_period text;
  v_pattern text;
  v_max_seq integer;
  v_next_seq integer;
BEGIN
  v_clean_prefix := COALESCE(NULLIF(upper(regexp_replace(p_prefix, '[^A-Za-z0-9]', '', 'g')), ''), 'EMP');
  v_period := to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYYMM');
  v_pattern := '^' || v_clean_prefix || '-' || v_period || '-([0-9]+)$';

  PERFORM pg_advisory_xact_lock(hashtext('seq_' || v_clean_prefix || '_' || v_period));

  SELECT COALESCE(MAX((regexp_match(employee_id, v_pattern))[1]::integer), 0)
  INTO v_max_seq
  FROM public.cards
  WHERE employee_id ~ v_pattern;

  v_next_seq := v_max_seq + 1;
  RETURN v_clean_prefix || '-' || v_period || '-' || lpad(v_next_seq::text, 3, '0');
END;
$$;

-- ============================================================================
-- RPC 2: Atomic Quota Usage + Audit Log
-- ============================================================================
CREATE OR REPLACE FUNCTION public.use_card_quota(
  p_card_id uuid,
  p_device_name text DEFAULT 'Admin Terminal',
  p_scan_mode text DEFAULT 'manual'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_card public.cards%ROWTYPE;
  v_today date;
  v_safe_mode text;
  v_reason text;
BEGIN
  v_today := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_safe_mode := CASE
    WHEN p_scan_mode IN ('web_nfc', 'keyboard_wedge', 'web_usb', 'web_serial', 'manual') THEN p_scan_mode
    ELSE 'manual'
  END;

  SELECT * INTO v_card
  FROM public.cards
  WHERE id = p_card_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'status', 'denied',
      'message', 'Data kartu tidak ditemukan di database.'
    );
  END IF;

  IF v_card.status = 'blocked' THEN
    v_reason := 'Gagal memakai kuota: Kartu dalam status Diblokir.';
    INSERT INTO public.access_logs (card_id, uid, owner_name_snapshot, device_name, scan_mode, action_type, status, reason)
    VALUES (v_card.id, v_card.uid, v_card.owner_name, p_device_name, v_safe_mode, 'quota_use', 'denied', v_reason);

    RETURN jsonb_build_object('success', false, 'status', 'denied', 'message', v_reason, 'remaining_quota', v_card.remaining_quota);
  END IF;

  IF v_card.status = 'expired' OR (v_card.expires_at IS NOT NULL AND v_card.expires_at < v_today) THEN
    v_reason := 'Gagal memakai kuota: Kartu telah Kedaluwarsa.';
    INSERT INTO public.access_logs (card_id, uid, owner_name_snapshot, device_name, scan_mode, action_type, status, reason)
    VALUES (v_card.id, v_card.uid, v_card.owner_name, p_device_name, v_safe_mode, 'quota_use', 'denied', v_reason);

    RETURN jsonb_build_object('success', false, 'status', 'denied', 'message', v_reason, 'remaining_quota', v_card.remaining_quota);
  END IF;

  IF v_card.remaining_quota <= 0 THEN
    v_reason := 'Gagal memakai kuota: Sisa kuota harian sudah habis (0).';
    INSERT INTO public.access_logs (card_id, uid, owner_name_snapshot, device_name, scan_mode, action_type, status, reason)
    VALUES (v_card.id, v_card.uid, v_card.owner_name, p_device_name, v_safe_mode, 'quota_use', 'denied', v_reason);

    RETURN jsonb_build_object('success', false, 'status', 'denied', 'message', v_reason, 'remaining_quota', 0);
  END IF;

  UPDATE public.cards
  SET remaining_quota = remaining_quota - 1
  WHERE id = v_card.id
  RETURNING * INTO v_card;

  v_reason := 'Pemakaian 1 kuota berhasil. Sisa kuota: ' || v_card.remaining_quota || '/' || v_card.daily_quota_limit;

  INSERT INTO public.access_logs (card_id, uid, owner_name_snapshot, device_name, scan_mode, action_type, status, reason)
  VALUES (v_card.id, v_card.uid, v_card.owner_name, p_device_name, v_safe_mode, 'quota_use', 'allowed', v_reason);

  RETURN jsonb_build_object(
    'success', true,
    'status', 'allowed',
    'message', v_reason,
    'remaining_quota', v_card.remaining_quota,
    'daily_quota_limit', v_card.daily_quota_limit
  );
END;
$$;

-- ============================================================================
-- RPC 3: Mass Reset Daily Quotas for All Active Cards
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reset_all_daily_quotas()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated_count integer;
BEGIN
  UPDATE public.cards
  SET
    remaining_quota = daily_quota_limit,
    last_quota_reset_at = now()
  WHERE status = 'active';

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  RETURN v_updated_count;
END;
$$;

-- ============================================================================
-- Seed Preset Facilities (Lingkungan Kantor / Perusahaan)
-- ============================================================================
INSERT INTO public.facilities (code, name, description, is_active, sort_order)
VALUES
  ('GERBANG_UTAMA', 'Gerbang Utama', 'Akses pintu masuk utama kantor & lobi', true, 1),
  ('KANTIN', 'Kantin', 'Area makan karyawan & verifikasi kuota makan harian', true, 2),
  ('RUANG_SERVER', 'Ruang Server', 'Akses terbatas infrastruktur & ruang IT', true, 3),
  ('WORKSHOP_LAB', 'Workshop / Lab', 'Area bengkel, laboratorium, dan peralatan teknis', true, 4)
ON CONFLICT (code) DO NOTHING;

-- ============================================================================
-- Row Level Security (RLS)
-- CATATAN KEAMANAN:
-- Sesuai pilihan mode "Tanpa Login (Demo / Internal Lokal)", policy di bawah
-- mengizinkan akses anon agar aplikasi bekerja tanpa login.
-- UNTUK PRODUKSI PUBLIK: aktifkan Supabase Auth, hapus policy anon di bawah,
-- dan ganti menjadi: TO authenticated USING (true) WITH CHECK (true).
-- ============================================================================
ALTER TABLE public.cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.access_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.access_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cards_internal_all" ON public.cards;
CREATE POLICY "cards_internal_all" ON public.cards
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "facilities_internal_all" ON public.facilities;
CREATE POLICY "facilities_internal_all" ON public.facilities
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "access_permissions_internal_all" ON public.access_permissions;
CREATE POLICY "access_permissions_internal_all" ON public.access_permissions
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "access_logs_internal_all" ON public.access_logs;
CREATE POLICY "access_logs_internal_all" ON public.access_logs
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

-- Grant RPC execution for client SDK
GRANT EXECUTE ON FUNCTION public.generate_next_employee_id(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.use_card_quota(uuid, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_all_daily_quotas() TO anon, authenticated;

-- ============================================================================
-- Supabase Realtime Publication Registration
-- Memastikan sinkronisasi instan HP <-> Laptop untuk semua tabel
-- ============================================================================
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.cards;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.facilities;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.access_permissions;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.access_logs;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
