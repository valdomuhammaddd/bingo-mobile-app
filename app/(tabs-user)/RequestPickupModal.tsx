import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Image,
} from 'react-native';
import {
  X,
  Leaf,
  Recycle,
  AlertTriangle,
  Trash2,
  MapPin,
  Camera,
  Image as ImageIcon,
} from 'lucide-react-native';
import { useAuthStore } from '@/stores/authStore';
import { useTaskStore } from '@/stores/taskStore';
import { useBinStore } from '@/stores/binStore';
import { SmartBin } from '@/types';
import { UNIVERSITAS_IGM, THESIS_BIN_ID } from '@/constants/palembangLocations';
import {
  launchCameraAsync,
  launchImageLibraryAsync,
} from '@/utils/imagePickerHelpers';

type DbWasteType = 'organic' | 'recyclable' | 'hazardous';

const WASTE_OPTIONS: {
  type: DbWasteType;
  label: string;
  Icon: typeof Leaf;
  color: string;
}[] = [
  { type: 'organic', label: 'Organic', Icon: Leaf, color: '#2ECC71' },
  { type: 'recyclable', label: 'Recyclable', Icon: Recycle, color: '#6bfe9c' },
  { type: 'hazardous', label: 'Hazardous', Icon: AlertTriangle, color: '#ba1a1a' },
];

interface RequestPickupModalProps {
  visible: boolean;
  onClose?: () => void;
  /** Pre-select tong dari peta */
  initialBinId?: string | null;
}

/**
 * Pickup UIGM: 1 titik tetap + wajib foto sampah dari kamera.
 */
export default function RequestPickupModal({
  visible,
  onClose = () => {},
  initialBinId = null,
}: RequestPickupModalProps) {
  const user = useAuthStore((s) => s.user);
  const createPickupRequest = useTaskStore((s) => s.createPickupRequest);
  const bins = useBinStore((s) => s.bins);
  const fetchBins = useBinStore((s) => s.fetchBins);

  const [wasteType, setWasteType] = useState<DbWasteType>('organic');
  const [volumeHeightCm, setVolumeHeightCm] = useState('');
  const [selectedBinId, setSelectedBinId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const selectedBin: SmartBin | null = useMemo(
    () => bins.find((b) => b.id === selectedBinId) || bins[0] || null,
    [bins, selectedBinId]
  );

  useEffect(() => {
    if (visible) {
      void fetchBins();
    } else {
      setWasteType('organic');
      setVolumeHeightCm('');
      setSelectedBinId(null);
      setNote('');
      setPhotoUri(null);
      setError(null);
      setSuccess(false);
      setSubmitting(false);
    }
  }, [visible, fetchBins]);

  const isBinCritical = (selectedBin?.fillLevel ?? 0) >= 90;

  useEffect(() => {
    if (!selectedBin || volumeHeightCm) return;
    const estimate = Math.max(
      1,
      Math.round((selectedBin.fillLevel / 100) * 40)
    );
    setVolumeHeightCm(String(estimate));
  }, [selectedBin?.id]);

  // Selalu 1 tong IoT real
  useEffect(() => {
    if (!visible) return;
    setSelectedBinId(THESIS_BIN_ID);
  }, [visible, bins]);

  const capturePhoto = async (fromCamera: boolean) => {
    setError(null);
    try {
      const result = fromCamera
        ? await launchCameraAsync()
        : await launchImageLibraryAsync();
      if (result && !result.canceled && result.assets?.[0]?.uri) {
        setPhotoUri(result.assets[0].uri);
      }
    } catch {
      setError('Gagal mengambil foto sampah.');
    }
  };

  const handleSubmit = async () => {
    setError(null);
    const cm = parseFloat(volumeHeightCm.replace(',', '.'));

    if (!selectedBin) {
      setError('Tong IoT UIGM belum tersedia. Jalankan migrasi 012 di Supabase.');
      return;
    }
    if (selectedBin.fillLevel >= 90) {
      setError(
        'Sistem Otomatis: Sensor telah mendeteksi penuh dan otomatis memanggil petugas. Input manual dinonaktifkan.'
      );
      return;
    }
    if (!photoUri) {
      setError('Wajib foto sampah sebelum mengirim request.');
      return;
    }
    if (!Number.isFinite(cm) || cm <= 0) {
      setError('Masukkan tinggi volume sampah dalam cm (contoh: 15)');
      return;
    }
    if (cm > 200) {
      setError('Tinggi volume maksimal 200 cm');
      return;
    }
    if (!user) {
      setError('Anda harus login terlebih dahulu');
      return;
    }

    const address = [
      selectedBin.name,
      selectedBin.address || selectedBin.location.address,
      note.trim() ? `Catatan: ${note.trim()}` : null,
      `(${selectedBin.id})`,
    ]
      .filter(Boolean)
      .join(' · ');

    setSubmitting(true);
    try {
      await createPickupRequest({
        address,
        wasteType,
        volumeHeightCm: cm,
        latitude: selectedBin.location.latitude || UNIVERSITAS_IGM.latitude,
        longitude: selectedBin.location.longitude || UNIVERSITAS_IGM.longitude,
        photoLocalUri: photoUri,
      });

      setSuccess(true);
      setTimeout(() => onClose(), 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.kav}
        >
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.handle} />

            <View style={styles.header}>
              <View style={styles.flex1}>
                <Text style={styles.title}>Request Pickup</Text>
                <Text style={styles.subtitle}>
                  Titik UIGM · wajib foto sampah
                </Text>
              </View>
              <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
                <X size={20} color="#75a085" />
              </TouchableOpacity>
            </View>

            {success ? (
              <View style={styles.successBox}>
                <Text style={styles.successTitle}>Request terkirim</Text>
                <Text style={styles.successBody}>
                  Foto sampah tersimpan. Petugas akan menuju UIGM (SLA 1 jam setelah diterima).
                </Text>
              </View>
            ) : (
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                style={styles.scroll}
              >
                <Text style={styles.label}>TITIK LOKASI (TETAP)</Text>
                {selectedBin ? (
                  <View style={styles.addrBox}>
                    <Trash2 size={16} color="#6bfe9c" />
                    <View style={styles.flex1}>
                      <Text style={styles.addrTitle}>{selectedBin.name}</Text>
                      <Text style={styles.addrBody}>
                        {selectedBin.address ||
                          selectedBin.location.address ||
                          'UIGM Palembang'}
                      </Text>
                      <Text style={styles.fillHint}>
                        Isi sensor: {Math.round(selectedBin.fillLevel)}%
                      </Text>
                    </View>
                    <MapPin size={16} color="#6bfe9c" />
                  </View>
                ) : (
                  <Text style={styles.hint}>Memuat tong UIGM…</Text>
                )}

                {isBinCritical ? (
                  <View style={styles.autoBanner}>
                    <AlertTriangle size={18} color="#fecaca" />
                    <Text style={styles.autoBannerText}>
                      Sistem Otomatis: Sensor mendeteksi penuh dan otomatis
                      memanggil petugas. Input manual dinonaktifkan.
                    </Text>
                  </View>
                ) : null}

                <Text style={styles.label}>FOTO SAMPAH *</Text>
                {photoUri ? (
                  <Image source={{ uri: photoUri }} style={styles.photo} />
                ) : (
                  <View style={styles.photoPlaceholder}>
                    <Camera size={28} color="#75a085" />
                    <Text style={styles.hint}>Belum ada foto — wajib diambil</Text>
                  </View>
                )}
                <View style={styles.photoActions}>
                  {Platform.OS !== 'web' ? (
                    <TouchableOpacity
                      style={styles.photoBtn}
                      onPress={() => capturePhoto(true)}
                    >
                      <Camera size={16} color="#6bfe9c" />
                      <Text style={styles.photoBtnText}>Kamera</Text>
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity
                    style={styles.photoBtn}
                    onPress={() => capturePhoto(false)}
                  >
                    <ImageIcon size={16} color="#6bfe9c" />
                    <Text style={styles.photoBtnText}>Galeri</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.label}>JENIS SAMPAH</Text>
                <View style={styles.typeRow}>
                  {WASTE_OPTIONS.map(({ type, label, Icon, color }) => {
                    const active = wasteType === type;
                    return (
                      <TouchableOpacity
                        key={type}
                        style={[
                          styles.typeChip,
                          active && {
                            borderColor: color,
                            backgroundColor: `${color}22`,
                          },
                        ]}
                        onPress={() => setWasteType(type)}
                        activeOpacity={0.85}
                      >
                        <Icon size={18} color={active ? color : '#75a085'} />
                        <Text style={[styles.typeLabel, active && { color }]}>
                          {label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.label}>TINGGI VOLUME SAMPAH (CM)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Contoh: 45"
                  placeholderTextColor="#717972"
                  keyboardType="decimal-pad"
                  value={volumeHeightCm}
                  onChangeText={setVolumeHeightCm}
                />

                <Text style={styles.label}>CATATAN (OPSIONAL)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Contoh: dekat pintu gerbang"
                  placeholderTextColor="#717972"
                  value={note}
                  onChangeText={setNote}
                />

                {error ? <Text style={styles.error}>{error}</Text> : null}

                <TouchableOpacity
                  style={[
                    styles.submit,
                    (submitting || isBinCritical) && styles.submitDisabled,
                  ]}
                  onPress={handleSubmit}
                  disabled={submitting || isBinCritical}
                  activeOpacity={0.9}
                >
                  {submitting ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.submitText}>
                      {isBinCritical
                        ? 'Request Manual Dinonaktifkan'
                        : 'Kirim Request + Foto'}
                    </Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            )}
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  kav: { justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#001f11',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: 1,
    borderColor: 'rgba(117, 160, 133, 0.35)',
    paddingHorizontal: 20,
    paddingBottom: 28,
    paddingTop: 10,
    maxHeight: '92%',
  },
  scroll: { maxHeight: 560 },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(117, 160, 133, 0.4)',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  flex1: { flex: 1 },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -0.3,
  },
  subtitle: { marginTop: 4, fontSize: 12, color: '#75a085' },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10, 54, 34, 0.9)',
    borderWidth: 1,
    borderColor: 'rgba(117, 160, 133, 0.28)',
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
    color: '#75a085',
    marginBottom: 8,
    marginTop: 4,
  },
  hint: {
    fontSize: 11,
    color: '#717972',
    marginBottom: 10,
    lineHeight: 16,
    textAlign: 'center',
  },
  fillHint: { marginTop: 4, fontSize: 11, color: '#6bfe9c', fontWeight: '700' },
  addrBox: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    backgroundColor: 'rgba(10, 54, 34, 0.92)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(107, 254, 156, 0.35)',
    padding: 12,
    marginBottom: 14,
  },
  addrTitle: { color: '#fff', fontWeight: '700', fontSize: 14, marginBottom: 2 },
  addrBody: { color: '#75a085', fontSize: 12, lineHeight: 17 },
  autoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: 'rgba(186, 26, 26, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(254, 202, 202, 0.45)',
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },
  autoBannerText: {
    flex: 1,
    color: '#fecaca',
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  photo: {
    width: '100%',
    height: 160,
    borderRadius: 12,
    marginBottom: 8,
    backgroundColor: '#0a3622',
  },
  photoPlaceholder: {
    height: 120,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(117, 160, 133, 0.35)',
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    gap: 6,
  },
  photoActions: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  photoBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(107, 254, 156, 0.35)',
    backgroundColor: 'rgba(10, 54, 34, 0.92)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  photoBtnText: { color: '#6bfe9c', fontWeight: '700', fontSize: 13 },
  typeRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  typeChip: {
    flex: 1,
    minHeight: 72,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(117, 160, 133, 0.28)',
    backgroundColor: 'rgba(10, 54, 34, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: 8,
  },
  typeLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#75a085',
    textAlign: 'center',
  },
  input: {
    minHeight: 52,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(117, 160, 133, 0.28)',
    backgroundColor: 'rgba(10, 54, 34, 0.92)',
    color: '#ffffff',
    paddingHorizontal: 14,
    fontSize: 15,
    marginBottom: 14,
  },
  error: { color: '#ffdad6', fontSize: 13, marginBottom: 12 },
  submit: {
    backgroundColor: '#111111',
    minHeight: 56,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    marginTop: 4,
    marginBottom: 12,
  },
  submitDisabled: { opacity: 0.45 },
  submitText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  successBox: { paddingVertical: 32, alignItems: 'center' },
  successTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#6bfe9c',
    marginBottom: 8,
  },
  successBody: {
    fontSize: 14,
    color: '#75a085',
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 12,
  },
});
