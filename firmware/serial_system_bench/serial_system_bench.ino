#include <Arduino.h>
#include <Wire.h>
#include <algorithm>
#include <esp_timer.h>
#include <math.h>
#include <soc/gpio_reg.h>
#include "bench_wifi.h"

#if !defined(CONFIG_IDF_TARGET_ESP32S3)
#error "Select an ESP32-S3 board in Arduino IDE."
#endif

constexpr uint8_t kSdaPin = 8;
constexpr uint8_t kSclPin = 9;
constexpr uint8_t kBootPin = 0;
constexpr uint8_t kBatterySensePin = 5;
constexpr float kBatteryDividerMultiplier = (100.0f + 20.0f) / 20.0f;
constexpr size_t kBatterySampleCount = 16;
constexpr size_t kBatteryTrimCount = 2;
constexpr uint8_t kMotorPins[] = {11, 12, 13, 14};  // M1A, M1B, M2A, M2B
constexpr uint8_t kPwmResolutionBits = 8;
constexpr uint32_t kPwmHz = 10000;
constexpr uint32_t kPulseMs = 2000;
constexpr uint32_t kRestMs = 400;
constexpr uint32_t kButtonDebounceMs = 30;
constexpr uint32_t kButtonHoldMs = 1800;
constexpr uint32_t kButtonHoldLimitMs = 5000;
constexpr uint32_t kMonitorReportMs = 200;
constexpr uint32_t kSampleMs = 100;

enum class OutputMode { Monitor, GyroPlot, EncoderPlot, EncoderSignalPlot, Csv };
constexpr OutputMode kOutputMode = OutputMode::Monitor;
constexpr bool kEnableWiFi = true;  // Direct access point in Monitor mode.
constexpr bool kCapturePulse = kOutputMode == OutputMode::EncoderPlot || kOutputMode == OutputMode::Csv;
constexpr bool kCaptureSignalTrace = kOutputMode == OutputMode::EncoderSignalPlot;
constexpr uint8_t kSignalPlotDutyPercent = 15;
constexpr uint8_t kDutyPercent = kCaptureSignalTrace ? kSignalPlotDutyPercent : 20;
constexpr uint8_t kDuty = 255 * kDutyPercent / 100;

struct Encoder {
  uint8_t pinA;
  uint8_t pinB;
  uint8_t state = 0;
  int64_t ticks = 0;
  uint32_t skipped = 0;
};

struct EncoderSample {
  uint32_t timeMs;
  int64_t leftTicks;
  int64_t rightTicks;
};

struct MonitorDrive {
  uint8_t test;
  bool active;
  bool ready;
};

Encoder encoders[] = {{15, 16}, {17, 18}};
portMUX_TYPE encoderLock = portMUX_INITIALIZER_UNLOCKED;
// Positive tick sequence (A/B): 00 -> 01 -> 11 -> 10 -> 00.
DRAM_ATTR const int8_t kTransition[] = {
    0, +1, -1, 0,
   -1,  0,  0, +1,
   +1,  0,  0, -1,
    0, -1, +1, 0,
};

bool pwmReady = false;
bool pulseActive = false;
uint8_t nextTest = 0;
MonitorDrive monitorDrive = {};
bool monitorTaskRunning = false;
bool rawButtonPressed = false;
bool buttonPressed = false;
bool holdCanStartPulse = false;
uint32_t buttonChangedAt = 0;
uint32_t buttonPressedAt = 0;
uint32_t pulseStartedAt = 0;
uint32_t pulseEndedAt = 0;
uint32_t lastReportAt = 0;
uint8_t mpuAddress = 0;
Encoder pulseStart[2];
EncoderSample pulseSamples[kPulseMs / kSampleMs + 2];
size_t pulseSampleCount = 0;
bool signalTraceActive = false;
uint32_t signalTrace[32];
size_t signalTraceCount = 0;

uint8_t IRAM_ATTR readEncoderState(const Encoder& encoder, uint32_t pins) {
  return (((pins >> encoder.pinA) & 1U) << 1) | ((pins >> encoder.pinB) & 1U);
}

void IRAM_ATTR encoderEdge(void* arg) {
  auto& encoder = *static_cast<Encoder*>(arg);
  portENTER_CRITICAL_ISR(&encoderLock);
  const uint32_t pins = REG_READ(GPIO_IN_REG);  // Read all four signals together.
  const uint8_t next = readEncoderState(encoder, pins);
  if ((encoder.state ^ next) == 3) {
    ++encoder.skipped;
  }
  encoder.ticks += kTransition[(encoder.state << 2) | next];
  encoder.state = next;
  if (kCaptureSignalTrace && signalTraceActive &&
      signalTraceCount < sizeof(signalTrace) / sizeof(signalTrace[0])) {
    signalTrace[signalTraceCount++] = pins;
  }
  portEXIT_CRITICAL_ISR(&encoderLock);
}

void readEncoders(Encoder (&readings)[2]) {
  portENTER_CRITICAL(&encoderLock);
  readings[0] = encoders[0];
  readings[1] = encoders[1];
  portEXIT_CRITICAL(&encoderLock);
}

void updateMonitorDrive() {
  if (kOutputMode == OutputMode::Monitor) {
    portENTER_CRITICAL(&encoderLock);
    monitorDrive = {nextTest, pulseActive, pwmReady};
    portEXIT_CRITICAL(&encoderLock);
  }
}

bool readRegisters(uint8_t address, uint8_t first, uint8_t* bytes, size_t size) {
  Wire.beginTransmission(address);
  Wire.write(first);
  if (Wire.endTransmission(false) != 0 || Wire.requestFrom(address, size) != size) {
    return false;
  }
  for (size_t i = 0; i < size; ++i) {
    bytes[i] = static_cast<uint8_t>(Wire.read());
  }
  return true;
}

uint8_t startImu() {
  if (!Wire.begin(kSdaPin, kSclPin, 100000)) {
    return 0;
  }
  Wire.setTimeOut(20);
  const uint8_t addresses[] = {0x68, 0x69};
  for (uint8_t address : addresses) {
    uint8_t identity = 0;
    if (!readRegisters(address, 0x75, &identity, 1) || identity != 0x68) {
      continue;
    }
    // Wake the MPU6050 and reset its gyro/accelerometer ranges to +/-250 dps and +/-2 g.
    Wire.beginTransmission(address);
    Wire.write(0x6B);
    Wire.write(0x00);
    if (Wire.endTransmission() != 0) {
      continue;
    }
    Wire.beginTransmission(address);
    Wire.write(0x1B);
    Wire.write(0x00);
    Wire.write(0x00);
    if (Wire.endTransmission() == 0) {
      return address;
    }
  }
  return 0;
}

int16_t signedSample(const uint8_t* bytes) {
  const uint16_t packed = (static_cast<uint16_t>(bytes[0]) << 8) | bytes[1];
  return static_cast<int16_t>(packed);
}

void printEncoderSample(const EncoderSample& sample) {
  if (kOutputMode == OutputMode::Csv) {
    Serial.printf("%lu,%lld,%lld", static_cast<unsigned long>(sample.timeMs),
                  static_cast<long long>(sample.leftTicks), static_cast<long long>(sample.rightTicks));
  } else {
    Serial.printf("left_ticks:%lld,right_ticks:%lld\n",
                  static_cast<long long>(sample.leftTicks), static_cast<long long>(sample.rightTicks));
  }
}

float readBatteryVoltage() {
  int32_t samples[kBatterySampleCount];
  for (size_t index = 0; index < kBatterySampleCount; ++index) {
    samples[index] = analogReadMilliVolts(kBatterySensePin);
    delay(2);
  }
  std::sort(samples, samples + kBatterySampleCount);
  int32_t totalMillivolts = 0;
  for (size_t index = kBatteryTrimCount; index < kBatterySampleCount - kBatteryTrimCount; ++index) {
    totalMillivolts += samples[index];
  }
  constexpr size_t retainedSamples = kBatterySampleCount - 2 * kBatteryTrimCount;
  return totalMillivolts * kBatteryDividerMultiplier / (1000.0f * retainedSamples);
}

void printMonitorStatus(const char* imuText, float batteryVoltage, const BenchImuReading* imu) {
  portENTER_CRITICAL(&encoderLock);
  const MonitorDrive drive = monitorDrive;
  const Encoder left = encoders[0];
  const Encoder right = encoders[1];
  portEXIT_CRITICAL(&encoderLock);

  char status[16] = "PWM disabled";
  char pwm[40] = "";
  float leftPwm = 0.0f;
  float rightPwm = 0.0f;
  if (drive.ready) {
    snprintf(status, sizeof(status), "%s %c%c", drive.active ? "Running" : "Next",
             drive.test < 2 ? 'L' : 'R', drive.test % 2 == 0 ? '+' : '-');
    constexpr float dutyPct = 100.0f * kDuty / ((1U << kPwmResolutionBits) - 1U);
    const float signedPct = drive.test % 2 == 0 ? dutyPct : -dutyPct;
    leftPwm = drive.active && drive.test < 2 ? signedPct : 0.0f;
    rightPwm = drive.active && drive.test >= 2 ? signedPct : 0.0f;
    snprintf(pwm, sizeof(pwm), "PWM L=%.1f%% R=%.1f%% | ", leftPwm, rightPwm);
  }
  if (kEnableWiFi) {
    publishBenchWiFi({
        static_cast<uint64_t>(esp_timer_get_time() / 1000),
        {left.ticks, left.skipped, left.state}, {right.ticks, right.skipped, right.state},
        batteryVoltage, drive.ready, leftPwm, rightPwm, drive.active, drive.test,
        imu != nullptr, imu ? *imu : BenchImuReading{},
    });
  }
  // Send a whole line in one serial write so it stays intact beside pulse summaries.
  Serial.printf("%s | L=%lld AB=%u%u skipped=%lu | R=%lld AB=%u%u skipped=%lu | %s%s | Battery=%.2f V\n",
                status, static_cast<long long>(left.ticks), left.state >> 1U, left.state & 1U,
                static_cast<unsigned long>(left.skipped), static_cast<long long>(right.ticks),
                right.state >> 1U, right.state & 1U, static_cast<unsigned long>(right.skipped), pwm, imuText,
                batteryVoltage);
}

void printStatus(uint32_t now) {
  const float batteryVoltage = kOutputMode == OutputMode::Monitor ? readBatteryVoltage() : 0.0f;
  if (kCapturePulse) {
    Encoder readings[2];
    readEncoders(readings);
    printEncoderSample({now, readings[0].ticks, readings[1].ticks});
    if (kOutputMode == OutputMode::EncoderPlot) {
      return;
    }
  }

  uint8_t bytes[14];
  if (mpuAddress && readRegisters(mpuAddress, 0x3B, bytes, sizeof(bytes))) {
    const float ax = signedSample(bytes) / 16384.0f;
    const float ay = signedSample(bytes + 2) / 16384.0f;
    const float az = signedSample(bytes + 4) / 16384.0f;
    const float pitch = atan2f(-ax, sqrtf(ay * ay + az * az)) * RAD_TO_DEG;
    const float gyroX = signedSample(bytes + 8) / 131.0f;
    const float gyroY = signedSample(bytes + 10) / 131.0f;
    const float gyroZ = signedSample(bytes + 12) / 131.0f;
    switch (kOutputMode) {
      case OutputMode::Monitor: {
        const BenchImuReading imu{ax, ay, az, pitch, gyroX, gyroY, gyroZ};
        char imuText[128];
        snprintf(imuText, sizeof(imuText), "IMU ax=%.2f ay=%.2f az=%.2f g pitch=%.1f deg | gyro X=%.1f Y=%.1f Z=%.1f deg/s",
                 ax, ay, az, pitch, gyroX, gyroY, gyroZ);
        printMonitorStatus(imuText, batteryVoltage, &imu);
        break;
      }
      case OutputMode::GyroPlot:
        Serial.printf("gyro_x_dps:%.2f,gyro_y_dps:%.2f,gyro_z_dps:%.2f\n", gyroX, gyroY, gyroZ);
        break;
      case OutputMode::Csv:
        Serial.printf(",%.2f,%.2f,%.2f,%.2f,\n", pitch, gyroX, gyroY, gyroZ);
        break;
      case OutputMode::EncoderPlot:
      case OutputMode::EncoderSignalPlot:
        break;
    }
  } else if (kOutputMode == OutputMode::Csv) {
    Serial.println(",,,,,");
  } else if (kOutputMode == OutputMode::Monitor) {
    printMonitorStatus("IMU unavailable", batteryVoltage, nullptr);
  }
}

void monitorTask(void*) {
  for (;;) {
    printStatus(millis());
    vTaskDelay(pdMS_TO_TICKS(kMonitorReportMs));
  }
}

void capturePulseSample(uint32_t now, const Encoder (&readings)[2]) {
  if (pulseSampleCount < sizeof(pulseSamples) / sizeof(pulseSamples[0])) {
    pulseSamples[pulseSampleCount++] = {now, readings[0].ticks, readings[1].ticks};
  }
}

void printSignalTrace() {
  portENTER_CRITICAL(&encoderLock);
  signalTraceActive = false;
  if (signalTraceCount < sizeof(signalTrace) / sizeof(signalTrace[0])) {
    signalTrace[signalTraceCount++] = REG_READ(GPIO_IN_REG);
  }
  portEXIT_CRITICAL(&encoderLock);

  for (size_t i = 0; i < signalTraceCount; ++i) {
    const uint8_t left = readEncoderState(encoders[0], signalTrace[i]);
    const uint8_t right = readEncoderState(encoders[1], signalTrace[i]);
    // Offset each channel so its LOW/HIGH steps are visible on the same plot.
    Serial.printf("LA:%u,LB:%u,RA:%u,RB:%u\n", (left >> 1U) & 1U, 2U + (left & 1U),
                  4U + ((right >> 1U) & 1U), 6U + (right & 1U));
  }
}

void disableMotorPwm(uint8_t pin) {
  ledcDetach(pin);
  pinMode(pin, OUTPUT);
  digitalWrite(pin, LOW);
  pwmReady = false;
}

void stopPulse(bool cancelled) {
  const uint8_t pin = kMotorPins[nextTest];
  const bool stopped = ledcWrite(pin, 0);
  if (!stopped) {
    disableMotorPwm(pin);
  }
  pulseEndedAt = millis();
  pulseActive = false;

  Encoder readings[2];
  readEncoders(readings);
  const char wheel = nextTest < 2 ? 'L' : 'R';
  const char direction = nextTest % 2 == 0 ? '+' : '-';
  if (stopped && !cancelled) {
    nextTest = (nextTest + 1) % (sizeof(kMotorPins) / sizeof(kMotorPins[0]));
  }
  updateMonitorDrive();
  if (kOutputMode == OutputMode::Monitor) {
    if (!stopped) {
      Serial.println("PWM fault. Cut motor power and check the setup before resetting.");
    }
    Serial.printf("%c%c %s | elapsed=%lu ms | dL=%lld dR=%lld ticks\n", wheel, direction,
                  cancelled ? "cancelled" : "complete",
                  static_cast<unsigned long>(pulseEndedAt - pulseStartedAt),
                  static_cast<long long>(readings[0].ticks - pulseStart[0].ticks),
                  static_cast<long long>(readings[1].ticks - pulseStart[1].ticks));
  } else if (kCaptureSignalTrace) {
    printSignalTrace();
  } else if (kCapturePulse) {
    capturePulseSample(pulseEndedAt, readings);
    for (size_t index = 0; index < pulseSampleCount; ++index) {
      printEncoderSample(pulseSamples[index]);
      if (kOutputMode == OutputMode::Csv) {
        Serial.printf(",,,,,%c%c\n", wheel, direction);
      }
    }
    lastReportAt = pulseEndedAt;
  }
}

void startPulse() {
  readEncoders(pulseStart);
  pulseStartedAt = millis();
  // The opposite input and the other channel stay at zero duty throughout the pulse.
  const uint8_t pin = kMotorPins[nextTest];
  if (ledcWrite(pin, kDuty)) {
    pulseActive = true;
    updateMonitorDrive();
    if (kCapturePulse) {
      pulseSampleCount = 0;
      capturePulseSample(pulseStartedAt, pulseStart);
    }
    if (kCaptureSignalTrace) {
      portENTER_CRITICAL(&encoderLock);
      signalTrace[0] = REG_READ(GPIO_IN_REG);
      signalTraceCount = 1;
      signalTraceActive = true;
      portEXIT_CRITICAL(&encoderLock);
    }
  } else {
    disableMotorPwm(pin);
    updateMonitorDrive();
    if (kOutputMode == OutputMode::Monitor) {
      Serial.println("PWM fault. Cut motor power and check the setup before resetting.");
    }
  }
}

void serviceButton(uint32_t now) {
  const bool pressed = digitalRead(kBootPin) == LOW;
  if (pressed != rawButtonPressed) {
    rawButtonPressed = pressed;
    buttonChangedAt = now;
  }
  if (buttonPressed == rawButtonPressed || now - buttonChangedAt < kButtonDebounceMs) {
    return;
  }
  buttonPressed = rawButtonPressed;
  if (buttonPressed) {
    buttonPressedAt = now;
    holdCanStartPulse = pwmReady && !pulseActive;
    if (pulseActive) {
      stopPulse(true);
    }
    return;
  }
  const uint32_t heldMs = now - buttonPressedAt;
  if (holdCanStartPulse && heldMs >= kButtonHoldMs && heldMs <= kButtonHoldLimitMs &&
      now - pulseEndedAt >= kRestMs) {
    startPulse();
  }
  holdCanStartPulse = false;
}

void setup() {
  pwmReady = true;
  for (uint8_t pin : kMotorPins) {
    pinMode(pin, OUTPUT);
    digitalWrite(pin, LOW);
    if (!ledcAttach(pin, kPwmHz, kPwmResolutionBits) || !ledcWrite(pin, 0)) {
      disableMotorPwm(pin);
    }
  }
  pinMode(kBootPin, INPUT_PULLUP);
  buttonPressed = rawButtonPressed = digitalRead(kBootPin) == LOW;

  Serial.begin(115200);
  for (Encoder& encoder : encoders) {
    pinMode(encoder.pinA, INPUT_PULLUP);
    pinMode(encoder.pinB, INPUT_PULLUP);
    encoder.state = readEncoderState(encoder, REG_READ(GPIO_IN_REG));
    attachInterruptArg(encoder.pinA, encoderEdge, &encoder, CHANGE);
    attachInterruptArg(encoder.pinB, encoderEdge, &encoder, CHANGE);
  }
  if (!kCaptureSignalTrace) {
    mpuAddress = startImu();
  }
  pulseEndedAt = millis() - kRestMs;
  if (kOutputMode == OutputMode::Csv) {
    Serial.println("time_ms,left_ticks,right_ticks,pitch_deg,gyro_x_dps,gyro_y_dps,gyro_z_dps,motor_test");
  } else if (kOutputMode == OutputMode::Monitor) {
    pinMode(kBatterySensePin, INPUT);
    analogSetAttenuation(ADC_11db);
    Serial.println("BalanceLab ESP32-S3 serial system bench. Motors disarmed.");
    if (!pwmReady) {
      Serial.println("PWM initialization failed. Motor tests are disabled.");
    }
    if (mpuAddress) {
      Serial.printf("MPU6050 found at 0x%02X.\n", static_cast<unsigned>(mpuAddress));
    }
    Serial.printf("Hold BOOT about 2 seconds, then release. One %u%%, %lu ms pulse.\n",
                  static_cast<unsigned>(kDutyPercent), static_cast<unsigned long>(kPulseMs));
    updateMonitorDrive();
    if (kEnableWiFi) {
      startBenchWiFi();
    }
    // Keep ADC, I2C, UART and network work out of the loop that stops motor pulses.
    monitorTaskRunning = xTaskCreate(monitorTask, "bench telemetry", 4096, nullptr,
                                     tskIDLE_PRIORITY, nullptr) == pdPASS;
    if (!monitorTaskRunning) {
      Serial.println("Telemetry task unavailable. Measurements will pause during motor pulses.");
    }
  }
}

void loop() {
  const uint32_t now = millis();
  if (pulseActive && now - pulseStartedAt >= kPulseMs) {
    stopPulse(false);
  }
  serviceButton(now);
  // The monitor task handles I2C and Serial independently. The loop only writes with PWM off.
  // Refresh the clock after button processing, which may have started or ended a pulse.
  const uint32_t sampleAt = millis();
  if (pulseActive && kCapturePulse && sampleAt - pulseSamples[pulseSampleCount - 1].timeMs >= kSampleMs) {
    Encoder readings[2];
    readEncoders(readings);
    capturePulseSample(sampleAt, readings);
  } else if (!pulseActive && !monitorTaskRunning && !kCaptureSignalTrace && sampleAt - lastReportAt >=
             (kOutputMode == OutputMode::Monitor ? kMonitorReportMs : kSampleMs)) {
    lastReportAt = sampleAt;
    printStatus(sampleAt);
  }
  delay(1);
}
