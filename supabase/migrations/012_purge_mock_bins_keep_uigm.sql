-- Hapus / nonaktifkan SEMUA tong mock — sisakan 1 tong IoT real: bin-uigm-01
-- Jalankan di Supabase SQL Editor (sekali).

-- 1) Pastikan tong IoT production ada & aktif
INSERT INTO public.smart_bins (
  id, name, address, latitude, longitude, type,
  fill_level, capacity, battery_level, temperature, status
) VALUES (
  'bin-uigm-01',
  'UIGM Gerbang Utama',
  'Universitas Indo Global Mandiri (UIGM), Palembang',
  -2.962914,
  104.740876,
  'public',
  0,
  120,
  95,
  31.0,
  'active'
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  address = EXCLUDED.address,
  latitude = EXCLUDED.latitude,
  longitude = EXCLUDED.longitude,
  status = 'active',
  last_updated = NOW();

-- 2) Nonaktifkan SEMUA tong lain (mock seed bin-igm-*, bin-001, dll.)
UPDATE public.smart_bins
SET
  status = 'maintenance',
  last_updated = NOW()
WHERE id <> 'bin-uigm-01';

-- 3) Opsional keras: hapus baris mock yang tidak punya FK aktif
-- (aman jika tidak terikat tasks/pickups; kalau error FK, abaikan — sudah maintenance)
DELETE FROM public.smart_bins
WHERE id <> 'bin-uigm-01'
  AND id LIKE 'bin-igm-%';

DELETE FROM public.smart_bins
WHERE id <> 'bin-uigm-01'
  AND id ~ '^bin-[0-9]+$';
