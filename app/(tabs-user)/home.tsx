import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  StyleSheet,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  Bell,
  Award,
  ArrowUpRight,
  Leaf,
  Truck,
  Recycle,
  CheckCircle2,
  Trash2,
  Radio,
  Activity,
  AlertTriangle,
} from 'lucide-react-native';
import { MotiView } from 'moti';
import { useAuthStore } from '@/stores/authStore';
import { useTaskStore } from '@/stores/taskStore';
import { useBinStore } from '@/stores/binStore';
import { useThemeStore, getThemeColors } from '@/stores/themeStore';
import { useLanguageStore } from '@/stores/languageStore';
import RequestPickupModal from './RequestPickupModal';

const MAX_PAYLOAD_CM = 40;

function heightFromFill(fillLevel: number): number {
  return Math.round((Math.max(0, Math.min(100, fillLevel)) / 100) * MAX_PAYLOAD_CM);
}

function heightCategory(heightCm: number): {
  label: string;
  color: string;
  bg: string;
} {
  if (heightCm <= 10) {
    return { label: 'Kategori Aman', color: '#059669', bg: 'rgba(46,204,113,0.15)' };
  }
  if (heightCm <= 25) {
    return { label: 'Kategori Sedang', color: '#D97706', bg: 'rgba(245,158,11,0.18)' };
  }
  if (heightCm <= 35) {
    return { label: 'Kategori Tinggi', color: '#EA580C', bg: 'rgba(234,88,12,0.15)' };
  }
  return { label: 'Kategori Penuh', color: '#DC2626', bg: 'rgba(186,26,26,0.15)' };
}

function timeAgo(date: Date): string {
  const ms = Date.now() - new Date(date).getTime();
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return 'BARU';
  if (h < 24) return `${h}J LALU`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'KEMARIN' : `${d}H LALU`;
}

function wasteLabel(type: string): string {
  const map: Record<string, string> = {
    organic: 'Organik',
    recyclable: 'Daur ulang',
    hazardous: 'B3',
    general: 'Umum',
  };
  return map[type] || type;
}

/** Citizen Home — theme-aware + i18n */
export default function UserHomeScreen() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const pickupRequests = useTaskStore((s) => s.pickupRequests);
  const theme = useThemeStore((s) => s.theme);
  const c = getThemeColors(theme);
  const t = useLanguageStore((s) => s.t);

  const [showPickupModal, setShowPickupModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const bins = useBinStore((s) => s.bins);
  const fetchBins = useBinStore((s) => s.fetchBins);
  const subscribeToBins = useBinStore((s) => s.subscribeToBins);
  const binsLive = useBinStore((s) => s.isSubscribed);

  useEffect(() => {
    void fetchBins();
    subscribeToBins();
  }, [fetchBins, subscribeToBins]);

  const monitoredBins = useMemo(() => {
    // Thesis: hanya 1 tong IoT real
    return bins.slice(0, 1);
  }, [bins]);

  const criticalBin = useMemo(
    () => bins.find((b) => b.fillLevel >= 90) ?? null,
    [bins]
  );

  const ecoPoints = user?.bingoPoints ?? 0;
  const nextTierPts = Math.max(0, 1000 - (ecoPoints % 1000));
  const progressPct = Math.min(100, Math.max(8, (ecoPoints % 1000) / 10));
  const hour = new Date().getHours();
  const hello =
    hour < 11 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';

  const activeOrders = useMemo(
    () =>
      pickupRequests.filter((r) =>
        ['pending', 'assigned', 'in-progress'].includes(r.status)
      ),
    [pickupRequests]
  );

  const co2SavedKg = useMemo(() => {
    const completed = pickupRequests.filter((r) => r.status === 'completed');
    const fromWeight = completed.reduce(
      (sum, r) => sum + (r.estimatedWeight || 0) * 0.5,
      0
    );
    if (fromWeight <= 0 && ecoPoints > 0) return +(ecoPoints * 0.01).toFixed(1);
    return +fromWeight.toFixed(1);
  }, [pickupRequests, ecoPoints]);

  const milestones = useMemo(
    () =>
      [...pickupRequests]
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        )
        .slice(0, 4),
    [pickupRequests]
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        useTaskStore.getState().fetchMyPickupRequests(),
        fetchBins(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  const cardBg = theme === 'dark' ? c.surface : '#ffffff';
  const cardBorder = c.border;
  const muted = c.textMuted;
  const text = c.text;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top']}>
      <View
        style={[
          styles.topBar,
          { backgroundColor: c.bg, borderBottomColor: `${muted}33` },
        ]}
      >
        <View style={styles.flex1}>
          <Text style={[styles.greeting, { color: muted }]}>
            {hello}, {t('citizen')}
          </Text>
          <Text style={[styles.name, { color: text }]} numberOfLines={1}>
            {user?.name || 'Warga'}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.bellWrap}
          activeOpacity={0.7}
          onPress={() => router.push('/(tabs-user)/history')}
        >
          <Bell size={22} color={text} strokeWidth={1.75} />
          {activeOrders.length > 0 ? <View style={styles.mintDot} /> : null}
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#2ECC71"
          />
        }
      >
        {criticalBin ? (
          <MotiView
            from={{ opacity: 0.6 }}
            animate={{ opacity: 1 }}
            transition={{
              type: 'timing',
              duration: 700,
              loop: true,
              repeatReverse: true,
            }}
            style={styles.criticalBanner}
          >
            <AlertTriangle size={22} color="#fff" />
            <View style={styles.flex1}>
              <Text style={styles.criticalTitle}>Penuh!</Text>
              <Text style={styles.criticalBody}>
                Sistem otomatis memanggil petugas.
              </Text>
            </View>
          </MotiView>
        ) : null}

        <View style={[styles.prestige, shadowStyle]}>
          <View style={styles.prestigeTop}>
            <View>
              <Text style={styles.prestigeLabel}>BINGO PRESTIGE POINTS</Text>
              <Text style={styles.prestigeValue}>
                {ecoPoints.toLocaleString('id-ID')} PTS
              </Text>
            </View>
            <View style={styles.prestigeIcon}>
              <Award size={22} color="#2ECC71" />
            </View>
          </View>
          <View style={styles.progressMeta}>
            <Text style={styles.progressLeft}>
              {ecoPoints >= 2000 ? 'Elite Contributor' : 'Eco Contributor'}
            </Text>
            <Text style={styles.progressRight}>
              {nextTierPts} pts to Master
            </Text>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
          </View>
        </View>

        <View
          style={[
            styles.iotCard,
            { backgroundColor: cardBg, borderColor: cardBorder },
            shadowStyle,
          ]}
        >
          <View style={styles.iotHead}>
            <View style={styles.iotHeadLeft}>
              <View style={styles.iotPulse}>
                <Radio size={16} color="#2ECC71" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.iotKicker, { color: muted }]}>
                  LIVE MONITORING IOT
                </Text>
                <Text style={[styles.iotTitle, { color: text }]}>
                  Status Tempat Sampah IGM
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.liveChip,
                {
                  backgroundColor: binsLive
                    ? 'rgba(46,204,113,0.18)'
                    : `${muted}22`,
                },
              ]}
            >
              <Activity size={12} color={binsLive ? '#059669' : muted} />
              <Text
                style={[
                  styles.liveChipText,
                  { color: binsLive ? '#059669' : muted },
                ]}
              >
                {binsLive ? 'LIVE' : 'SYNC'}
              </Text>
            </View>
          </View>

          {monitoredBins.length === 0 ? (
            <Text style={[styles.iotEmpty, { color: muted }]}>
              Belum ada tong UIGM terhubung. Jalankan migrasi 010 lalu tarik refresh.
            </Text>
          ) : (
            monitoredBins.map((bin) => {
              const heightCm = heightFromFill(bin.fillLevel);
              const cat = heightCategory(heightCm);
              const barPct = Math.min(100, (heightCm / MAX_PAYLOAD_CM) * 100);
              return (
                <View key={bin.id} style={styles.iotRow}>
                  <View style={styles.iotRowTop}>
                    <Text
                      style={[styles.iotBinName, { color: text }]}
                      numberOfLines={1}
                    >
                      {bin.name}
                    </Text>
                    <View style={[styles.catChip, { backgroundColor: cat.bg }]}>
                      <Text style={[styles.catChipText, { color: cat.color }]}>
                        {cat.label}
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.iotHeight, { color: text }]}>
                    Tinggi Sampah:{' '}
                    <Text style={{ color: cat.color, fontWeight: '800' }}>
                      {heightCm} cm
                    </Text>
                    <Text style={{ color: muted, fontWeight: '500' }}>
                      {' '}
                      · {Math.round(bin.fillLevel)}%
                    </Text>
                  </Text>
                  <View
                    style={[styles.iotBarTrack, { backgroundColor: `${muted}22` }]}
                  >
                    <View
                      style={[
                        styles.iotBarFill,
                        { width: `${barPct}%`, backgroundColor: cat.color },
                      ]}
                    />
                  </View>
                </View>
              );
            })
          )}
        </View>

        <TouchableOpacity
          activeOpacity={0.92}
          onPress={() => setShowPickupModal(true)}
          style={styles.cta}
        >
          <View style={styles.ctaLeft}>
            <View style={styles.ctaIcon}>
              <Trash2 size={22} color="#fff" />
            </View>
            <Text style={styles.ctaTitle}>{t('requestPickup')}</Text>
          </View>
          <ArrowUpRight size={22} color="#fff" />
        </TouchableOpacity>

        <View style={styles.metricsRow}>
          <TouchableOpacity
            style={[
              styles.metricCard,
              { backgroundColor: cardBg, borderColor: cardBorder },
            ]}
            activeOpacity={0.85}
            onPress={() => router.push('/(tabs-user)/history')}
          >
            <View style={styles.metricHead}>
              <Truck size={20} color={muted} />
              <Text style={[styles.metricLabel, { color: muted }]}>
                {t('activeOrders').toUpperCase()}
              </Text>
            </View>
            <View style={styles.metricValueRow}>
              <Text style={[styles.metricValue, { color: text }]}>
                {activeOrders.length}
              </Text>
              <Text style={[styles.metricHint, { color: muted }]}>Pickup</Text>
            </View>
          </TouchableOpacity>

          <View
            style={[
              styles.metricCard,
              { backgroundColor: cardBg, borderColor: cardBorder },
            ]}
          >
            <View style={styles.metricHead}>
              <Leaf size={20} color={muted} />
              <Text style={[styles.metricLabel, { color: muted }]}>
                {t('co2Saved').toUpperCase()}
              </Text>
            </View>
            <View style={styles.metricValueRow}>
              <Text style={[styles.metricValue, { color: text }]}>
                {co2SavedKg}
              </Text>
              <Text style={[styles.metricHint, { color: muted }]}>Kg</Text>
            </View>
          </View>
        </View>

        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { color: text }]}>
            RECENT MILESTONES
          </Text>
          <TouchableOpacity onPress={() => router.push('/(tabs-user)/history')}>
            <Text style={styles.historyChipText}>History</Text>
          </TouchableOpacity>
        </View>

        <View
          style={[
            styles.feed,
            { borderColor: cardBorder, backgroundColor: `${cardBorder}22` },
          ]}
        >
          {milestones.length === 0 ? (
            <View style={[styles.feedEmpty, { backgroundColor: cardBg }]}>
              <Text style={[styles.feedEmptyText, { color: muted }]}>
                {t('requestPickup')} — mulai kumpulkan poin.
              </Text>
            </View>
          ) : (
            milestones.map((req, i) => {
              const pts =
                req.bingoPointsAwarded ??
                Math.round((req.estimatedWeight || 0) * 10);
              const done = req.status === 'completed';
              return (
                <View
                  key={req.id}
                  style={[
                    styles.feedRow,
                    { backgroundColor: cardBg },
                    i < milestones.length - 1 && {
                      borderBottomWidth: 1,
                      borderBottomColor: `${cardBorder}55`,
                    },
                  ]}
                >
                  <View style={[styles.feedIcon, { backgroundColor: c.mintSoft }]}>
                    {done ? (
                      <CheckCircle2 size={20} color={c.mint} />
                    ) : (
                      <Recycle size={20} color={c.mint} />
                    )}
                  </View>
                  <View style={styles.flex1}>
                    <Text
                      style={[styles.feedTitle, { color: text }]}
                      numberOfLines={1}
                    >
                      {done
                        ? `${wasteLabel(req.wasteType)} Recycled`
                        : `Pickup · ${wasteLabel(req.wasteType)}`}
                    </Text>
                    <Text
                      style={[styles.feedSub, { color: muted }]}
                      numberOfLines={1}
                    >
                      {req.estimatedWeight} cm
                      {done ? ` • +${pts} Pts` : ` • ${req.status}`}
                    </Text>
                  </View>
                  <Text style={[styles.feedTime, { color: muted }]}>
                    {timeAgo(req.createdAt)}
                  </Text>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>

      <RequestPickupModal
        visible={showPickupModal}
        onClose={() => setShowPickupModal(false)}
      />
    </SafeAreaView>
  );
}

const shadowStyle = Platform.select({
  ios: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
  },
  android: { elevation: 2 },
  default: {},
  web: {
    boxShadow: '0 4px 20px -2px rgba(0, 0, 0, 0.05)',
  } as object,
});

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  flex1: { flex: 1 },
  criticalBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#ba1a1a',
    borderRadius: 12,
    padding: 16,
  },
  criticalTitle: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 2,
  },
  criticalBody: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 12,
    lineHeight: 17,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    height: 64,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  greeting: { fontSize: 12, fontWeight: '500', lineHeight: 16 },
  name: {
    fontSize: 24,
    fontWeight: '600',
    letterSpacing: -0.3,
    lineHeight: 32,
  },
  bellWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mintDot: {
    position: 'absolute',
    top: 8,
    right: 9,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#2ECC71',
    borderWidth: 2,
    borderColor: '#f8f9fa',
  },
  scroll: {
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 40,
    gap: 24,
  },
  prestige: {
    backgroundColor: '#0a3622',
    borderRadius: 8,
    padding: 24,
    overflow: 'hidden',
  },
  prestigeTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 32,
  },
  prestigeLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 2,
    color: 'rgba(255,255,255,0.7)',
    marginBottom: 4,
  },
  prestigeValue: {
    fontSize: 30,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -0.5,
  },
  prestigeIcon: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  progressMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  progressLeft: {
    fontSize: 12,
    fontWeight: '500',
    color: 'rgba(255,255,255,0.8)',
  },
  progressRight: {
    fontSize: 12,
    fontWeight: '500',
    color: 'rgba(255,255,255,0.6)',
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.1)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: '#2ECC71',
  },
  iotCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  iotHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  iotHeadLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  iotPulse: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(46,204,113,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iotKicker: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  iotTitle: { fontSize: 16, fontWeight: '700', marginTop: 2 },
  liveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
  },
  liveChipText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  iotEmpty: { fontSize: 13, lineHeight: 18, textAlign: 'center', paddingVertical: 8 },
  iotRow: { gap: 8, paddingTop: 4 },
  iotRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  iotBinName: { flex: 1, fontSize: 14, fontWeight: '700' },
  catChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  catChipText: { fontSize: 10, fontWeight: '800' },
  iotHeight: { fontSize: 13, fontWeight: '600' },
  iotBarTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  iotBarFill: { height: '100%', borderRadius: 4 },
  cta: {
    backgroundColor: '#111111',
    borderRadius: 8,
    padding: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ctaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    flex: 1,
    paddingRight: 8,
  },
  ctaIcon: {
    padding: 12,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  ctaTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#ffffff',
    flexShrink: 1,
  },
  metricsRow: { flexDirection: 'row', gap: 16 },
  metricCard: {
    flex: 1,
    borderRadius: 8,
    padding: 20,
    borderWidth: 1,
    gap: 16,
  },
  metricHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metricLabel: { fontSize: 12, fontWeight: '600', letterSpacing: 0.7 },
  metricValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    flexWrap: 'wrap',
  },
  metricValue: { fontSize: 20, fontWeight: '700' },
  metricHint: { fontSize: 14, flexShrink: 1 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: { fontSize: 12, fontWeight: '600', letterSpacing: 0.7 },
  historyChipText: { fontSize: 12, fontWeight: '600', color: '#2ECC71' },
  feed: { borderRadius: 8, overflow: 'hidden', borderWidth: 1 },
  feedEmpty: { padding: 20 },
  feedEmptyText: { fontSize: 14, textAlign: 'center', lineHeight: 20 },
  feedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 16,
  },
  feedIcon: {
    width: 40,
    height: 40,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedTitle: { fontSize: 15, fontWeight: '700' },
  feedSub: { marginTop: 2, fontSize: 12 },
  feedTime: { fontSize: 10, fontWeight: '700' },
});
