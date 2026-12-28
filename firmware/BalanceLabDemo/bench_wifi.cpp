#include "bench_wifi.h"

#include <Arduino.h>
#include <ArduinoJson.h>
#include <WebSocketsServer.h>
#include <WiFi.h>
#include <Preferences.h>
#include <algorithm>
#include <atomic>
#include <esp_random.h>
#include <freertos/queue.h>
#include <iterator>
#include <string.h>

extern bool applyRequest(const Request& request);

namespace {
// A single slot serializes Wi-Fi requests with the sensor loop. A timed-out
// pending request is cancelled under the same lock used to apply it.
SemaphoreHandle_t commandLock;
std::atomic<uint32_t> lastPong{0};
std::atomic<bool> disconnected{false};
Request pending{};
bool waiting = false;
bool accepted = false;

bool submit(const Request& request) {
  xSemaphoreTake(commandLock, portMAX_DELAY);
  pending = request;
  waiting = true;
  accepted = false;
  xSemaphoreGive(commandLock);
  const uint32_t start = millis();
  for (;;) {
    vTaskDelay(1);
    const bool expired = millis() - start >= 100;
    xSemaphoreTake(commandLock, portMAX_DELAY);
    if (expired) waiting = false;
    const bool done = !waiting;
    const bool result = accepted;
    xSemaphoreGive(commandLock);
    if (done) return result;
  }
}

const char* execute(JsonDocument& command) {
  const char* action = command["action"] | "";
  Request request{};
  if (!strcmp(action, "pid")) {
    const auto params = command["parameters"].as<JsonObjectConst>();
    if (!params["kp"].is<double>() || !params["ki"].is<double>() ||
        !params["kd"].is<double>()) return "Three numeric PID gains required.";
    request = {Action::Pid, params["kp"].as<double>(), params["ki"].as<double>(), params["kd"].as<double>()};
  } else if (!strcmp(action, "estop")) request.action = Action::Emergency;
  else if (!strcmp(action, "stop") || !strcmp(action, "disarm")) request.action = Action::Stop;
  else if (!strcmp(action, "reset")) request.action = Action::Reset;
  else if (!strcmp(action, "arm")) request.action = Action::Arm;
  else if (!strcmp(action, "start")) request.action = Action::Start;
  else return "Unsupported command.";
  return submit(request) ? nullptr : "Check Serial setup, PID limits, upright pose and state.";
}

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
      // One dashboard owns the applied gains and recording at a time.
      if (std::find(std::begin(streams), std::end(streams), Stream::Dashboard) != std::end(streams)) {
        webSocket.disconnect(client);
        return;
      }
      streams[client] = Stream::Dashboard;
    } else if (length == 6 && memcmp(payload, "/bench", length) == 0) {
      streams[client] = Stream::Bench;
    } else {
      webSocket.disconnect(client);
    }
    return;
  }
  if (type == WStype_PONG && streams[client] == Stream::Dashboard) lastPong = millis();
  if (type == WStype_DISCONNECTED) {
    if (streams[client] == Stream::Dashboard) {
      lastPong = 0;
      disconnected = true;
    }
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
  const char* error = streams[client] == Stream::Dashboard ? execute(command) : "Diagnostic stream only.";
  ack["ok"] = error == nullptr;
  if (error) ack["error"] = error;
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
  if (sample.ready && hasSubscribers(Stream::Dashboard)) {
    JsonDocument telemetry;
    telemetry["type"] = "telemetry";
    telemetry["timestamp_ms"] = sample.timestampMs;
    telemetry["angle_deg"] = sample.pitch;
    telemetry["target_deg"] = 0;
    telemetry["angular_velocity_dps"] = sample.rate;
    if (sample.vinMv) telemetry["battery_voltage"] = sample.vinMv / 1000.0f;
    telemetry["state"] = sample.state;
    telemetry["motor_left_pct"] = sample.leftDuty;
    telemetry["motor_right_pct"] = sample.rightDuty;
    sendToStream(Stream::Dashboard, telemetry);
  }
  if (!hasSubscribers(Stream::Bench)) return;
  JsonDocument bench;
  bench["type"] = "bench_reading";
  if (sample.vinMv) bench["battery_voltage"] = sample.vinMv / 1000.0f;
  bench["device_ms"] = sample.timestampMs;
  writeEncoder(bench["encoders"]["left"].to<JsonObject>(), sample.leftEncoder);
  writeEncoder(bench["encoders"]["right"].to<JsonObject>(), sample.rightEncoder);
  if (sample.ready) bench["imu"]["pitch_deg"] = sample.pitch;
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
  // Retain a device-generated credential for battery-only boots.
  Preferences credentials;
  if (credentials.begin("balancelab", false)) {
    String saved = credentials.getString("ap-pass", "");
    if (saved.length() == 22) saved.toCharArray(password, sizeof(password));
    else if (!credentials.putString("ap-pass", password)) Serial.println("Wi-Fi password is temporary.");
    credentials.end();
  } else Serial.println("Wi-Fi password is temporary.");
  if (!WiFi.softAP(ssid, password)) {
    Serial.println("Bench Wi-Fi startup failed. USB telemetry is still available.");
    WiFi.mode(WIFI_OFF);
    vTaskDelete(nullptr);
    return;
  }

  webSocket.onEvent(handleWebSocketEvent);
  webSocket.begin();
  webSocket.enableHeartbeat(200, 150, 2);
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

bool dashboardFresh() {
  const uint32_t pong = lastPong.load();
  return pong && millis() - pong < 600;
}

bool takeDisconnect() { return disconnected.exchange(false); }

void serviceCommands() {
  if (!commandLock || xSemaphoreTake(commandLock, 0) != pdTRUE) return;
  if (waiting) {
    accepted = applyRequest(pending);
    waiting = false;
  }
  xSemaphoreGive(commandLock);
}

void startBenchWiFi() {
  commandLock = xSemaphoreCreateMutex();
  if (!commandLock) return;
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
