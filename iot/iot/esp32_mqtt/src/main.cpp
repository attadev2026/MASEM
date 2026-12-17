#include <Arduino.h>
#include <PubSubClient.h>
#include <PZEM004Tv30.h>
#include <WiFi.h>
#include <time.h>

#include "secrets.h"

namespace {
constexpr unsigned long READING_INTERVAL_MS = 5000;
constexpr time_t MIN_VALID_EPOCH = 1704067200;

HardwareSerial pzemSerial(2);
PZEM004Tv30 meter(pzemSerial, PZEM_RX_PIN, PZEM_TX_PIN);
WiFiClient networkClient;
PubSubClient mqtt(networkClient);
unsigned long lastReadingAt = 0;
String topic;

bool validMeasurement(float value) {
  return isfinite(value) && value >= 0;
}

void connectWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.printf("Connecting to Wi-Fi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.printf("\nWi-Fi connected; IP address: %s\n",
                WiFi.localIP().toString().c_str());
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");
}

void connectMqtt() {
  while (!mqtt.connected()) {
    Serial.printf("Connecting to MQTT broker %s:%d\n", MQTT_HOST, MQTT_PORT);
    if (mqtt.connect(MASEM_DEVICE_ID, MQTT_USERNAME, MQTT_PASSWORD)) {
      Serial.println("MQTT connected.");
      return;
    }
    Serial.printf("MQTT connection failed (state %d); retrying.\n",
                  mqtt.state());
    delay(3000);
  }
}

bool readTimestamp(char *buffer, size_t bufferSize) {
  const time_t now = time(nullptr);
  if (now < MIN_VALID_EPOCH) {
    return false;
  }

  struct tm utc;
  if (gmtime_r(&now, &utc) == nullptr) {
    return false;
  }
  return strftime(buffer, bufferSize, "%Y-%m-%dT%H:%M:%SZ", &utc) > 0;
}

void publishReading() {
  const float voltageV = meter.voltage();
  const float currentA = meter.current();
  const float powerW = meter.power();
  const float energyKwh = meter.energy();

  if (!validMeasurement(powerW)) {
    Serial.println("Meter power reading is unavailable; skipping telemetry.");
    return;
  }

  char measuredAt[25];
  if (!readTimestamp(measuredAt, sizeof(measuredAt))) {
    Serial.println("Clock is not synchronized; skipping telemetry.");
    return;
  }

  char payload[256];
  const bool allMeasurementsValid =
      validMeasurement(voltageV) && validMeasurement(currentA) &&
      validMeasurement(energyKwh);
  const int payloadLength = snprintf(
      payload, sizeof(payload),
      "{\"measuredAt\":\"%s\",\"voltageV\":%s,\"currentA\":%s,"
      "\"powerKw\":%.6f,\"energyKwh\":%s,\"quality\":\"%s\"}",
      measuredAt,
      validMeasurement(voltageV) ? String(voltageV, 2).c_str() : "null",
      validMeasurement(currentA) ? String(currentA, 3).c_str() : "null",
      powerW / 1000.0f,
      validMeasurement(energyKwh) ? String(energyKwh, 3).c_str() : "null",
      allMeasurementsValid ? "valid" : "estimated");

  if (payloadLength <= 0 ||
      static_cast<size_t>(payloadLength) >= sizeof(payload)) {
    Serial.println("Telemetry payload could not be formatted.");
    return;
  }

  if (!mqtt.publish(topic.c_str(), payload, false)) {
    Serial.println("Telemetry publish failed.");
    return;
  }
  Serial.printf("Published meter reading: %s\n", payload);
}
}  // namespace

void setup() {
  Serial.begin(115200);
  topic = "masem/v1/sites/" MASEM_SITE_SLUG "/devices/" MASEM_DEVICE_ID
          "/telemetry";
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setKeepAlive(30);
  mqtt.setBufferSize(512);

  connectWifi();
  connectMqtt();
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    connectWifi();
  }
  if (!mqtt.connected()) {
    connectMqtt();
  }
  mqtt.loop();

  const unsigned long now = millis();
  if (now - lastReadingAt >= READING_INTERVAL_MS) {
    lastReadingAt = now;
    publishReading();
  }
  delay(10);
}
