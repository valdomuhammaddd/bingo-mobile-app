import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Image,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ShieldCheck,
  LogOut,
  MessageSquare,
  Radio,
  Trash2,
  Image as ImageIcon,
  KeyRound,
  Send,
  ChevronDown,
  ChevronUp,
  MailCheck,
  Users,
  Megaphone,
} from 'lucide-react-native';
import { ConfirmModal, NoticeBanner } from '@/components';
import { OsmMap } from '@/components/OsmMap';
import { useAuthStore } from '@/stores/authStore';
import { useBinStore } from '@/stores/binStore';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { UNIVERSITAS_IGM } from '@/constants/palembangLocations';
import {
  fetchAwarenessForAdmin,
  sendAwarenessMessage,
  type AwarenessMessage,
} from '@/services/adminDriverAwareness';

type ComplaintRow = {
  id: string;
  user_name: string | null;
  description: string;
  status: string;
  created_at: string;
  photo_url: string | null;
  admin_reply: string | null;
};

type DriverPin = {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
  updatedAt: string | null;
  online: boolean;
};

/** Petugas dianggap online jika GPS ping < 3 menit */
const ONLINE_MS = 3 * 60 * 1000;

const C = {
  bg: '#f8f9fa',
  primary: '#001f11',
  forest: '#0d3b2e',
  mint: '#2ECC71',
  muted: '#717972',
  card: '#ffffff',
  border: 'rgba(25,28,29,0.1)',
  danger: '#ba1a1a',
  driver: '#2563EB',
  warn: '#F59E0B',
};

/**
 * Admin — monitoring tong nyata (useBinStore / Supabase) + pengaduan nyata.
 * Tidak ada MOCK_BINS / mock complaints.
 */
export default function AdminDashboardScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  const bins = useBinStore((s) => s.bins);
  const binsLoading = useBinStore((s) => s.isLoading);
  const fetchBins = useBinStore((s) => s.fetchBins);
  const subscribeToBins = useBinStore((s) => s.subscribeToBins);
  const isSubscribed = useBinStore((s) => s.isSubscribed);

  const [tab, setTab] = useState<
    'monitoring' | 'sopir' | 'complaints' | 'account'
  >('monitoring');
  const [complaints, setComplaints] = useState<ComplaintRow[]>([]);
  const [drivers, setDrivers] = useState<DriverPin[]>([]);
  const [awareness, setAwareness] = useState<AwarenessMessage[]>([]);
  const [awarenessDraft, setAwarenessDraft] = useState('');
  const [awarenessTarget, setAwarenessTarget] = useState<string | 'all'>('all');
  const [awarenessBusy, setAwarenessBusy] = useState(false);
  const [loadingComplaints, setLoadingComplaints] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});
  // Reset PIN / password
  const [resetEmail, setResetEmail] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetOk, setResetOk] = useState<string | null>(null);

  const loadComplaints = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setComplaints([]);
      return;
    }
    setLoadingComplaints(true);
    try {
      const { data, error } = await supabase
        .from('complaints')
        .select(
          'id, user_name, description, status, created_at, photo_url, admin_reply'
        )
        .order('created_at', { ascending: false });
      if (error) throw error;
      setComplaints((data as ComplaintRow[]) ?? []);
    } catch (e) {
      setNotice(
        e instanceof Error ? e.message : 'Gagal memuat pengaduan (cek RLS admin)'
      );
    } finally {
      setLoadingComplaints(false);
    }
  }, []);

  const loadDrivers = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setDrivers([]);
      return;
    }
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, name, lat, lng, role, updated_at')
        .eq('role', 'collector');
      if (error) throw error;
      const now = Date.now();
      const pins: DriverPin[] = (data ?? []).map((d) => {
        const updatedAt = d.updated_at ?? null;
        const age = updatedAt ? now - new Date(updatedAt).getTime() : Infinity;
        return {
          id: d.id,
          name: d.name || 'Petugas',
          lat: d.lat != null ? Number(d.lat) : null,
          lng: d.lng != null ? Number(d.lng) : null,
          updatedAt,
          online: age < ONLINE_MS,
        };
      });
      setDrivers(pins);
    } catch (e) {
      console.warn('[Admin] loadDrivers', e);
    }
  }, []);

  const loadAwareness = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setAwareness([]);
      return;
    }
    try {
      setAwareness(await fetchAwarenessForAdmin());
    } catch (e) {
      console.warn('[Admin] loadAwareness', e);
    }
  }, []);

  useEffect(() => {
    void fetchBins();
    subscribeToBins();
    void loadComplaints();
    void loadDrivers();
    void loadAwareness();
  }, [fetchBins, subscribeToBins, loadComplaints, loadDrivers, loadAwareness]);

  // Soft refresh driver pins while admin keeps monitoring/sopir tab open
  useEffect(() => {
    if (tab !== 'monitoring' && tab !== 'sopir') return;
    const id = setInterval(() => {
      void loadDrivers();
      void loadAwareness();
    }, 30_000);
    return () => clearInterval(id);
  }, [tab, loadDrivers, loadAwareness]);

  const critical = bins.filter((b) => b.fillLevel >= 90);
  const onlineDrivers = drivers.filter((d) => d.online);
  const sortedBins = bins.slice().sort((a, b) => b.fillLevel - a.fillLevel);
  const mapDrivers = drivers.filter(
    (d): d is DriverPin & { lat: number; lng: number } =>
      d.lat != null && d.lng != null
  );

  const mapCenter = sortedBins[0]
    ? {
        latitude: sortedBins[0].location.latitude,
        longitude: sortedBins[0].location.longitude,
      }
    : mapDrivers[0]
      ? { latitude: mapDrivers[0].lat, longitude: mapDrivers[0].lng }
      : {
          latitude: UNIVERSITAS_IGM.latitude,
          longitude: UNIVERSITAS_IGM.longitude,
        };

  const markers = [
    ...sortedBins.map((b) => ({
      id: `bin-${b.id}`,
      latitude: b.location.latitude,
      longitude: b.location.longitude,
      title: `Tong · ${b.name} · ${b.fillLevel}%`,
      color: b.fillLevel >= 90 ? '#ba1a1a' : b.fillLevel >= 70 ? '#F59E0B' : '#2ECC71',
    })),
    ...mapDrivers.map((d) => ({
      id: `driver-${d.id}`,
      latitude: d.lat,
      longitude: d.lng,
      title: `Petugas · ${d.name}${d.online ? ' · ONLINE' : ''}`,
      color: d.online ? C.driver : C.muted,
    })),
  ];

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        fetchBins(),
        loadComplaints(),
        loadDrivers(),
        loadAwareness(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const sendAwareness = async () => {
    if (!user?.id) {
      setNotice('Sesi admin tidak valid.');
      return;
    }
    const text = awarenessDraft.trim();
    if (!text) {
      setNotice('Tulis pesan awareness untuk petugas.');
      return;
    }
    setAwarenessBusy(true);
    try {
      await sendAwarenessMessage({
        adminId: user.id,
        message: text,
        driverId: awarenessTarget === 'all' ? null : awarenessTarget,
      });
      setAwarenessDraft('');
      setNotice('Pesan awareness terkirim ke petugas.');
      await loadAwareness();
    } catch (e) {
      setNotice(
        e instanceof Error
          ? e.message
          : 'Gagal kirim awareness (jalankan migrasi 011 di Supabase)'
      );
    } finally {
      setAwarenessBusy(false);
    }
  };

  const replyAndResolve = async (id: string) => {
    const reply = (replyDraft[id] ?? '').trim();
    if (!reply) {
      setNotice('Tulis balasan untuk warga terlebih dahulu.');
      return;
    }
    setResolvingId(id);
    try {
      const { error } = await supabase
        .from('complaints')
        .update({
          admin_reply: reply,
          status: 'resolved',
          resolved_at: new Date().toISOString(),
        } as never)
        .eq('id', id);
      if (error) throw error;
      setComplaints((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, status: 'resolved', admin_reply: reply } : c
        )
      );
      setExpandedId(null);
      setNotice('Balasan terkirim & pengaduan ditandai selesai.');
    } catch (e) {
      setNotice(
        e instanceof Error
          ? e.message
          : 'Gagal update pengaduan (jalankan migrasi 009 admin_reply?)'
      );
    } finally {
      setResolvingId(null);
    }
  };

  const sendPasswordReset = async () => {
    const email = resetEmail.trim().toLowerCase();
    setResetOk(null);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setNotice('Masukkan email yang valid.');
      return;
    }
    setResetBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email);
      if (error) throw error;
      setResetOk(`Tautan reset password telah dikirim ke ${email}.`);
      setResetEmail('');
    } catch (e) {
      setNotice(
        e instanceof Error ? e.message : 'Gagal mengirim tautan reset password'
      );
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.flex1}>
          <View style={styles.brandRow}>
            <ShieldCheck size={22} color={C.mint} />
            <Text style={styles.title}>Admin BinGo!</Text>
          </View>
          <Text style={styles.sub}>
            {user?.name || 'Admin'} · {isSubscribed ? 'Realtime ON' : 'Realtime…'} · data live
          </Text>
        </View>
        <TouchableOpacity
          style={styles.logoutBtn}
          onPress={() => setConfirmLogout(true)}
        >
          <LogOut size={18} color={C.danger} />
        </TouchableOpacity>
      </View>

      <View style={styles.tabs}>
        <TouchableOpacity
          style={[styles.tab, tab === 'monitoring' && styles.tabActive]}
          onPress={() => setTab('monitoring')}
        >
          <Radio size={16} color={tab === 'monitoring' ? '#fff' : C.muted} />
          <Text style={[styles.tabText, tab === 'monitoring' && styles.tabTextActive]}>
            IoT
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, tab === 'sopir' && styles.tabActive]}
          onPress={() => setTab('sopir')}
        >
          <Megaphone size={16} color={tab === 'sopir' ? '#fff' : C.muted} />
          <Text style={[styles.tabText, tab === 'sopir' && styles.tabTextActive]}>
            Sopir
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, tab === 'complaints' && styles.tabActive]}
          onPress={() => setTab('complaints')}
        >
          <MessageSquare
            size={16}
            color={tab === 'complaints' ? '#fff' : C.muted}
          />
          <Text style={[styles.tabText, tab === 'complaints' && styles.tabTextActive]}>
            Aduan
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, tab === 'account' && styles.tabActive]}
          onPress={() => setTab('account')}
        >
          <KeyRound size={16} color={tab === 'account' ? '#fff' : C.muted} />
          <Text style={[styles.tabText, tab === 'account' && styles.tabTextActive]}>
            Akun
          </Text>
        </TouchableOpacity>
      </View>

      {notice ? (
        <View style={styles.padH}>
          <NoticeBanner
            visible
            message={notice}
            onDismiss={() => setNotice(null)}
          />
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.pad}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {tab === 'monitoring' ? (
          <>
            <View style={styles.statsRow}>
              <View style={styles.statCard}>
                <Text style={styles.statNum}>{bins.length}</Text>
                <Text style={styles.statLabel}>Tong UIGM</Text>
              </View>
              <View style={[styles.statCard, critical.length ? styles.statWarn : null]}>
                <Text style={styles.statNum}>{critical.length}</Text>
                <Text style={styles.statLabel}>Penuh ≥90%</Text>
              </View>
              <View style={styles.statCard}>
                <Text style={styles.statNum}>{onlineDrivers.length}</Text>
                <Text style={styles.statLabel}>Sopir online</Text>
              </View>
            </View>

            {critical.length > 0 ? (
              <View style={styles.alertBox}>
                <Trash2 size={18} color="#fff" />
                <View style={styles.flex1}>
                  <Text style={styles.alertTitle}>Awareness: tong penuh</Text>
                  <Text style={styles.alertBody}>
                    {critical
                      .map((b) => `${b.name} ${b.fillLevel}%`)
                      .join(' · ')}
                    . Kirim perintah ke petugas di tab Sopir.
                  </Text>
                </View>
              </View>
            ) : null}

            <Text style={styles.section}>
              Peta UIGM (hijau=tong · biru=sopir online)
            </Text>
            <OsmMap
              height={280}
              markers={markers}
              center={mapCenter}
              zoom={16}
            />

            <Text style={[styles.section, { marginTop: 16 }]}>
              Sopir online / offline
            </Text>
            {drivers.length === 0 ? (
              <Text style={styles.mutedCenter}>Belum ada akun petugas.</Text>
            ) : (
              drivers.map((d) => (
                <View key={d.id} style={styles.binRow}>
                  <Users size={18} color={d.online ? C.driver : C.muted} />
                  <View style={styles.flex1}>
                    <Text style={styles.binName}>{d.name}</Text>
                    <Text style={styles.muted}>
                      {d.online
                        ? 'ONLINE · GPS aktif'
                        : 'OFFLINE · belum ping GPS'}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.dot,
                      { backgroundColor: d.online ? C.mint : C.muted },
                    ]}
                  />
                </View>
              ))
            )}

            <Text style={[styles.section, { marginTop: 16 }]}>
              Isi tong UIGM
            </Text>
            {binsLoading && bins.length === 0 ? (
              <ActivityIndicator color={C.mint} style={{ marginVertical: 24 }} />
            ) : bins.length === 0 ? (
              <View style={styles.empty}>
                <Trash2 size={36} color={C.muted} />
                <Text style={styles.emptyTitle}>Tidak ada tong UIGM</Text>
                <Text style={styles.mutedCenter}>
                  Jalankan migrasi 010 di Supabase (bin-uigm-01).
                </Text>
              </View>
            ) : (
              sortedBins.map((b) => (
                <View key={b.id} style={styles.binRow}>
                  <Trash2
                    size={18}
                    color={b.fillLevel >= 90 ? C.danger : C.forest}
                  />
                  <View style={styles.flex1}>
                    <Text style={styles.binName}>{b.name}</Text>
                    <Text style={styles.muted} numberOfLines={2}>
                      {b.address || b.location.address || b.id}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.fill,
                      { color: b.fillLevel >= 90 ? C.danger : C.forest },
                    ]}
                  >
                    {b.fillLevel}%
                  </Text>
                </View>
              ))
            )}
          </>
        ) : tab === 'sopir' ? (
          <>
            <View style={styles.card}>
              <View style={styles.brandRow}>
                <Megaphone size={20} color={C.forest} />
                <Text style={styles.cardTitle}>Awareness ke petugas</Text>
              </View>
              <Text style={[styles.body, { marginTop: 8 }]}>
                Komunikasi admin ↔ sopir (broadcast atau 1 petugas). Contoh: “Tong
                UIGM penuh, segera ambil.”
              </Text>

              {critical.length > 0 ? (
                <Text style={[styles.muted, { marginTop: 8 }]}>
                  Status penuh sekarang:{' '}
                  {critical.map((b) => `${b.name} ${b.fillLevel}%`).join(', ')}
                </Text>
              ) : null}

              <Text style={styles.replyLabel}>TUJUAN</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <TouchableOpacity
                  style={[
                    styles.chip,
                    awarenessTarget === 'all' && styles.chipActive,
                  ]}
                  onPress={() => setAwarenessTarget('all')}
                >
                  <Text
                    style={[
                      styles.chipText,
                      awarenessTarget === 'all' && styles.chipTextActive,
                    ]}
                  >
                    Semua sopir
                  </Text>
                </TouchableOpacity>
                {drivers.map((d) => (
                  <TouchableOpacity
                    key={d.id}
                    style={[
                      styles.chip,
                      awarenessTarget === d.id && styles.chipActive,
                    ]}
                    onPress={() => setAwarenessTarget(d.id)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        awarenessTarget === d.id && styles.chipTextActive,
                      ]}
                    >
                      {d.name}
                      {d.online ? ' · on' : ''}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={styles.replyLabel}>PESAN</Text>
              <TextInput
                style={styles.replyInput}
                placeholder="Tulis perintah / awareness…"
                placeholderTextColor={C.muted}
                multiline
                value={awarenessDraft}
                onChangeText={setAwarenessDraft}
              />
              <TouchableOpacity
                style={styles.resolveBtn}
                disabled={awarenessBusy}
                onPress={() => void sendAwareness()}
              >
                {awarenessBusy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <View style={styles.btnRow}>
                    <Send size={16} color="#fff" />
                    <Text style={styles.resolveText}>Kirim ke petugas</Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>

            <Text style={[styles.section, { marginTop: 8 }]}>Riwayat pesan</Text>
            {awareness.length === 0 ? (
              <Text style={styles.mutedCenter}>
                Belum ada pesan. Jalankan migrasi 011 jika kirim gagal.
              </Text>
            ) : (
              awareness.map((m) => (
                <View key={m.id} style={styles.binRow}>
                  <MessageSquare size={16} color={C.forest} />
                  <View style={styles.flex1}>
                    <Text style={styles.binName}>{m.message}</Text>
                    <Text style={styles.muted}>
                      {m.driver_id
                        ? `Ke 1 petugas · ${new Date(m.created_at).toLocaleString('id-ID')}`
                        : `Broadcast · ${new Date(m.created_at).toLocaleString('id-ID')}`}
                    </Text>
                  </View>
                </View>
              ))
            )}
          </>
        ) : tab === 'complaints' ? (
          loadingComplaints && complaints.length === 0 ? (
            <ActivityIndicator color={C.mint} style={{ marginTop: 40 }} />
          ) : complaints.length === 0 ? (
            <View style={styles.empty}>
              <MessageSquare size={36} color={C.muted} />
              <Text style={styles.emptyTitle}>Tidak ada pengaduan</Text>
              <Text style={styles.mutedCenter}>
                Pengaduan warga (deskripsi + foto) dari app akan muncul di sini.
              </Text>
            </View>
          ) : (
            complaints.map((c) => {
              const expanded = expandedId === c.id;
              return (
                <View key={c.id} style={styles.card}>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => setExpandedId(expanded ? null : c.id)}
                  >
                    <View style={styles.cardHeadRow}>
                      <Text
                        style={[
                          styles.badge,
                          c.status === 'resolved'
                            ? styles.badgeDone
                            : styles.badgeOpen,
                        ]}
                      >
                        {c.status.toUpperCase()}
                      </Text>
                      {expanded ? (
                        <ChevronUp size={18} color={C.muted} />
                      ) : (
                        <ChevronDown size={18} color={C.muted} />
                      )}
                    </View>
                    <Text style={styles.cardTitle}>{c.user_name || 'Warga'}</Text>
                    <Text style={styles.cardMeta}>
                      {new Date(c.created_at).toLocaleString('id-ID')}
                    </Text>
                    <Text
                      style={styles.body}
                      numberOfLines={expanded ? undefined : 2}
                    >
                      {c.description}
                    </Text>
                  </TouchableOpacity>

                  {expanded ? (
                    <>
                      {c.photo_url ? (
                        <View style={styles.photoWrap}>
                          <Image
                            source={{ uri: c.photo_url }}
                            style={styles.photo}
                            resizeMode="cover"
                          />
                        </View>
                      ) : (
                        <View style={styles.photoMissing}>
                          <ImageIcon size={20} color={C.muted} />
                          <Text style={styles.muted}>Tidak ada foto bukti</Text>
                        </View>
                      )}

                      {c.admin_reply ? (
                        <View style={styles.replyShown}>
                          <Text style={styles.replyShownLabel}>
                            Balasan Admin
                          </Text>
                          <Text style={styles.replyShownText}>
                            {c.admin_reply}
                          </Text>
                        </View>
                      ) : null}

                      {c.status !== 'resolved' ? (
                        <>
                          <Text style={styles.replyLabel}>BALASAN ADMIN</Text>
                          <TextInput
                            style={styles.replyInput}
                            placeholder="Tulis balasan untuk warga…"
                            placeholderTextColor={C.muted}
                            multiline
                            value={replyDraft[c.id] ?? ''}
                            onChangeText={(txt) =>
                              setReplyDraft((prev) => ({
                                ...prev,
                                [c.id]: txt,
                              }))
                            }
                          />
                          <TouchableOpacity
                            style={styles.resolveBtn}
                            disabled={resolvingId === c.id}
                            onPress={() => replyAndResolve(c.id)}
                          >
                            {resolvingId === c.id ? (
                              <ActivityIndicator color="#fff" />
                            ) : (
                              <View style={styles.btnRow}>
                                <Send size={16} color="#fff" />
                                <Text style={styles.resolveText}>
                                  Kirim Balasan & Selesaikan
                                </Text>
                              </View>
                            )}
                          </TouchableOpacity>
                        </>
                      ) : null}
                    </>
                  ) : null}
                </View>
              );
            })
          )
        ) : (
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View style={styles.card}>
              <View style={styles.brandRow}>
                <KeyRound size={20} color={C.forest} />
                <Text style={styles.cardTitle}>Reset PIN / Password</Text>
              </View>
              <Text style={[styles.body, { marginTop: 8 }]}>
                Masukkan email pengguna, lalu kirim tautan reset password. Warga /
                petugas akan menerima email untuk membuat password baru.
              </Text>

              <Text style={styles.replyLabel}>EMAIL PENGGUNA</Text>
              <TextInput
                style={styles.replyInput}
                placeholder="cth: petugas@bingo.palembang"
                placeholderTextColor={C.muted}
                autoCapitalize="none"
                keyboardType="email-address"
                value={resetEmail}
                onChangeText={setResetEmail}
              />

              {resetOk ? (
                <View style={styles.resetOkBox}>
                  <MailCheck size={18} color={C.forest} />
                  <Text style={styles.resetOkText}>{resetOk}</Text>
                </View>
              ) : null}

              <TouchableOpacity
                style={styles.resolveBtn}
                disabled={resetBusy}
                onPress={sendPasswordReset}
              >
                {resetBusy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <View style={styles.btnRow}>
                    <Send size={16} color="#fff" />
                    <Text style={styles.resolveText}>
                      Kirim Tautan Reset Password
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        )}
      </ScrollView>

      <ConfirmModal
        visible={confirmLogout}
        title="Logout admin?"
        message="Anda akan keluar dari panel admin."
        confirmLabel="Logout"
        destructive
        onConfirm={async () => {
          setConfirmLogout(false);
          await logout();
          router.replace('/(auth)/login');
        }}
        onCancel={() => setConfirmLogout(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  flex1: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 22, fontWeight: '700', color: C.primary },
  sub: { marginTop: 4, fontSize: 12, color: C.muted },
  logoutBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabs: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#EEF2F0',
  },
  tabActive: { backgroundColor: C.forest },
  tabText: { fontWeight: '700', color: C.muted, fontSize: 11 },
  tabTextActive: { color: '#fff' },
  padH: { paddingHorizontal: 16 },
  pad: { padding: 16, paddingBottom: 40 },
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  statCard: {
    flex: 1,
    backgroundColor: C.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  statWarn: { backgroundColor: '#FEF3C7' },
  statNum: { fontSize: 24, fontWeight: '800', color: C.primary },
  statLabel: { fontSize: 12, color: C.muted, marginTop: 2 },
  section: {
    fontSize: 14,
    fontWeight: '700',
    color: C.primary,
    marginBottom: 8,
  },
  binRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: C.card,
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  binName: { fontWeight: '600', color: C.primary },
  fill: { fontWeight: '800', fontSize: 16 },
  muted: { fontSize: 13, color: C.muted, lineHeight: 18 },
  mutedCenter: {
    fontSize: 13,
    color: C.muted,
    lineHeight: 18,
    textAlign: 'center',
  },
  empty: { alignItems: 'center', padding: 40, gap: 8 },
  emptyTitle: { fontSize: 17, fontWeight: '600', color: C.primary },
  card: {
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  badge: {
    alignSelf: 'flex-start',
    overflow: 'hidden',
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 8,
  },
  badgeOpen: { backgroundColor: '#FEE2E2', color: C.danger },
  badgeDone: { backgroundColor: '#D1FAE5', color: C.forest },
  cardTitle: { fontWeight: '700', color: C.primary, fontSize: 16 },
  cardMeta: { fontSize: 12, color: C.muted, marginTop: 2, marginBottom: 8 },
  body: { fontSize: 14, color: C.muted, lineHeight: 20, marginBottom: 10 },
  photoWrap: {
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 4,
    backgroundColor: '#EEF2F0',
  },
  photo: { width: '100%', height: 200 },
  photoMissing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#F3F4F6',
    marginBottom: 4,
  },
  resolveBtn: {
    marginTop: 12,
    backgroundColor: C.forest,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  resolveText: { color: '#fff', fontWeight: '700' },
  cardHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  btnRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  replyLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    color: C.muted,
    marginTop: 14,
    marginBottom: 6,
  },
  replyInput: {
    minHeight: 72,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    backgroundColor: '#F8FAF9',
    padding: 12,
    fontSize: 14,
    color: C.primary,
    textAlignVertical: 'top',
  },
  replyShown: {
    marginTop: 12,
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(16,185,129,0.35)',
  },
  replyShownLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: C.forest,
    marginBottom: 4,
  },
  replyShownText: { fontSize: 14, color: C.primary, lineHeight: 20 },
  resetOkBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(16,185,129,0.35)',
  },
  resetOkText: { flex: 1, fontSize: 13, color: C.forest, lineHeight: 18 },
  alertBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: C.danger,
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
  },
  alertTitle: { color: '#fff', fontWeight: '800', fontSize: 14 },
  alertBody: { color: 'rgba(255,255,255,0.92)', fontSize: 12, marginTop: 2, lineHeight: 17 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#EEF2F0',
    marginRight: 8,
    marginBottom: 8,
  },
  chipActive: { backgroundColor: C.forest },
  chipText: { fontSize: 12, fontWeight: '700', color: C.muted },
  chipTextActive: { color: '#fff' },
});
