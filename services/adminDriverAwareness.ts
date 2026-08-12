import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export type AwarenessMessage = {
  id: string;
  admin_id: string | null;
  driver_id: string | null;
  message: string;
  created_at: string;
  read_at: string | null;
};

/** Admin → petugas. driverId null = broadcast semua collector. */
export async function sendAwarenessMessage(params: {
  adminId: string;
  message: string;
  driverId?: string | null;
}): Promise<void> {
  if (!isSupabaseConfigured) throw new Error('Supabase belum dikonfigurasi');
  const text = params.message.trim();
  if (!text) throw new Error('Pesan kosong');

  const { error } = await supabase.from('admin_driver_messages').insert({
    admin_id: params.adminId,
    driver_id: params.driverId ?? null,
    message: text,
  } as never);

  if (error) throw error;
}

export async function fetchAwarenessForAdmin(limit = 40): Promise<AwarenessMessage[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('admin_driver_messages')
    .select('id, admin_id, driver_id, message, created_at, read_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data as AwarenessMessage[]) ?? [];
}

export async function fetchAwarenessForDriver(
  driverId: string,
  limit = 20
): Promise<AwarenessMessage[]> {
  if (!isSupabaseConfigured || !driverId) return [];
  const { data, error } = await supabase
    .from('admin_driver_messages')
    .select('id, admin_id, driver_id, message, created_at, read_at')
    .or(`driver_id.is.null,driver_id.eq.${driverId}`)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data as AwarenessMessage[]) ?? [];
}

export async function markAwarenessRead(messageId: string): Promise<void> {
  if (!isSupabaseConfigured) return;
  await supabase
    .from('admin_driver_messages')
    .update({ read_at: new Date().toISOString() } as never)
    .eq('id', messageId)
    .is('read_at', null);
}
