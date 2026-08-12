# BINGO MOBILE APP

<p align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:0f172a,100:10b981&height=220&section=header&text=BinGo!%20Mobile%20App&fontSize=42&fontColor=ffffff&animation=fadeIn&fontAlignY=38&desc=Smart%20Waste%20IoT%20for%20UIGM%20%7C%20Expo%20%2B%20Supabase%20%2B%20ESP32&descAlignY=58" alt="BinGo banner" />
</p>

<p align="center">
  <img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&pause=1000&color=10B981&center=true&vCenter=true&width=900&lines=Realtime+IoT+waste+monitoring+for+UIGM;Citizen+pickup+request+with+mandatory+trash+photo;Collector+completion+with+Before+%2B+After+proof;Admin+monitoring%2C+online+driver+status%2C+and+awareness+messages" alt="Typing intro" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Expo-SDK%2054-0f172a?style=for-the-badge&logo=expo" alt="Expo" />
  <img src="https://img.shields.io/badge/React%20Native-0.81-06142b?style=for-the-badge&logo=react" alt="React Native" />
  <img src="https://img.shields.io/badge/Supabase-Realtime-0f172a?style=for-the-badge&logo=supabase" alt="Supabase" />
  <img src="https://img.shields.io/badge/ESP32-VL53L0X-0f172a?style=for-the-badge" alt="ESP32" />
</p>

## Overview
`BINGO MOBILE APP` adalah sistem smart waste management berbasis IoT untuk tugas akhir di `Universitas Indo Global Mandiri (UIGM)`. Sistem ini fokus pada **1 tong real** yaitu `bin-uigm-01`, dengan alur realtime dari `ESP32 + VL53L0X` ke `HiveMQ`, lalu ke `Supabase`, dan tampil live di aplikasi mobile `warga`, `petugas`, dan `admin`.

## Key Scope
- Hanya **1 titik tong real**: `UIGM Gerbang Utama`
- Warga wajib **foto sampah** saat request pickup
- Petugas wajib **foto Before + After** saat menyelesaikan tugas
- Admin dapat memantau tong penuh, sopir online, dan mengirim awareness message
- Kategori sensor thesis: `5, 10, 15, 20, 25, 30, 35, 40 cm`

## Main Features
- `Warga`
  - Monitoring tong realtime
  - Request pickup dengan foto sampah wajib
  - Banner/notifikasi saat tong kritis
- `Petugas`
  - Dashboard tugas realtime
  - SLA reminder
  - Penyelesaian tugas dengan bukti `Before` dan `After`
  - Awareness message dari admin
- `Admin`
  - Monitoring tong UIGM realtime
  - Daftar sopir online/offline berbasis heartbeat GPS
  - Awareness/broadcast ke petugas
  - Complaint response dan reset password

## Architecture Flow
```mermaid
flowchart TD
    A[ESP32 + VL53L0X] -->|MQTT TLS| B[HiveMQ Cloud]
    B --> C[Node.js MQTT Bridge]
    C --> D[Supabase smart_bins / tasks / storage]
    D --> E[Supabase Realtime]
    E --> F[App Warga]
    E --> G[App Petugas]
    E --> H[App Admin]
    F -->|Pickup request + trash photo| D
    G -->|Before + After proof| D
    H -->|Awareness message| D
```

## Sensor Category Rules
| Tinggi Sampah | Hasil |
|---|---|
| `0 cm` | kosong |
| `4-5 cm` | kategori `5 cm` |
| `6-8 cm` | tidak akurat, tidak dipublish |
| `9-10 cm` | kategori `10 cm` |
| `...` | pola sama tiap 5 cm |
| `34-35 cm` | kategori `35 cm`, status kritis |
| `39-40 cm` | kategori `40 cm`, penuh |

## Tech Stack
- `Expo Router` + `React Native`
- `TypeScript`
- `Supabase` database, auth, storage, realtime
- `Zustand` state management
- `HiveMQ Cloud` for MQTT
- `ESP32 + VL53L0X` for physical bin telemetry

## Project Structure
```text
app/                         mobile screens
components/                  shared UI + camera telemetry
constants/                   thesis constants, UIGM location
hardware/                    ESP32 production firmware
services/                    upload, notifications, admin awareness
stores/                      auth, bin, task state
supabase/migrations/         schema and thesis migrations
workers/mqtt-bridge/         MQTT -> Supabase bridge
```

## Quick Start
```bash
npm install --legacy-peer-deps
npm start
```

## Required Supabase Migrations
Jalankan minimal file berikut:
- `supabase/migrations/010_uigm_single_bin_before_after.sql`
- `supabase/migrations/011_admin_driver_awareness.sql`
- `supabase/migrations/012_purge_mock_bins_keep_uigm.sql`

## Production Notes
- Tong realtime yang dipakai app: `bin-uigm-01`
- Firmware utama: `hardware/bingo_iot_production/bingo_iot_production.ino`
- Bridge lokal: `workers/mqtt-bridge`
- APK build: `npm run build:apk`

## Demo Flow
1. ESP32 publish tinggi sampah ke HiveMQ
2. Bridge update `smart_bins.fill_level` di Supabase
3. App menerima update via realtime subscription
4. Jika tong kritis, admin/petugas/warga melihat alert yang relevan
5. Warga request pickup dengan foto
6. Petugas selesaikan task dengan Before + After

## Author
Thesis project by `Valdo Muhammad` and team.
