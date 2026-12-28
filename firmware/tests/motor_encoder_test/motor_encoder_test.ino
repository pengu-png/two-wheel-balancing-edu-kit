// ESP32-S3 bench test. See README.md for wiring, upload, and capture instructions.
#include <Arduino.h>
#include <esp_timer.h>
#include <inttypes.h>
#include <soc/gpio_reg.h>

#if !defined(CONFIG_IDF_TARGET_ESP32S3)
#error "Select an ESP32-S3 board in Arduino IDE."
#endif

enum class OutputMode { Plotter, Events, Diagnostics };
constexpr OutputMode kOutputMode = OutputMode::Plotter;
constexpr uint32_t kSerialBaud = kOutputMode == OutputMode::Events ? 921600 : 115200;
constexpr uint32_t kPlotIntervalMs = 10;
constexpr unsigned kPlotChannelSpacing = 2;  // Set to 0 for raw 0/1 traces.
constexpr uint32_t kDiagnosticIntervalMs = 1000;
constexpr uint8_t kDutyPercent = 20;

// Provisional x4 counts per gearbox output revolution. Calibrate each wheel.
constexpr uint32_t kLeftCountsPerOutputRev = 16 * 4 * 56;
constexpr uint32_t kRightCountsPerOutputRev = 16 * 4 * 56;

// Existing serial bench GPIO assignments. MDD3A takes PWM on A or B.
constexpr uint8_t kBootPin = 0;
constexpr uint8_t kLeftMotorA = 11;
constexpr uint8_t kLeftMotorB = 12;
constexpr uint8_t kRightMotorA = 13;
constexpr uint8_t kRightMotorB = 14;
constexpr uint8_t kEncoderPins[] = {15, 16, 17, 18};  // Left A/B, right A/B
constexpr bool kLeftForwardUsesA = true;  // Left + in the serial bench
constexpr bool kRightForwardUsesA = true;  // Right + in the serial bench
constexpr uint8_t kLeftPwmPin = kLeftForwardUsesA ? kLeftMotorA : kLeftMotorB;
constexpr uint8_t kRightPwmPin = kRightForwardUsesA ? kRightMotorA : kRightMotorB;
constexpr uint8_t kMotorPins[] = {kLeftMotorA, kLeftMotorB, kRightMotorA, kRightMotorB};
constexpr uint32_t kMotorMask = (1U << kLeftMotorA) | (1U << kLeftMotorB) |
                                (1U << kRightMotorA) | (1U << kRightMotorB);
constexpr uint32_t kPwmHz = 10000;
constexpr uint8_t kPwmBits = 8;
constexpr uint32_t kPwmDuty = (kDutyPercent * (1U << kPwmBits) + 50) / 100;
constexpr uint32_t kDebounceMs = 30;
constexpr uint32_t kStartHoldMs = 1000;
static_assert(kDutyPercent > 0 && kDutyPercent <= 100, "Use a duty from 1 to 100 percent.");
static_assert(kPlotIntervalMs > 0 && kDiagnosticIntervalMs > 0, "Use nonzero report intervals.");
static_assert(kLeftCountsPerOutputRev > 0 && kRightCountsPerOutputRev > 0,
              "Counts per output revolution must be positive.");
static_assert(kEncoderPins[1] == kEncoderPins[0] + 1 && kEncoderPins[2] == kEncoderPins[0] + 2 &&
              kEncoderPins[3] == kEncoderPins[0] + 3 && kEncoderPins[3] < 32,
              "The GPIO snapshot requires four adjacent pins in GPIO_IN_REG.");

struct EncoderStats {
  uint32_t pulses[4];  // Rising edges, one per complete channel cycle.
  uint32_t edges[4];   // Rising and falling edges.
  int64_t ticks[2];
  uint32_t invalid[2];
  uint32_t droppedEvents;
  uint8_t levels;
};

enum class EventKind : uint8_t { Initial, Edge, Overflow };
struct EncoderEvent {
  int64_t timeUs;
  uint32_t droppedEvents;
  uint8_t levels;
  EventKind kind;
};

// Cross-core lock for ISR writes and short loop snapshots/dequeues.
portMUX_TYPE encoderLock = portMUX_INITIALIZER_UNLOCKED;
EncoderStats encoder = {};
constexpr uint16_t kEventCapacity = 2048;
constexpr uint16_t kEventMask = kEventCapacity - 1;
static_assert((kEventCapacity & kEventMask) == 0, "Use a power-of-two buffer size.");
EncoderEvent events[kEventCapacity];
uint16_t eventHead = 0;
uint16_t eventTail = 0;
uint32_t lastReportedDrops = 0;

// State index uses A in bit 0, B in bit 1. Positive is 00 -> 10 -> 11 -> 01 -> 00.
DRAM_ATTR const int8_t kQuadratureStep[16] = {
   0,  1, -1,  0,
  -1,  0,  0,  1,
   1,  0,  0, -1,
   0, -1,  1,  0,
};

bool pwmReady = false;
bool motorsRunning = false;
bool rawBootPressed = true;
bool bootPressed = true;  // Require a debounced release after startup before arming.
bool pressConsumed = true;
uint32_t rawBootChangedAt = 0;
uint32_t bootPressedAt = 0;

// At most one formatted line is pending. Keep partial writes for a later loop.
char serialLine[384];
size_t serialLength = 0;
size_t serialOffset = 0;
uint32_t lastReportAt = 0;
int64_t lastReportTicks[2] = {};

uint8_t IRAM_ATTR readEncoderLevels() {
  return (REG_READ(GPIO_IN_REG) >> kEncoderPins[0]) & 0x0F;
}

void IRAM_ATTR onEncoderChange() {
  portENTER_CRITICAL_ISR(&encoderLock);
  const uint8_t levels = readEncoderLevels();
  const uint8_t previous = encoder.levels;
  const uint8_t changed = levels ^ previous;
  if (changed != 0) {
    const int64_t timeUs = kOutputMode == OutputMode::Events ? esp_timer_get_time() : 0;
    encoder.levels = levels;
    for (uint8_t channel = 0; channel < 4; ++channel) {
      const uint8_t bit = 1U << channel;
      if (changed & bit) {
        ++encoder.edges[channel];
        encoder.pulses[channel] += (levels & bit) != 0;
      }
    }
    for (uint8_t motor = 0; motor < 2; ++motor) {
      const uint8_t shift = motor * 2;
      const uint8_t before = (previous >> shift) & 3U;
      const uint8_t after = (levels >> shift) & 3U;
      // Resynchronize on an invalid jump without inventing a direction or tick count.
      encoder.invalid[motor] += (before ^ after) == 3U;
      encoder.ticks[motor] += kQuadratureStep[(before << 2) | after];
    }
    if (kOutputMode == OutputMode::Events) {
      const uint16_t next = (eventHead + 1U) & kEventMask;
      if (next == eventTail) {
        ++encoder.droppedEvents;
      } else {
        events[eventHead] = {timeUs, encoder.droppedEvents, levels, EventKind::Edge};
        eventHead = next;
      }
    }
  }
  portEXIT_CRITICAL_ISR(&encoderLock);
}

void driveAllMotorInputsLow() {
  REG_WRITE(GPIO_OUT_W1TC_REG, kMotorMask);  // Preload the low output latch.
  for (uint8_t pin : kMotorPins) {
    pinMode(pin, OUTPUT);
    digitalWrite(pin, LOW);
  }
}

void setMotorsRunning(bool run) {
  if (!pwmReady) {
    return;
  }
  const uint32_t duty = run ? kPwmDuty : 0;
  const bool leftOk = ledcWrite(kLeftPwmPin, duty);
  const bool rightOk = ledcWrite(kRightPwmPin, duty);
  if (!leftOk || !rightOk) {
    pwmReady = false;
    ledcDetach(kLeftPwmPin);
    ledcDetach(kRightPwmPin);
    driveAllMotorInputsLow();
  }
  motorsRunning = run && pwmReady;
}

void serviceBootButton(uint32_t now) {
  const bool raw = digitalRead(kBootPin) == LOW;
  if (raw != rawBootPressed) {
    rawBootPressed = raw;
    rawBootChangedAt = now;
  }
  if (raw != bootPressed && now - rawBootChangedAt >= kDebounceMs) {
    bootPressed = raw;
    if (!bootPressed) {
      pressConsumed = false;
    } else if (motorsRunning) {
      setMotorsRunning(false);
      pressConsumed = true;
    } else {
      bootPressedAt = now;
    }
  }
  if (raw && bootPressed && !pressConsumed && now - bootPressedAt >= kStartHoldMs) {
    pressConsumed = true;
    setMotorsRunning(true);
  }
}

bool nextEncoderEvent(EncoderEvent& event) {
  bool available = true;
  portENTER_CRITICAL(&encoderLock);
  if (eventTail != eventHead) {
    event = events[eventTail];
    eventTail = (eventTail + 1U) & kEventMask;
  } else if (encoder.droppedEvents != lastReportedDrops) {
    // Report the tail gap even if the wheel stops before another edge can be queued.
    event = {esp_timer_get_time(), encoder.droppedEvents, encoder.levels, EventKind::Overflow};
  } else {
    available = false;
  }
  portEXIT_CRITICAL(&encoderLock);
  return available;
}

int formatEvent() {
  EncoderEvent event;
  if (!nextEncoderEvent(event)) {
    return 0;
  }
  lastReportedDrops = event.droppedEvents;
  const char* kind = "edge";
  if (event.kind == EventKind::Initial) {
    kind = "initial";
  } else if (event.kind == EventKind::Overflow) {
    kind = "overflow";
  }
  return snprintf(serialLine, sizeof(serialLine), "%s,%" PRId64 ",%u,%u,%u,%u,%" PRIu32 "\n",
                  kind, event.timeUs, event.levels & 1U, (event.levels >> 1) & 1U,
                  (event.levels >> 2) & 1U, (event.levels >> 3) & 1U, event.droppedEvents);
}

int formatPlotter(uint32_t now) {
  if (now - lastReportAt < kPlotIntervalMs) {
    return 0;
  }
  lastReportAt = now;
  portENTER_CRITICAL(&encoderLock);
  const uint8_t levels = encoder.levels;
  portEXIT_CRITICAL(&encoderLock);
  return snprintf(serialLine, sizeof(serialLine), "Left_A:%u\tLeft_B:%u\tRight_A:%u\tRight_B:%u\n",
                  levels & 1U, kPlotChannelSpacing + ((levels >> 1) & 1U),
                  2 * kPlotChannelSpacing + ((levels >> 2) & 1U),
                  3 * kPlotChannelSpacing + ((levels >> 3) & 1U));
}

const char* rotationDirection(int64_t delta) {
  if (delta > 0) {
    return "A-leads";
  }
  if (delta < 0) {
    return "B-leads";
  }
  return "no-net-motion";
}

int formatDiagnostics(uint32_t now) {
  const uint32_t elapsed = now - lastReportAt;
  if (elapsed < kDiagnosticIntervalMs) {
    return 0;
  }
  portENTER_CRITICAL(&encoderLock);
  const EncoderStats stats = encoder;
  portEXIT_CRITICAL(&encoderLock);
  const int64_t leftDelta = stats.ticks[0] - lastReportTicks[0];
  const int64_t rightDelta = stats.ticks[1] - lastReportTicks[1];
  lastReportTicks[0] = stats.ticks[0];
  lastReportTicks[1] = stats.ticks[1];
  lastReportAt = now;
  const double leftRpm = 60000.0 * leftDelta / elapsed / kLeftCountsPerOutputRev;
  const double rightRpm = 60000.0 * rightDelta / elapsed / kRightCountsPerOutputRev;
  return snprintf(serialLine, sizeof(serialLine),
                  "%" PRIu32 "ms motor=%s pulses/edges LA=%" PRIu32 "/%" PRIu32
                  " LB=%" PRIu32 "/%" PRIu32 " RA=%" PRIu32 "/%" PRIu32 " RB=%" PRIu32 "/%" PRIu32
                  " | L ticks=%" PRId64 " dir=%s rpm=%+.2f invalid=%" PRIu32
                  " | R ticks=%" PRId64 " dir=%s rpm=%+.2f invalid=%" PRIu32 " | dropped_events=%" PRIu32 "\n",
                  now, pwmReady ? (motorsRunning ? "running" : "stopped") : "pwm-fault",
                  stats.pulses[0], stats.edges[0], stats.pulses[1], stats.edges[1],
                  stats.pulses[2], stats.edges[2], stats.pulses[3], stats.edges[3],
                  stats.ticks[0], rotationDirection(leftDelta), leftRpm, stats.invalid[0],
                  stats.ticks[1], rotationDirection(rightDelta), rightRpm, stats.invalid[1],
                  stats.droppedEvents);
}

void serviceSerial(uint32_t now) {
#if ARDUINO_USB_CDC_ON_BOOT
  if (!Serial) {
    return;
  }
#endif
  const int space = Serial.availableForWrite();
  if (space <= 0) {
    return;
  }
  if (serialOffset == serialLength) {
    int length = 0;
    switch (kOutputMode) {
      case OutputMode::Plotter: length = formatPlotter(now); break;
      case OutputMode::Events: length = formatEvent(); break;
      case OutputMode::Diagnostics: length = formatDiagnostics(now); break;
    }
    if (length <= 0 || static_cast<size_t>(length) >= sizeof(serialLine)) {
      return;
    }
    serialLength = length;
    serialOffset = 0;
  }
  const size_t chunk = min(serialLength - serialOffset, static_cast<size_t>(space));
  serialOffset += Serial.write(reinterpret_cast<const uint8_t*>(serialLine + serialOffset), chunk);
}

void setup() {
  driveAllMotorInputsLow();
  const bool leftAttached = ledcAttach(kLeftPwmPin, kPwmHz, kPwmBits);
  const bool rightAttached = ledcAttach(kRightPwmPin, kPwmHz, kPwmBits);
  pwmReady = leftAttached && rightAttached;
  if (pwmReady) {
    setMotorsRunning(false);
  } else {
    if (leftAttached) ledcDetach(kLeftPwmPin);
    if (rightAttached) ledcDetach(kRightPwmPin);
    driveAllMotorInputsLow();
  }

  for (uint8_t pin : kEncoderPins) {
    pinMode(pin, INPUT_PULLUP);
  }
  encoder.levels = readEncoderLevels();  // Baseline before the hardware interrupts take over.
  if (kOutputMode == OutputMode::Events) {
    events[0] = {esp_timer_get_time(), 0, encoder.levels, EventKind::Initial};
    eventHead = 1;
    serialLength = snprintf(serialLine, sizeof(serialLine),
                            "kind,time_us,Left_A,Left_B,Right_A,Right_B,dropped_events\n");
  }
  for (uint8_t pin : kEncoderPins) {
    attachInterrupt(pin, onEncoderChange, CHANGE);
  }

  pinMode(kBootPin, INPUT_PULLUP);
  rawBootPressed = digitalRead(kBootPin) == LOW;
  rawBootChangedAt = lastReportAt = millis();
  Serial.begin(kSerialBaud);
#if ARDUINO_USB_CDC_ON_BOOT
  Serial.setTxTimeoutMs(0);
#endif
}

void loop() {
  const uint32_t now = millis();
  serviceBootButton(now);
  serviceSerial(now);
}
