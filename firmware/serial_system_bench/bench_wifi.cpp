#include "bench_wifi.h"

#include <Arduino.h>
#include <ArduinoJson.h>
#include <WebSocketsServer.h>
#include <WiFi.h>
#include <algorithm>
#include <esp_random.h>
#include <freertos/queue.h>
#include <iterator>
#include <string.h>

namespace {
constexpr uint16_t kWebSocketPort = 81;
constexpr size_t kMaxCommandBytes = 512;
enum class Stream { None, Dashboard, Bench };
Stream streams[WEBSOCKETS_SERVER_CLIENT_MAX] = {};
WebSocketsServer webSocket(kWebSocketPort);
QueueHandle_t latestSample = nullptr;

void handleWebSocketEvent(uint8_t client, WStype_t type, uint8_t* payload, size_t length) {
  if (type == WStype_CONNECTED) {
    if ((length == 1 && memcmp(payload, "/", length) == 0) ||
        (length == 3 && memcmp(payload, "/ws", length) == 0)) {
      streams[client] = Stream::Dashboard;
    } else if (length == 6 && memcmp(payload, "/bench", length) == 0) {
      streams[client] = Stream::Bench;
    } else {
      webSocket.disconnect(client);
    }
    return;
  }
  if (type == WStype_DISCONNECTED) {
    streams[client] = Stream::None;
    return;
  }
  if (type != WStype_TEXT || length == 0 || length > kMaxCommandBytes) {
    return;
  }

  JsonDocument command;
  if (deserializeJson(command, payload, length)) {
    return;
  }
  const char* messageType = command["type"];
  if (!messageType || strcmp(messageType, "command") != 0 || !command["id"].is<uint32_t>()) {
    return;
  }
  JsonDocument ack;
  ack["type"] = "ack";
  ack["id"] = command["id"].as<uint32_t>();
  ack["ok"] = false;
  ack["error"] = "Bench motor tests use the physical BOOT button.";
  char message[128];
  const size_t size = serializeJson(ack, message, sizeof(message));
  webSocket.sendTXT(client, message, size);
}

void sendToStream(Stream stream, const JsonDocument& data) {
  char message[512];
  const size_t size = serializeJson(data, message, sizeof(message));
  if (size >= sizeof(message)) {
    return;
  }
  for (uint8_t client = 0; client < WEBSOCKETS_SERVER_CLIENT_MAX; ++client) {
    if (streams[client] == stream) {
      webSocket.sendTXT(client, message, size);
    }
  }
}

void writeEncoder(JsonObject out, const BenchWheelReading& wheel) {
  const char* const ab[] = {"00", "01", "10", "11"};
  out["ticks"] = wheel.ticks;
  out["skipped"] = wheel.skipped;
  out["ab"] = ab[wheel.ab];
}

bool hasSubscribers(Stream stream) {
  return std::find(std::begin(streams), std::end(streams), stream) != std::end(streams);
}

void sendSample(const BenchTelemetry& sample) {
  const auto& imu = sample.imu;
  const bool pitchValid = sample.imuAvailable && (imu.ax != 0 || imu.ay != 0 || imu.az != 0);
  if (pitchValid && hasSubscribers(Stream::Dashboard)) {
    JsonDocument telemetry;
    telemetry["type"] = "telemetry";
    telemetry["timestamp_ms"] = sample.timestampMs;
    telemetry["angle_deg"] = imu.pitch;
    telemetry["target_deg"] = 0;
    telemetry["angular_velocity_dps"] = imu.gyroY;
    telemetry["battery_voltage"] = sample.batteryVoltage;
    if (sample.pwmReady) {
      telemetry["motor_left_pct"] = sample.leftPwm;
      telemetry["motor_right_pct"] = sample.rightPwm;
    }
    telemetry["state"] = "DISARMED";
    sendToStream(Stream::Dashboard, telemetry);
  }
  if (!hasSubscribers(Stream::Bench)) {
    return;
  }
  JsonDocument bench;
  bench["type"] = "bench_reading";
  bench["device_ms"] = sample.timestampMs;
  bench["battery_voltage"] = sample.batteryVoltage;
  writeEncoder(bench["encoders"]["left"].to<JsonObject>(), sample.leftEncoder);
  writeEncoder(bench["encoders"]["right"].to<JsonObject>(), sample.rightEncoder);
  bench["next_test"] = nullptr;
  if (sample.pwmReady) {
    const char* const tests[] = {"L+", "L-", "R+", "R-"};
    bench[sample.pulseActive ? "motor_test" : "next_test"] = tests[sample.test];
    bench["motor_pwm_pct"]["left"] = sample.leftPwm;
    bench["motor_pwm_pct"]["right"] = sample.rightPwm;
  }
  if (sample.imuAvailable) {
    bench["imu"]["pitch_deg"] = nullptr;
    if (pitchValid) {
      bench["imu"]["pitch_deg"] = imu.pitch;
    }
    bench["imu"]["acceleration_g"]["x"] = imu.ax;
    bench["imu"]["acceleration_g"]["y"] = imu.ay;
    bench["imu"]["acceleration_g"]["z"] = imu.az;
    bench["imu"]["gyro_dps"]["x"] = imu.gyroX;
    bench["imu"]["gyro_dps"]["y"] = imu.gyroY;
    bench["imu"]["gyro_dps"]["z"] = imu.gyroZ;
  }
  sendToStream(Stream::Bench, bench);
}

void wifiTask(void*) {
  const uint64_t chipId = ESP.getEfuseMac();
  char ssid[24];
  snprintf(ssid, sizeof(ssid), "BalanceLab-%06lX", static_cast<unsigned long>(chipId & 0xFFFFFF));
  WiFi.mode(WIFI_AP);
  char password[24];
  snprintf(password, sizeof(password), "bench-%08lx%08lx",
           static_cast<unsigned long>(esp_random()), static_cast<unsigned long>(esp_random()));
  if (!WiFi.softAP(ssid, password)) {
    Serial.println("Bench Wi-Fi startup failed. USB telemetry is still available.");
    WiFi.mode(WIFI_OFF);
    vTaskDelete(nullptr);
    return;
  }

  webSocket.onEvent(handleWebSocketEvent);
  webSocket.begin();
  webSocket.enableHeartbeat(5000, 2000, 2);
  Serial.printf("Wi-Fi SSID: %s\nWi-Fi password: %s\nWebSocket endpoint: ws://%s:%u/ws\n",
                ssid, password, WiFi.softAPIP().toString().c_str(), static_cast<unsigned>(kWebSocketPort));
  for (;;) {
    webSocket.loop();
    BenchTelemetry sample;
    if (xQueueReceive(latestSample, &sample, 0) == pdPASS) {
      sendSample(sample);
    }
    vTaskDelay(pdMS_TO_TICKS(10));
  }
}
}  // namespace

void startBenchWiFi() {
  latestSample = xQueueCreate(1, sizeof(BenchTelemetry));
  if (latestSample == nullptr) {
    Serial.println("Bench Wi-Fi could not allocate its telemetry queue.");
    return;
  }
  if (xTaskCreate(wifiTask, "bench Wi-Fi", 8192, nullptr, tskIDLE_PRIORITY + 1, nullptr) != pdPASS) {
    vQueueDelete(latestSample);
    latestSample = nullptr;
    Serial.println("Bench Wi-Fi task unavailable.");
  }
}

void publishBenchWiFi(const BenchTelemetry& sample) {
  if (latestSample != nullptr) {
    xQueueOverwrite(latestSample, &sample);
  }
}
