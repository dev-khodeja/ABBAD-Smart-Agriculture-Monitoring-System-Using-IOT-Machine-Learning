// ESP32-S3 camera + soil sensor -> ABAAD server
#include <Arduino.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <Preferences.h>
#include "esp_camera.h"

// ---------- User config ----------
const char* WIFI_SSID  = "ESP32";
const char* WIFI_PASS  = "12345678";
const char* SERVER_BASE = "http://192.168.137.1:5000";  // laptop hotspot IP + port
const char* DEVICE_KEY = "ec70a4ec350ad3534f15547ad25aa87b";    // same as DEVICE_KEY in server .env

const unsigned long IMAGE_INTERVAL_MS   = 3000;  // time between images
const unsigned long READING_INTERVAL_MS = 5000;  // time between soil posts
const bool CAM_VFLIP   = false;                  // flip if image is upside down
const bool CAM_HMIRROR = false;

// ---------- Soil sensor ----------
const int SOIL_PIN = 2;
int rawDry = 2500;  // in air
int rawWet = 1050;  // in water
Preferences prefs;

// ---------- Camera pins (ESP32-S3 EYE style) ----------
#define PWDN_GPIO_NUM   -1
#define RESET_GPIO_NUM  -1
#define XCLK_GPIO_NUM   15
#define SIOD_GPIO_NUM   4
#define SIOC_GPIO_NUM   5
#define Y9_GPIO_NUM     16
#define Y8_GPIO_NUM     17
#define Y7_GPIO_NUM     18
#define Y6_GPIO_NUM     12
#define Y5_GPIO_NUM     10
#define Y4_GPIO_NUM     8
#define Y3_GPIO_NUM     9
#define Y2_GPIO_NUM     11
#define VSYNC_GPIO_NUM  6
#define HREF_GPIO_NUM   7
#define PCLK_GPIO_NUM   13

unsigned long lastImage = 0;
unsigned long lastReading = 0;

// Declared before any function so Arduino's auto-generated prototypes can use it
struct SoilData {
  int raw;
  int pct;     // -1 if fault
  float volt;
  bool ok;
  const char* msg;
};

// ---------- Camera ----------
bool initCamera() {
  camera_config_t c = {};
  c.ledc_channel = LEDC_CHANNEL_0;
  c.ledc_timer   = LEDC_TIMER_0;
  c.pin_d0 = Y2_GPIO_NUM;
  c.pin_d1 = Y3_GPIO_NUM;
  c.pin_d2 = Y4_GPIO_NUM;
  c.pin_d3 = Y5_GPIO_NUM;
  c.pin_d4 = Y6_GPIO_NUM;
  c.pin_d5 = Y7_GPIO_NUM;
  c.pin_d6 = Y8_GPIO_NUM;
  c.pin_d7 = Y9_GPIO_NUM;
  c.pin_xclk = XCLK_GPIO_NUM;
  c.pin_pclk = PCLK_GPIO_NUM;
  c.pin_vsync = VSYNC_GPIO_NUM;
  c.pin_href = HREF_GPIO_NUM;
  c.pin_sccb_sda = SIOD_GPIO_NUM;
  c.pin_sccb_scl = SIOC_GPIO_NUM;
  c.pin_pwdn = PWDN_GPIO_NUM;
  c.pin_reset = RESET_GPIO_NUM;
  c.xclk_freq_hz = 20000000;
  c.pixel_format = PIXFORMAT_JPEG;
  c.grab_mode = CAMERA_GRAB_LATEST;

  if (psramFound()) {
    c.frame_size = FRAMESIZE_SVGA;  // 800x600
    c.jpeg_quality = 12;
    c.fb_count = 2;
    c.fb_location = CAMERA_FB_IN_PSRAM;
  } else {
    Serial.println("No PSRAM, using small frames");
    c.frame_size = FRAMESIZE_QVGA;
    c.jpeg_quality = 14;
    c.fb_count = 1;
    c.fb_location = CAMERA_FB_IN_DRAM;
  }

  esp_err_t err = esp_camera_init(&c);
  if (err != ESP_OK) {
    Serial.printf("Camera init failed: 0x%x\n", err);
    return false;
  }
  sensor_t* s = esp_camera_sensor_get();
  if (s) {
    s->set_vflip(s, CAM_VFLIP ? 1 : 0);
    s->set_hmirror(s, CAM_HMIRROR ? 1 : 0);
  }
  return true;
}

// ---------- Soil ----------
SoilData readSoil() {
  long sum = 0, sumMv = 0;
  int minV = 4095, maxV = 0;
  for (int i = 0; i < 16; i++) {
    int v = analogRead(SOIL_PIN);
    sum += v;
    sumMv += analogReadMilliVolts(SOIL_PIN);
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
    delay(5);
  }
  SoilData d;
  d.raw = sum / 16;
  d.volt = (sumMv / 16.0) / 1000.0;
  d.ok = true;
  d.msg = "OK";
  d.pct = -1;

  if (d.raw < 400) { d.ok = false; d.msg = "FAULT: low, check GND/power"; }
  else if (d.raw > 3600) { d.ok = false; d.msg = "FAULT: high, no signal"; }
  else if ((maxV - minV) > 150) { d.ok = false; d.msg = "FAULT: unstable"; }
  else if (abs(rawDry - rawWet) < 200) { d.ok = false; d.msg = "WARN: not calibrated"; }

  if (d.ok) {
    float p = (float)(rawDry - d.raw) * 100.0 / (rawDry - rawWet);
    d.pct = constrain((int)(p + 0.5), 0, 100);
  }
  return d;
}

void handleSerial(int raw) {
  if (!Serial.available()) return;
  char c = Serial.read();
  if (c == 'd') {
    rawDry = raw;
    prefs.putInt("dry", rawDry);
    Serial.printf("Dry saved: %d\n", rawDry);
  } else if (c == 'w') {
    rawWet = raw;
    prefs.putInt("wet", rawWet);
    Serial.printf("Wet saved: %d\n", rawWet);
  } else if (c == 'r') {
    prefs.clear();
    rawDry = 2500;
    rawWet = 1050;
    Serial.println("Calibration reset");
  }
}

// ---------- WiFi ----------
void connectWiFi() {
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("WiFi connecting");
  unsigned long t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 20000) {
    delay(500);
    Serial.print(".");
  }
  Serial.println();
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("WiFi OK, IP: ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("WiFi failed");
  }
}

// ---------- Server calls ----------
bool sendReading(const SoilData& soil) {
  HTTPClient http;
  http.begin(String(SERVER_BASE) + "/api/iot/reading");
  http.setTimeout(8000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-key", DEVICE_KEY);
  String body = "{\"soilRaw\":" + String(soil.raw) +
                ",\"soilPercent\":" + String(soil.pct) + "}";
  int code = http.POST(body);
  http.end();
  Serial.printf("Reading code: %d\n", code);
  return code >= 200 && code < 300;
}

bool sendImage(camera_fb_t* fb) {
  HTTPClient http;
  http.begin(String(SERVER_BASE) + "/api/iot/image");
  http.setTimeout(10000);
  http.addHeader("Content-Type", "image/jpeg");
  http.addHeader("x-device-key", DEVICE_KEY);
  int code = http.POST(fb->buf, fb->len);
  http.end();
  Serial.printf("Image code: %d\n", code);
  return code >= 200 && code < 300;
}

// ---------- Main ----------
void setup() {
  Serial.begin(115200);
  delay(2000);
  Serial.println("Krishi device start");

  analogReadResolution(12);
  analogSetPinAttenuation(SOIL_PIN, ADC_11db);
  prefs.begin("soil", false);
  rawDry = prefs.getInt("dry", rawDry);
  rawWet = prefs.getInt("wet", rawWet);
  Serial.printf("Soil dry=%d wet=%d\n", rawDry, rawWet);
  Serial.println("Serial cmds: d=dry, w=wet, r=reset");

  if (!initCamera()) {
    Serial.println("Restarting in 5s");
    delay(5000);
    ESP.restart();
  }
  Serial.println("Camera OK");

  connectWiFi();
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi lost, reconnecting");
    WiFi.disconnect();
    connectWiFi();
    if (WiFi.status() != WL_CONNECTED) {
      delay(3000);
      return;
    }
  }

  unsigned long now = millis();

  if (now - lastReading >= READING_INTERVAL_MS) {
    lastReading = now;
    SoilData soil = readSoil();
    handleSerial(soil.raw);
    Serial.printf("soil raw=%d volt=%.2fV pct=%d %s\n",
                  soil.raw, soil.volt, soil.pct, soil.msg);
    if (soil.ok) {
      sendReading(soil);
    } else {
      Serial.println("Soil fault, skip send");
    }
  }

  if (now - lastImage >= IMAGE_INTERVAL_MS) {
    lastImage = now;
    camera_fb_t* fb = esp_camera_fb_get();
    if (!fb) {
      Serial.println("Capture failed");
      return;
    }
    bool ok = sendImage(fb);
    esp_camera_fb_return(fb);
    Serial.println(ok ? "Image sent" : "Image failed");
  }

  delay(20);
}