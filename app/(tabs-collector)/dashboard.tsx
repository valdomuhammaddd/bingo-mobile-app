import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Modal,
  Pressable,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  Radio,
  Inbox,
  Truck,
  CheckCircle2,
  MapPin,
  Clock,
  AlertCircle,
  Trash2,
  Timer,
} from 'lucide-react-native';
import { GlassCard, StatusBadge, NoticeBanner, Button } from '@/components';
import CameraTelemetryMode from '@/components/CameraTelemetryMode';
import { useAuthStore } from '@/stores/authStore';
import { useTaskStore } from '@/stores/taskStore';
import { useBinStore } from '@/stores/binStore';
import { useThemeStore, getThemeColors } from '@/stores/themeStore';
import { useLanguageStore } from '@/stores/languageStore';
import { Task } from '@/types';
import { formatFillLevel } from '@/utils/binHelpers';
import { publishDriverLocation } from '@/services/driverLocation';
import { notificationService } from '@/services/notificationService';
import {
  fetchAwarenessForDriver,
  markAwarenessRead,
  type AwarenessMessage,
} from '@/services/adminDriverAwareness';

/** Thesis: sopir must complete pickup within 1 hour after accept */
const SLA_MS = 60 * 60 * 1000;
/** After the 1h breach, remind every 30 minutes (60m, 90m, 120m, …). */
const SLA_REMINDER_MS = 30 * 60 * 1000;

function getSlaPresentation(
  task: Task,
  acceptedAtMap: Record<string, number>,
  now: number
): { label: string; tone: 'ok' | 'warn' | 'breach' } {
  if (task.status === 'new') {
    return { label: 'SLA: 1 Jam', tone: 'ok' };
  }
  if (task.status === 'completed') {
    return { label: 'SLA: Selesai', tone: 'ok' };
  }

  const startedAt =
    acceptedAtMap[task.id] ?? new Date(task.createdAt).getTime();
  const remainingMs = startedAt + SLA_MS - now;
  const remainingMin = Math.ceil(remainingMs / 60_000);

  if (remainingMs <= 0) {
    return { label: 'SLA: Terlampaui', tone: 'breach' };
  }
  if (remainingMin <= 15) {
    return { label: `Sisa Waktu: ${remainingMin} Menit`, tone: 'breach' };
  }
  if (remainingMin <= 30) {
    return { label: `Sisa Waktu: ${remainingMin} Menit`, tone: 'warn' };
  }
  return { label: `Sisa Waktu: ${remainingMin} Menit`, tone: 'ok' };
}

/** Collector Dashboard — desainuiuxapp.md "Driver Home Base" / Dispatch Queue */
export default function CollectorDashboardScreen() {
  const user = useAuthStore((state) => state.user);
  const theme = useThemeStore((s) => s.theme);
  const c = getThemeColors(theme);
  const t = useLanguageStore((s) => s.t);

  const tasks = useTaskStore((s) => s.tasks);
  const isLoading = useTaskStore((s) => s.isLoading);
  const error = useTaskStore((s) => s.error);
  const isSubscribed = useTaskStore((s) => s.isSubscribed);
  const fetchTasks = useTaskStore((s) => s.fetchTasks);
  const subscribeToTasks = useTaskStore((s) => s.subscribeToTasks);
  const acceptTask = useTaskStore((s) => s.acceptTask);
  const completeTask = useTaskStore((s) => s.completeTask);

  const fetchBins = useBinStore((s) => s.fetchBins);
  const subscribeToBins = useBinStore((s) => s.subscribeToBins);
  const getCriticalBins = useBinStore((s) => s.getCriticalBins);

  const [selectedTab, setSelectedTab] = useState<'new' | 'in-progress' | 'completed'>(
    'new'
  );
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [telemetryTask, setTelemetryTask] = useState<Task | null>(null);
  const [pendingAccept, setPendingAccept] = useState<Task | null>(null);
  const [acceptedAtMap, setAcceptedAtMap] = useState<Record<string, number>>(
    {}
  );
  const [now, setNow] = useState(() => Date.now());
  const [notice, setNotice] = useState<{
    message: string;
    variant: 'success' | 'error' | 'info';
  } | null>(null);
  const [awareness, setAwareness] = useState<AwarenessMessage[]>([]);
  // Tracks the highest SLA-reminder index already fired per task (avoid spam).
  const slaFiredRef = useRef<Record<string, number>>({});

  const loadAwareness = async () => {
    if (!user?.id) return;
    try {
      setAwareness(await fetchAwarenessForDriver(user.id));
    } catch (e) {
      console.warn('[Collector] awareness', e);
    }
  };

  useEffect(() => {
    fetchTasks();
    subscribeToTasks();
    fetchBins();
    subscribeToBins();
    // Non-blocking GPS ping for admin map
    publishDriverLocation(user?.id);
    void loadAwareness();
  }, [fetchTasks, subscribeToTasks, fetchBins, subscribeToBins, user?.id]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3200);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  // SLA watchdog: every 1 min, alert for tasks overdue past 1h, then every 30m.
  useEffect(() => {
    const checkSla = () => {
      const nowMs = Date.now();
      const active = useTaskStore
        .getState()
        .tasks.filter((task) => task.status === 'in-progress');

      active.forEach((task) => {
        const startedAt =
          acceptedAtMap[task.id] ?? new Date(task.createdAt).getTime();
        const overdueMs = nowMs - (startedAt + SLA_MS);
        if (overdueMs < 0) return;

        // reminderIndex: 1 at the 1h mark, 2 at 1.5h, 3 at 2h, …
        const reminderIndex = Math.floor(overdueMs / SLA_REMINDER_MS) + 1;
        const lastFired = slaFiredRef.current[task.id] ?? 0;
        if (reminderIndex <= lastFired) return;

        slaFiredRef.current[task.id] = reminderIndex;
        const overdueMinutes = 60 + (reminderIndex - 1) * 30;
        setNotice({
          message: `Peringatan SLA: Tugas melebihi batas waktu (~${overdueMinutes} menit)! Segera selesaikan. · ${task.address}`,
          variant: 'error',
        });
        void notificationService.sendSlaBreachAlert(
          task.address || 'Tugas pickup',
          overdueMinutes
        );
      });
    };

    checkSla();
    const id = setInterval(checkSla, 60_000);
    return () => clearInterval(id);
  }, [acceptedAtMap]);

  // Refresh driver pin periodically while dashboard is open (still non-blocking)
  useEffect(() => {
    if (!user?.id) return;
    const id = setInterval(() => {
      publishDriverLocation(user.id);
      void loadAwareness();
    }, 60_000);
    return () => clearInterval(id);
  }, [user?.id]);

  const newTasks = tasks.filter((t) => t.status === 'new');
  const inProgressTasks = tasks.filter((t) => t.status === 'in-progress');
  const completedTasks = tasks.filter((t) => t.status === 'completed');
  const criticalBins = getCriticalBins();
  const unreadAwareness = awareness.filter((m) => !m.read_at);

  const tabTasks =
    selectedTab === 'new'
      ? newTasks
      : selectedTab === 'in-progress'
        ? inProgressTasks
        : completedTasks;

  const onRefresh = async () => {
    setRefreshing(true);
    publishDriverLocation(user?.id);
    await Promise.all([fetchTasks(), fetchBins(), loadAwareness()]);
    setRefreshing(false);
  };

  const confirmAccept = async () => {
    if (!pendingAccept) return;
    const task = pendingAccept;
    setPendingAccept(null);
    setBusyId(task.id);
    try {
      await acceptTask(task.id);
      publishDriverLocation(user?.id);
      setAcceptedAtMap((prev) => ({ ...prev, [task.id]: Date.now() }));
      setSelectedTab('in-progress');
      setNotice({
        message: 'Tugas diterima. SLA 1 jam dimulai.',
        variant: 'success',
      });
    } catch (err) {
      setNotice({
        message: err instanceof Error ? err.message : 'Gagal menerima tugas',
        variant: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleTelemetryConfirm = async (proofs: {
    beforeUri: string;
    afterUri: string;
  }) => {
    if (!telemetryTask) return;
    setBusyId(telemetryTask.id);
    try {
      await completeTask(telemetryTask.id, proofs);
      setTelemetryTask(null);
      setSelectedTab('completed');
      setNotice({
        message: 'Tugas selesai. Foto Before & After tersimpan.',
        variant: 'success',
      });
    } catch (err) {
      setNotice({
        message: err instanceof Error ? err.message : 'Gagal menyelesaikan',
        variant: 'error',
      });
    } finally {
      setBusyId(null);
    }
  };

  const formatDate = (date: Date) =>
    new Date(date).toLocaleString('id-ID', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top']}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#2ECC71"
          />
        }
      >
        {/* Duty Header */}
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View style={styles.flex1}>
              <Text style={[styles.kicker, { color: c.textMuted }]}>
                {t('dutyConsole')}
              </Text>
              <Text style={[styles.title, { color: c.text }]} numberOfLines={1}>
                {user?.name || 'Petugas'}
              </Text>
              <View style={styles.dutyRow}>
                <View style={styles.dutyBadge}>
                  <View style={styles.dutyDot} />
                  <Text style={styles.dutyText}>DUTY ACTIVE</Text>
                </View>
                <Text style={[styles.fleetText, { color: c.textMuted }]}>
                  {t('slaOneHour')} · Palembang
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.liveChip,
                isSubscribed ? styles.liveOn : styles.liveOff,
              ]}
            >
              <Radio size={12} color={isSubscribed ? '#2ECC71' : '#717972'} />
              <Text
                style={{
                  color: isSubscribed ? '#2ECC71' : '#717972',
                  fontSize: 9,
                  fontWeight: '700',
                  marginLeft: 4,
                  letterSpacing: 0.8,
                }}
              >
                {isSubscribed ? 'LIVE' : 'SYNC'}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.body}>
          <NoticeBanner
            visible={!!notice}
            message={notice?.message || ''}
            variant={notice?.variant}
            onDismiss={() => setNotice(null)}
          />

          {awareness.length > 0 ? (
            <GlassCard variant="obsidian" padding="md" style={{ marginBottom: 12 }}>
              <View style={styles.metricHead}>
                <AlertCircle size={14} color="#F59E0B" />
                <Text style={styles.metricLabel}>
                  AWARENESS ADMIN
                  {unreadAwareness.length
                    ? ` · ${unreadAwareness.length} baru`
                    : ''}
                </Text>
              </View>
              {awareness.slice(0, 5).map((m) => (
                <TouchableOpacity
                  key={m.id}
                  style={{ marginTop: 10 }}
                  onPress={() => {
                    void markAwarenessRead(m.id).then(() => loadAwareness());
                  }}
                >
                  <Text
                    style={{
                      color: m.read_at ? '#9CA3AF' : '#fff',
                      fontWeight: m.read_at ? '500' : '700',
                      fontSize: 13,
                      lineHeight: 18,
                    }}
                  >
                    {m.message}
                  </Text>
                  <Text style={{ color: '#717972', fontSize: 11, marginTop: 2 }}>
                    {m.driver_id ? 'Langsung ke Anda' : 'Broadcast'} ·{' '}
                    {new Date(m.created_at).toLocaleString('id-ID')}
                    {!m.read_at ? ' · ketuk untuk tandai dibaca' : ''}
                  </Text>
                </TouchableOpacity>
              ))}
            </GlassCard>
          ) : null}

          {/* Metric strip */}
          <View style={styles.metricsRow}>
            <GlassCard variant="obsidian" padding="md" style={styles.metricCard}>
              <View style={styles.metricHead}>
                <Inbox size={14} color="#6bfe9c" />
                <Text style={styles.metricLabel}>BARU</Text>
              </View>
              <Text style={styles.metricValue}>{newTasks.length}</Text>
            </GlassCard>
            <GlassCard variant="obsidian" padding="md" style={styles.metricCard}>
              <View style={styles.metricHead}>
                <Truck size={14} color="#FBBF24" />
                <Text style={styles.metricLabel}>AKTIF</Text>
              </View>
              <Text style={styles.metricValue}>{inProgressTasks.length}</Text>
            </GlassCard>
            <GlassCard variant="obsidian" padding="md" style={styles.metricCard}>
              <View style={styles.metricHead}>
                <CheckCircle2 size={14} color="#2ECC71" />
                <Text style={styles.metricLabel}>SELESAI</Text>
              </View>
              <Text style={styles.metricValue}>{completedTasks.length}</Text>
            </GlassCard>
          </View>

          {error ? (
            <GlassCard variant="forest" padding="md" style={styles.stackMd}>
              <Text style={styles.errorText}>{error}</Text>
              <Button title="Muat ulang" size="sm" onPress={fetchTasks} />
            </GlassCard>
          ) : null}

          {criticalBins.length > 0 ? (
            <GlassCard
              variant="forest"
              padding="md"
              style={[styles.stackMd, styles.iotAlertPanel]}
            >
              <View style={styles.iotAlertHead}>
                <AlertTriangle size={18} color="#ba1a1a" />
                <Text style={styles.iotAlertTitle}>IoT Critical Nodes</Text>
                <StatusBadge
                  label={`${criticalBins.length}`}
                  variant="critical"
                />
              </View>
              {criticalBins.slice(0, 3).map((bin) => (
                <View key={bin.id} style={styles.iotAlertRow}>
                  <Text style={styles.iotAlertName} numberOfLines={1}>
                    {bin.name || bin.address}
                  </Text>
                  <Text style={styles.iotAlertFill}>
                    {formatFillLevel(bin.fillLevel)}
                  </Text>
                </View>
              ))}
            </GlassCard>
          ) : null}

          {/* Tabs */}
          <View style={styles.tabs}>
            {(
              [
                ['new', `Baru (${newTasks.length})`],
                ['in-progress', `Aktif (${inProgressTasks.length})`],
                ['completed', `Selesai (${completedTasks.length})`],
              ] as const
            ).map(([key, label]) => {
              const active = selectedTab === key;
              return (
                <TouchableOpacity
                  key={key}
                  style={[styles.tab, active && styles.tabActive]}
                  onPress={() => setSelectedTab(key)}
                >
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.queueTitle}>PRIORITY DISPATCH QUEUE</Text>

          {isLoading && tasks.length === 0 ? (
            <GlassCard variant="forest" padding="lg" style={styles.center}>
              <ActivityIndicator color="#2ECC71" />
              <Text style={styles.emptyText}>Memuat antrean…</Text>
            </GlassCard>
          ) : tabTasks.length === 0 ? (
            <GlassCard variant="forest" padding="lg">
              <Text style={styles.emptyText}>
                {selectedTab === 'new' &&
                  'Belum ada tugas baru. Naikkan fill tong ≥90% untuk uji trigger.'}
                {selectedTab === 'in-progress' && 'Tidak ada tugas aktif.'}
                {selectedTab === 'completed' && 'Belum ada tugas selesai.'}
              </Text>
            </GlassCard>
          ) : (
            tabTasks.map((task) => {
              const isIot = task.type === 'smart-bin-alert';
              const busy = busyId === task.id;
              const sla = getSlaPresentation(task, acceptedAtMap, now);
              const slaColor =
                sla.tone === 'breach'
                  ? '#ba1a1a'
                  : sla.tone === 'warn'
                    ? '#F59E0B'
                    : '#2ECC71';

              return (
                <GlassCard
                  key={task.id}
                  variant="forest"
                  padding="md"
                  highlighted={isIot && task.status === 'new'}
                  style={[
                    styles.taskCard,
                    isIot ? styles.taskIot : styles.taskManual,
                  ]}
                >
                  <View style={styles.taskTop}>
                    <View style={styles.taskType}>
                      {isIot ? (
                        <AlertCircle size={18} color="#ba1a1a" />
                      ) : (
                        <Trash2 size={18} color="#F59E0B" />
                      )}
                      <Text style={styles.taskTypeText}>
                        {isIot ? 'IoT Critical Alert' : 'Manual Citizen Request'}
                      </Text>
                    </View>
                    <StatusBadge
                      label={task.priority}
                      variant={
                        task.priority === 'high'
                          ? 'critical'
                          : task.priority === 'medium'
                            ? 'warning'
                            : 'success'
                      }
                    />
                  </View>

                  <View
                    style={[
                      styles.slaChip,
                      {
                        borderColor: `${slaColor}55`,
                        backgroundColor: `${slaColor}18`,
                      },
                    ]}
                  >
                    <Timer size={13} color={slaColor} />
                    <Text style={[styles.slaText, { color: slaColor }]}>
                      {sla.label}
                    </Text>
                  </View>

                  <View style={styles.addrRow}>
                    <MapPin size={14} color="#75a085" />
                    <Text style={styles.addrText}>{task.address}</Text>
                  </View>
                  <Text style={styles.descText}>{task.description}</Text>

                  <View style={styles.timeRow}>
                    <Clock size={12} color="#717972" />
                    <Text style={styles.timeText}>
                      {formatDate(task.createdAt)}
                    </Text>
                  </View>

                  {selectedTab === 'new' ? (
                    <TouchableOpacity
                      style={styles.obsidianBtn}
                      disabled={busy}
                      onPress={() => setPendingAccept(task)}
                      activeOpacity={0.9}
                    >
                      <Text style={styles.obsidianBtnText}>
                        {busy ? 'Memproses…' : 'Accept Task'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}

                  {selectedTab === 'in-progress' ? (
                    <TouchableOpacity
                      style={styles.obsidianBtn}
                      disabled={busy}
                      onPress={() => setTelemetryTask(task)}
                      activeOpacity={0.9}
                    >
                      <Text style={styles.obsidianBtnText}>
                        {busy ? 'Memproses…' : 'Complete · Before & After'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </GlassCard>
              );
            })
          )}
        </View>
      </ScrollView>

      {/* In-frame Accept confirm */}
      <Modal
        visible={!!pendingAccept}
        transparent
        animationType="slide"
        onRequestClose={() => setPendingAccept(null)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setPendingAccept(null)}
        >
          <Pressable
            style={styles.modalSheet}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Accept Task</Text>
            <Text style={styles.modalBody}>
              Ambil tugas ini? SLA 1 jam mulai dihitung setelah Accept.
            </Text>
            {pendingAccept ? (
              <Text style={styles.modalAddr}>{pendingAccept.address}</Text>
            ) : null}
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancel}
                onPress={() => setPendingAccept(null)}
              >
                <Text style={styles.modalCancelText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.obsidianBtnFlex}
                onPress={confirmAccept}
              >
                <Text style={styles.obsidianBtnText}>Accept</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <CameraTelemetryMode
        visible={!!telemetryTask}
        taskLabel={telemetryTask?.address}
        onCancel={() => setTelemetryTask(null)}
        onConfirm={handleTelemetryConfirm}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flex: { flex: 1 },
  flex1: { flex: 1 },
  scrollContent: { paddingBottom: 40 },
  header: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  kicker: {
    fontSize: 12,
    fontWeight: '500',
    color: '#75a085',
  },
  title: {
    fontSize: 24,
    fontWeight: '600',
    color: '#ffffff',
    letterSpacing: -0.3,
    marginTop: 2,
    marginBottom: 10,
  },
  dutyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  dutyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(107, 254, 156, 0.18)',
    borderWidth: 1,
    borderColor: '#6bfe9c',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  dutyDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#6bfe9c',
  },
  dutyText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: '#6bfe9c',
  },
  fleetText: {
    fontSize: 12,
    fontStyle: 'italic',
    color: 'rgba(117, 160, 133, 0.8)',
  },
  liveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  liveOn: {
    backgroundColor: 'rgba(46, 204, 113, 0.12)',
    borderColor: 'rgba(46, 204, 113, 0.35)',
  },
  liveOff: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderColor: 'rgba(117, 160, 133, 0.25)',
  },
  body: {
    paddingHorizontal: 20,
    paddingTop: 24,
  },
  stackMd: { marginBottom: 24 },
  metricsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 24,
  },
  metricCard: { flex: 1 },
  metricHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#717972',
  },
  metricValue: {
    fontSize: 26,
    fontWeight: '700',
    color: '#ffffff',
  },
  errorText: {
    color: '#ffdad6',
    fontSize: 13,
    marginBottom: 10,
  },
  iotAlertPanel: {
    borderColor: 'rgba(186, 26, 26, 0.45)',
    borderWidth: 1,
  },
  iotAlertHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  iotAlertTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: '#ba1a1a',
  },
  iotAlertRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(186, 26, 26, 0.2)',
  },
  iotAlertName: {
    flex: 1,
    fontSize: 13,
    color: '#ffffff',
    marginRight: 8,
  },
  iotAlertFill: {
    fontSize: 13,
    fontWeight: '700',
    color: '#ba1a1a',
  },
  tabs: {
    flexDirection: 'row',
    padding: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(10, 54, 34, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(117, 160, 133, 0.28)',
    marginBottom: 20,
    gap: 4,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  tabActive: {
    backgroundColor: 'rgba(107, 254, 156, 0.18)',
  },
  tabText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#75a085',
    textAlign: 'center',
  },
  tabTextActive: {
    color: '#6bfe9c',
  },
  queueTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: '#ffffff',
    marginBottom: 12,
  },
  center: { alignItems: 'center' },
  emptyText: {
    fontSize: 13,
    color: '#75a085',
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 8,
  },
  taskCard: {
    marginBottom: 14,
  },
  taskIot: {
    borderLeftWidth: 3,
    borderLeftColor: '#ba1a1a',
  },
  taskManual: {
    borderLeftWidth: 3,
    borderLeftColor: '#F59E0B',
  },
  taskTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  taskType: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    paddingRight: 8,
    gap: 8,
  },
  taskTypeText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: '#ffffff',
  },
  slaChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 10,
  },
  slaText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  addrRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 6,
    gap: 6,
  },
  addrText: {
    flex: 1,
    fontSize: 13,
    color: '#75a085',
    lineHeight: 18,
  },
  descText: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.75)',
    marginBottom: 10,
    lineHeight: 18,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 14,
  },
  timeText: {
    fontSize: 11,
    color: '#717972',
  },
  obsidianBtn: {
    backgroundColor: '#111111',
    minHeight: 52,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  obsidianBtnFlex: {
    flex: 1,
    backgroundColor: '#111111',
    minHeight: 52,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  obsidianBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#0a3622',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: 1,
    borderColor: 'rgba(117, 160, 133, 0.35)',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 28,
  },
  modalHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(117, 160, 133, 0.4)',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#ffffff',
    marginBottom: 8,
  },
  modalBody: {
    fontSize: 14,
    color: '#75a085',
    lineHeight: 20,
    marginBottom: 8,
  },
  modalAddr: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2ECC71',
    marginBottom: 20,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  modalCancel: {
    flex: 1,
    minHeight: 52,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(117, 160, 133, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    color: '#75a085',
    fontWeight: '600',
    fontSize: 14,
  },
});
