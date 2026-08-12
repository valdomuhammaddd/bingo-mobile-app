-- Admin ↔ petugas awareness (broadcast / pesan langsung)
-- Jalankan di Supabase SQL Editor (sekali).

CREATE TABLE IF NOT EXISTS public.admin_driver_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES auth.users (id) ON DELETE SET NULL,
  driver_id UUID REFERENCES auth.users (id) ON DELETE CASCADE,
  message TEXT NOT NULL CHECK (char_length(trim(message)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ
);

COMMENT ON TABLE public.admin_driver_messages IS
  'Pesan awareness admin → petugas. driver_id NULL = broadcast semua collector.';
COMMENT ON COLUMN public.admin_driver_messages.driver_id IS
  'NULL = broadcast ke semua petugas; UUID = satu petugas.';

CREATE INDEX IF NOT EXISTS admin_driver_messages_created_idx
  ON public.admin_driver_messages (created_at DESC);

CREATE INDEX IF NOT EXISTS admin_driver_messages_driver_idx
  ON public.admin_driver_messages (driver_id, created_at DESC);

ALTER TABLE public.admin_driver_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin full access awareness" ON public.admin_driver_messages;
DROP POLICY IF EXISTS "Collector read own or broadcast" ON public.admin_driver_messages;
DROP POLICY IF EXISTS "Collector mark read awareness" ON public.admin_driver_messages;

-- Admin: full CRUD
CREATE POLICY "Admin full access awareness"
ON public.admin_driver_messages
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'admin'
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'admin'
  )
);

-- Collector: baca broadcast (driver_id IS NULL) atau pesan untuk dirinya
CREATE POLICY "Collector read own or broadcast"
ON public.admin_driver_messages
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'collector'
  )
  AND (driver_id IS NULL OR driver_id = auth.uid())
);

-- Collector: tandai sudah dibaca
CREATE POLICY "Collector mark read awareness"
ON public.admin_driver_messages
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'collector'
  )
  AND (driver_id IS NULL OR driver_id = auth.uid())
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.role = 'collector'
  )
  AND (driver_id IS NULL OR driver_id = auth.uid())
);
