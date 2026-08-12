/**
 * BinGo! — Firmware ESP32 FULL (Production / Sidang)
 *
 * Hardware : ESP32 Dev Module + VL53L0X (ToF)
 * Pipeline : Sensor → WiFi → HiveMQ Cloud (TLS 8883) → Bridge → Supabase → App
 *
 * Topic    : bingo/sensor/<BIN_ID>/status
 * Payload  : { tinggi_sampah_cm, persentase, jarak_cm, bin_id, tinggi_tong_cm }
 *
 * ===================== WIRING =====================
 *   VL53L0X:
 *     VIN → 3V3
 *     GND → GND
 *     SDA → GPIO 21
 *     SCL → GPIO 22
 *
 * ===================== LIBRARY (Arduino Library Manager) =====================
 *   - PubSubClient          by Nick O'Leary
 *   - Adafruit_VL53L0X      by Adafruit
 *   - ArduinoJson           by Benoit Blanchon  (v6 / v7 OK)
 *
 * Board        : ESP32 Dev Module
 * Upload speed : 115200
 * Serial Monitor: 115200 baud
 *
 * ===================== CARA PAKAI =====================
 * 1. Isi WIFI_SSID / WIFI_PASS
 * 2. Isi MQTT_PASS (sama dengan HiveMQ Access Management + bridge .env)
 * 3. Sesuaikan BIN_ID (harus ada di tabel smart_bins, contoh: bin-uigm-01)
 * 4. Upload → buka Serial Monitor
 * 5. Pastikan bridge hidup (GitHub Actions / npm start)
 * 6. Cek app / Table Editor smart_bins.fill_level
 */

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <Wire.h>
#include <Adafruit_VL53L0X.h>

// ===================== GANTI SESUAI SETUP KAMU =====================

// Identitas tong — HARUS sama dengan id di Supabase smart_bins
static const char* BIN_ID = "bin-uigm-01";

// WiFi kampus / hotspot HP
static const char* WIFI_SSID = "NAMA_WIFI";
static const char* WIFI_PASS = "PASSWORD_WIFI";

// HiveMQ Cloud (sama dengan workers/mqtt-bridge/.env)
static const char* MQTT_HOST = "c7f36a1bb1d8404789377b45eccc627f.s1.eu.hivemq.cloud";
static const uint16_t MQTT_PORT = 8883;   // TLS wajib
static const char* MQTT_USER = "BINGO";
static const char* MQTT_PASS = "Satusampelapan1";  // HiveMQ Access Management (production)

// Kalibrasi tong (maks 40 cm) — sama bridge: BIN_HEIGHT_CM=40, SAFE_MARGIN_CM=0
static const float TINGGI_TONG_CM = 40.0f;
static const float BATAS_AMAN_CM  = 0.0f;
static const float MAX_PAYLOAD_CM = 40.0f;

// Kategori tinggi volume sampah (cm)
static const int KATEGORI_CM[] = {5, 10, 15, 20, 25, 30, 35, 40};
static const int KATEGORI_COUNT = 8;

// Interval kirim
static const unsigned long PUBLISH_INTERVAL_MS = 7000;
static const int SENSOR_SAMPLES = 3;

// ===================== INTERNAL =====================
static char MQTT_TOPIC[64];

WiFiClientSecure wifiClient;
PubSubClient mqtt(wifiClient);
Adafruit_VL53L0X lox = Adafruit_VL53L0X();

unsigned long lastPublishMs = 0;
uint32_t publishCount = 0;

float clampFloat(float v, float lo, float hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

int clampInt(int v, int lo, int hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

void logBanner() {
  Serial.println();
  Serial.println(F("================================================"));
  Serial.println(F("  BinGo! ESP32 FULL — VL53L0X + WiFi + MQTT TLS"));
  Serial.println(F("================================================"));
  Serial.print(F("  BIN_ID         : ")); Serial.println(BIN_ID);
  Serial.print(F("  TINGGI_TONG    : ")); Serial.print(TINGGI_TONG_CM); Serial.println(F(" cm"));
  Serial.print(F("  MAX_PAYLOAD    : ")); Serial.print(MAX_PAYLOAD_CM); Serial.println(F(" cm"));
  Serial.print(F("  MQTT           : ")); Serial.print(MQTT_HOST);
  Serial.print(F(":")); Serial.println(MQTT_PORT);
  Serial.print(F("  TOPIC          : ")); Serial.println(MQTT_TOPIC);
  Serial.print(F("  INTERVAL       : ")); Serial.print(PUBLISH_INTERVAL_MS); Serial.println(F(" ms"));
  Serial.println(F("  KATEGORI (cm)  : 5 / 10 / 15 / 20 / 25 / 30 / 35 / 40"));
  Serial.println(F("  AKURAT bila    : tepat kategori ATAU -1 cm (mis. 9→10)"));
  Serial.println(F("  TIDAK akurat  : zona abu (mis. 6/7/8) → TIDAK publish"));
  Serial.println(F("================================================"));
}

bool initSensor() {
  Serial.println(F("[VL53L0X] Init I2C SDA=21 SCL=22 …"));
  Wire.begin(21, 22);
  delay(100);
  if (!lox.begin()) {
    Serial.println(F("[VL53L0X] ERROR: sensor tidak terdeteksi — cek wiring 3V3/GND/SDA/SCL"));
    return false;
  }
  lox.startRangeContinuous(50);
  Serial.println(F("[VL53L0X] OK"));
  return true;
}

/**
 * Baca jarak rata-rata (cm). Return -1 jika gagal.
 * Sensor di tutup menghadap ke bawah → jarak ke permukaan sampah.
 */
float readDistanceCm() {
  float sum = 0;
  int ok = 0;

  for (int i = 0; i < SENSOR_SAMPLES; i++) {
    if (!lox.isRangeComplete()) {
      delay(60);
    }
    if (lox.isRangeComplete()) {
      uint16_t mm = lox.readRange();
      if (!lox.timeoutOccurred() && mm > 0 && mm < 2000) {
        sum += (mm / 10.0f); // mm → cm
        ok++;
      }
    }
    delay(40);
  }

  if (ok == 0) return -1.0f;
  return sum / ok;
}

/**
 * Tinggi sampah mentah = clamp(40 - jarak, 0, 40)
 *
 * Kategori resmi: 5,10,15,20,25,30,35,40 cm
 * Aturan akurat (tesis):
 *   - tinggi bulat == kategori     → masuk kategori itu
 *   - tinggi bulat == kategori - 1 → naik ke kategori itu (contoh 9 → 10)
 *   - selain itu (contoh 6,7,8)    → TIDAK AKURAT (bukan 5 maupun 10)
 * Return: kategori cm, atau -1 jika tidak akurat. 0 = kosong akurat.
 */
int categorizeHeightCm(float tinggiRawCm) {
  if (tinggiRawCm <= 0.5f) return 0; // kosong

  int h = (int)lroundf(tinggiRawCm);
  if (h < 0) h = 0;
  if (h > (int)TINGGI_TONG_CM) h = (int)TINGGI_TONG_CM;

  for (int i = 0; i < KATEGORI_COUNT; i++) {
    int cat = KATEGORI_CM[i];
    if (h == cat || h == cat - 1) {
      return cat;
    }
  }
  return -1; // zona abu (mis. 6,7,8 atau 11–13, dst.)
}

/**
 * Persentase dari kategori (basis 40 cm).
 * Kategori >= 35 cm dianggap kritis (≥90%) agar auto-request ikut jalan.
 */
int percentFromKategori(int kategoriCm) {
  if (kategoriCm <= 0) return 0;
  int pct = clampInt((kategoriCm * 100) / (int)TINGGI_TONG_CM, 0, 100);
  if (kategoriCm >= 35 && pct < 90) pct = 90;
  if (kategoriCm >= 40) pct = 100;
  return pct;
}

void computeFill(float jarakCm, float& tinggiSampahCm, int& persentase) {
  if (jarakCm < 0) {
    tinggiSampahCm = 0;
    persentase = 0;
    return;
  }
  float jarak = clampFloat(jarakCm, 0.0f, TINGGI_TONG_CM + 5.0f);
  tinggiSampahCm = clampFloat(TINGGI_TONG_CM - jarak, 0.0f, MAX_PAYLOAD_CM);
  // persentase sementara dari mentah; diganti setelah kategorisasi di loop
  persentase = clampInt((int)lroundf((tinggiSampahCm / MAX_PAYLOAD_CM) * 100.0f), 0, 100);
}

void connectWifi() {
  Serial.print(F("[WiFi] Connecting to "));
  Serial.println(WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED) {
    delay(400);
    Serial.print('.');
    if (millis() - start > 45000UL) {
      Serial.println(F("\n[WiFi] TIMEOUT — cek SSID/password / 2.4GHz"));
      start = millis();
      WiFi.disconnect();
      delay(500);
      WiFi.begin(WIFI_SSID, WIFI_PASS);
    }
  }
  Serial.println();
  Serial.print(F("[WiFi] OK  IP="));
  Serial.println(WiFi.localIP());
}

bool ensureWifi() {
  if (WiFi.status() == WL_CONNECTED) return true;
  Serial.println(F("[WiFi] reconnect…"));
  connectWifi();
  return WiFi.status() == WL_CONNECTED;
}

bool connectMqtt() {
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setKeepAlive(60);
  mqtt.setSocketTimeout(20);
  mqtt.setBufferSize(512);

  String clientId = String("bingo-") + BIN_ID + "-" + String((uint32_t)ESP.getEfuseMac(), HEX);
  Serial.print(F("[MQTT] Connecting "));
  Serial.print(clientId);
  Serial.print(F(" → "));
  Serial.print(MQTT_HOST);
  Serial.print(F(":"));
  Serial.println(MQTT_PORT);

  bool ok = mqtt.connect(clientId.c_str(), MQTT_USER, MQTT_PASS);
  if (ok) {
    Serial.println(F("[MQTT] CONNECTED"));
    return true;
  }
  Serial.print(F("[MQTT] FAILED state="));
  Serial.println(mqtt.state());
  return false;
}

bool ensureMqtt() {
  if (mqtt.connected()) return true;
  if (!ensureWifi()) return false;
  return connectMqtt();
}

bool publishStatus(
  float tinggiRawCm,
  int kategoriCm,
  int persentase,
  float jarakCm,
  bool akurat
) {
  StaticJsonDocument<256> doc;
  doc["tinggi_sampah_cm"] = roundf(tinggiRawCm * 10.0f) / 10.0f;
  doc["tinggi_kategori_cm"] = kategoriCm;
  doc["akurasi"] = akurat;
  doc["persentase"] = persentase;
  doc["jarak_cm"] = roundf(jarakCm * 10.0f) / 10.0f;
  doc["bin_id"] = BIN_ID;
  doc["tinggi_tong_cm"] = TINGGI_TONG_CM;

  char payload[256];
  size_t n = serializeJson(doc, payload, sizeof(payload));
  if (n == 0) {
    Serial.println(F("[MQTT] serialize gagal"));
    return false;
  }

  Serial.println(F("---------- PUBLISH ----------"));
  Serial.print(F("  Topic  : ")); Serial.println(MQTT_TOPIC);
  Serial.print(F("  JSON   : ")); Serial.println(payload);
  Serial.print(F("  Jarak  : ")); Serial.print(jarakCm, 1); Serial.println(F(" cm"));
  Serial.print(F("  Mentah : ")); Serial.print(tinggiRawCm, 1); Serial.println(F(" cm"));
  if (akurat) {
    Serial.print(F("  Kategori: ")); Serial.print(kategoriCm); Serial.println(F(" cm (AKURAT)"));
  } else {
    Serial.println(F("  Kategori: TIDAK AKURAT — skip update app"));
  }
  Serial.print(F("  Fill   : ")); Serial.print(persentase); Serial.println(F(" %"));

  bool ok = mqtt.publish(MQTT_TOPIC, payload, false);
  if (ok) {
    publishCount++;
    Serial.print(F("[MQTT] OK #"));
    Serial.println(publishCount);
  } else {
    Serial.print(F("[MQTT] FAIL state="));
    Serial.println(mqtt.state());
  }
  Serial.println(F("-----------------------------"));
  return ok;
}

void setup() {
  Serial.begin(115200);
  delay(1200);

  snprintf(MQTT_TOPIC, sizeof(MQTT_TOPIC), "bingo/sensor/%s/status", BIN_ID);
  logBanner();

  initSensor();

  // HiveMQ Cloud TLS — setInsecure OK untuk demo/thesis (tanpa CA bundle)
  wifiClient.setInsecure();

  connectWifi();
  if (!connectMqtt()) {
    Serial.println(F("[WARN] MQTT belum connect — retry di loop"));
  }

  Serial.println(F("[READY] publish tiap interval"));
  lastPublishMs = 0;
}

void loop() {
  if (ensureMqtt()) {
    mqtt.loop();
  }

  unsigned long now = millis();
  if (now - lastPublishMs < PUBLISH_INTERVAL_MS) {
    delay(40);
    return;
  }
  lastPublishMs = now;

  float jarakCm = readDistanceCm();
  if (jarakCm < 0) {
    Serial.println(F("[VL53L0X] baca gagal — skip"));
    return;
  }

  float tinggiSampahCm = 0;
  int persentaseRaw = 0;
  computeFill(jarakCm, tinggiSampahCm, persentaseRaw);

  int kategoriCm = categorizeHeightCm(tinggiSampahCm);
  bool akurat = (kategoriCm >= 0);
  int persentase = akurat ? percentFromKategori(kategoriCm) : 0;

  Serial.print(F("[KATEGORI] mentah="));
  Serial.print(tinggiSampahCm, 1);
  Serial.print(F(" cm → "));
  if (akurat) {
    Serial.print(F("kategori "));
    Serial.print(kategoriCm);
    Serial.print(F(" cm (AKURAT) → "));
    Serial.print(persentase);
    Serial.println(F("%"));
  } else {
    Serial.println(F("TIDAK AKURAT (zona abu, mis. 6–8 cm) — tidak update app"));
  }

  if (!akurat) {
    // Jangan kirim nilai menyesatkan ke bridge/app
    return;
  }

  if (!ensureMqtt()) {
    Serial.println(F("[MQTT] skip — belum connected"));
    return;
  }

  publishStatus(tinggiSampahCm, kategoriCm, persentase, jarakCm, akurat);
}
