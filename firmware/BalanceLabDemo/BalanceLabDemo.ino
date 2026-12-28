#include <Arduino.h>
#include <Wire.h>
#include <driver/gpio.h>
#include <esp_timer.h>

#include "dry_controller.h"
#include "bench_wifi.h"
#include "encoders.h"
#include "drive.h"
#include "motors.h"
#include "voltage.h"
#include "commissioning.h"

#ifndef CONFIG_IDF_TARGET_ESP32S3
#error "Select ESP32-S3"
#endif

namespace {
constexpr gpio_num_t kMotorInputs[] = {GPIO_NUM_11, GPIO_NUM_12, GPIO_NUM_13, GPIO_NUM_14};
constexpr uint8_t kSda = 8;
constexpr uint8_t kScl = 9;
constexpr uint8_t kIntStatus = 0x3A;
constexpr uint32_t kReportMs = 100;

dry_run::Controller controller;
Drive drive;
// GPIO7 and GPIO21 are spare labels. GPIO10 INT is unused with polled I2C.
constexpr uint8_t kBatteryPin = 4;
std::atomic<unsigned> measuredVin{0};
std::atomic<uint32_t> voltageAt{0};

void monitorVin(void*) {
  analogReadResolution(12);
  analogSetPinAttenuation(kBatteryPin, ADC_11db);
  for (;;) {
    uint32_t readings[16];
    for (auto& value : readings) {
      value = analogReadMilliVolts(kBatteryPin);
      vTaskDelay(pdMS_TO_TICKS(10));
    }
    measuredVin = vinMillivolts(readings);
    voltageAt = millis();
  }
}

uint32_t saturatedSince = 0;
uint8_t imuAddress = 0;
int64_t nextSampleUs = 0;
int64_t lastSampleUs = 0;
uint32_t lastDtUs = 0;
uint32_t maxLateUs = 0;
uint32_t lastReportMs = 0;

bool readRegisters(uint8_t address, uint8_t first, uint8_t* bytes, size_t count) {
  Wire.beginTransmission(address);
  Wire.write(first);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(address, count, true) != count) return false;
  for (size_t index = 0; index < count; ++index) bytes[index] = Wire.read();
  return true;
}

bool writeRegister(uint8_t address, uint8_t reg, uint8_t value) {
  Wire.beginTransmission(address);
  Wire.write(reg);
  Wire.write(value);
  return Wire.endTransmission() == 0;
}

uint8_t startImu() {
  if (!Wire.begin(kSda, kScl, 100000)) return 0;
  Wire.setTimeOut(3);
  for (uint8_t address : {0x68, 0x69}) {
    uint8_t id = 0;
    if (!readRegisters(address, 0x75, &id, 1) || id != 0x68) continue;
    if (!writeRegister(address, 0x6B, 0x01)) continue;  // Wake and use the X gyro PLL.
    delay(100);
    if (writeRegister(address, 0x1A, 0x03) &&          // Enable the low-pass filter.
        writeRegister(address, 0x19, 0x01) &&          // 500 Hz sensor samples.
        writeRegister(address, 0x1B, 0x00) &&          // +/-250 degrees/s.
        writeRegister(address, 0x1C, 0x00) &&          // +/-2 g.
        writeRegister(address, 0x38, 0x01)) return address;  // Data-ready status.
  }
  return 0;
}

int16_t readSigned(const uint8_t* value) {
  return static_cast<int16_t>((static_cast<uint16_t>(value[0]) << 8) | value[1]);
}

void sample(int64_t nowUs) {
  if (controller.phase == dry_run::Phase::Fault) return;
  if (nowUs < nextSampleUs) return;
  const auto lateUs = static_cast<uint32_t>(nowUs - nextSampleUs);
  maxLateUs = std::max(maxLateUs, lateUs);
  if (lateUs >= dry_run::kPeriodUs) {
    controller.fault("TIMING");
    return;
  }
  nextSampleUs += dry_run::kPeriodUs;
  lastDtUs = static_cast<uint32_t>(nowUs - lastSampleUs);
  lastSampleUs = nowUs;

  // INT_STATUS followed by accel, temperature and gyro in a single burst.
  uint8_t data[15];
  if (!readRegisters(imuAddress, kIntStatus, data, sizeof(data))) {
    controller.fault("IMU_IO");
    return;
  }
  if (!(data[0] & 1U)) {
    controller.fault("IMU_NO_DATA");
    return;
  }
  const int16_t raw[] = {readSigned(data + 1), readSigned(data + 3), readSigned(data + 5),
                         readSigned(data + 9), readSigned(data + 11), readSigned(data + 13)};
  for (int16_t reading : raw) {
    if (reading == INT16_MIN || reading == INT16_MAX) {
      controller.fault("IMU_CLIPPED");
      return;
    }
  }
  controller.update({raw[0] / 16384.0f, raw[1] / 16384.0f, raw[2] / 16384.0f,
                     raw[3] / 131.0f, raw[4] / 131.0f, raw[5] / 131.0f}, lastDtUs);
  if (esp_timer_get_time() >= nextSampleUs) controller.fault("TIMING");
}

void report(uint32_t nowMs) {
  if (nowMs - lastReportMs < kReportMs) return;
  lastReportMs = nowMs;
  Encoder wheels[2];
  readEncoders(wheels);
  const unsigned vin = nowMs - voltageAt.load() < 1000 ? measuredVin.load() : 0;
  publishBenchWiFi({static_cast<uint64_t>(lastSampleUs / 1000),
    {wheels[0].ticks, wheels[0].skipped, wheels[0].state},
    {wheels[1].ticks, wheels[1].skipped, wheels[1].state},
    controller.phase == dry_run::Phase::Ready, controller.pitchDeg, controller.rateDps,
    controller.requestPct, drive.label(), motors::left.load() * 100.f / 255, motors::right.load() * 100.f / 255, vin});
  char message[192];
  int count;
  if (controller.phase == dry_run::Phase::Ready) {
    count = snprintf(message, sizeof(message),
      "READY vin_mV=%u L=%lld R=%lld ms=%lu dt_us=%lu max_late_us=%lu pitch=%+.2f rate=%+.2f bias=%+.2f req_pct=%+.2f state=%s\n",
      vin, wheels[0].ticks, wheels[1].ticks, static_cast<unsigned long>(nowMs), static_cast<unsigned long>(lastDtUs),
      static_cast<unsigned long>(maxLateUs), controller.pitchDeg, controller.rateDps,
      controller.biasDps, controller.requestPct, drive.label());
  } else if (controller.phase == dry_run::Phase::Calibrating) {
    count = snprintf(message, sizeof(message), "CALIBRATING %u/%u hold upright and still req_pct=0.00 drive=OFF\n",
      controller.calibrationCount, dry_run::kCalibrationSamples);
  } else {
    count = snprintf(message, sizeof(message), "FAULT %s req_pct=0.00 drive=OFF max_late_us=%lu\n",
      controller.faultReason, static_cast<unsigned long>(maxLateUs));
  }
  if (count > 0 && static_cast<size_t>(count) < sizeof(message) && Serial.availableForWrite() >= count) {
    Serial.write(reinterpret_cast<const uint8_t*>(message), count);
  }
}
}  // namespace

void stopDrive(Drive::State state) {
  motors::write(0, 0);
  saturatedSince = 0;
  drive.state = state;
  controller.halt(state == Drive::Emergency);
  if (state == Drive::Disarmed) controller.resetRequest();
}

bool applyRequest(const Request& request) {
  const bool ready = controller.phase == dry_run::Phase::Ready && !motors::failed;
  switch (request.action) {
    case Action::Emergency: stopDrive(Drive::Emergency); return !motors::failed;
    case Action::Stop:
      if (drive.active() || drive.state == Drive::Disarmed) stopDrive(Drive::Disarmed);
      return !motors::failed;
    case Action::Reset:
      if (!ready || drive.active() || !drive.upright(controller.pitchDeg, controller.rateDps)) return false;
      drive.state = Drive::Disarmed;
      return controller.resetRequest();
    case Action::Pid:
      if (!ready || drive.state != Drive::Disarmed) return false;
      if (drive.limit && (request.kp <= 0 || request.kp > drive.maxP ||
          request.ki > drive.maxI || request.kd > drive.maxD)) return false;
      if (!controller.applyGains(request.kp, request.ki, request.kd)) return false;
      drive.tuned = drive.limit != 0;
      return true;
    case Action::Arm:
      return ready && dashboardFresh() && !controller.stopped &&
             drive.arm(millis(), controller.pitchDeg, controller.rateDps);
    case Action::Start:
      if (!ready || !dashboardFresh() || !drive.start(millis(), controller.pitchDeg, controller.rateDps)) return false;
      return controller.resetRequest();
  }
  return false;
}

// Local commissioning is deliberately volatile. Signs specify which input
// drives each wheel toward the direction of a positive measured lean.
void readSetup() {
  static char line[80];
  static size_t used = 0;
  if (!Serial.available()) return;
  const int c = Serial.read();
  if (c == '\r') return;
  if (c != '\n') {
    if (used < sizeof(line)) line[used++] = c;
    return;
  }
  if (used < sizeof(line) && !drive.active()) {
    line[used] = 0;
    int l, r, cap;
    float p, i, d;
    char extra;
    if (!strcmp(line, "f")) controller.fault("IMU_TEST");
    else if (!strcmp(line, "SAVE") || !strcmp(line, "CLEAR")) {
      const bool saved = !strcmp(line, "SAVE") ? saveSetup(drive) : clearSetup();
      if (saved) {
        Serial.println("Setup storage updated. Restarting disarmed.");
        Serial.flush();
        ESP.restart();
      }
      Serial.println("Storage operation failed or drive not configured.");
      lastSampleUs = esp_timer_get_time();
      nextSampleUs = lastSampleUs + dry_run::kPeriodUs;
    }
    else if (sscanf(line, "DRIVE %d %d %d %f %f %f %c", &l,&r,&cap,&p,&i,&d,&extra) == 6 &&
             drive.configure(l,r,cap,p,i,d)) {
      controller.outputLimit = cap;
      Serial.println("Drive configured. Apply reviewed PID gains before arming.");
    } else Serial.println("Setup rejected.");
  }
  used = 0;
}

void updateDrive(bool sampled) {
  const bool disconnected = takeDisconnect();
  if (disconnected) drive.tuned = false;
  const bool lost = disconnected || !dashboardFresh();
  if (lost && drive.active()) drive.tuned = false;
  if (motors::failed) controller.fault("PWM_WATCHDOG");
  if (!drive.active()) return;
  const uint32_t now = millis();
  drive.check(now, controller.pitchDeg, !lost);
  if (controller.phase != dry_run::Phase::Ready) drive.state = Drive::Emergency;
  if (!drive.active()) { stopDrive(drive.state); return; }
  if (drive.state != Drive::Running || !sampled) return;
  if (std::abs(controller.requestPct) >= drive.limit) {
    if (!saturatedSince) saturatedSince = now;
    if (now - saturatedSince >= 300) { stopDrive(Drive::Emergency); return; }
  } else saturatedSince = 0;
  const int duty = static_cast<int>(-controller.requestPct * 255 / 100);
  motors::write(drive.left * duty, drive.right * duty);
}

void setup() {
  for (gpio_num_t pin : kMotorInputs) {
    if (gpio_set_level(pin, 0) != ESP_OK || gpio_set_direction(pin, GPIO_MODE_OUTPUT) != ESP_OK) {
      controller.fault("DRIVER_GPIO");
    }
  }
  Serial.begin(115200);
  if (!motors::begin()) controller.fault("PWM_INIT");
  startEncoders();
  if (restoreSetup(drive)) {
    controller.outputLimit = drive.limit;
    Serial.printf("Restored signs %d %d, duty %d, PID maxima %.3f %.3f %.3f\n",
                  drive.left, drive.right, drive.limit, drive.maxP, drive.maxI, drive.maxD);
  }
  if (xTaskCreate(monitorVin, "GPIO4 VIN", 4096, nullptr, 1, nullptr) != pdPASS)
    Serial.println("VIN unavailable.");
  startBenchWiFi();
  delay(1500);
  imuAddress = startImu();
  if (!imuAddress) controller.fault("IMU_INIT");
  Serial.println(drive.limit ? "Disarmed. Apply PID in BalanceLab." : "Disarmed. USB DRIVE setup required.");
  lastSampleUs = esp_timer_get_time();
  nextSampleUs = lastSampleUs + dry_run::kPeriodUs;
}

void loop() {
  readSetup();
  const int64_t previous = lastSampleUs;
  sample(esp_timer_get_time());
  updateDrive(lastSampleUs != previous);
  serviceCommands();
  report(millis());
  delay(1);
}
