#include <Arduino.h>
#include <soc/gpio_reg.h>

#if !defined(CONFIG_IDF_TARGET_ESP32S3)
#error "Select an ESP32-S3 board in Arduino IDE."
#endif

constexpr uint32_t kReportMs = 50;

struct EncoderInput {
  const char* label;
  uint8_t pin;
  uint32_t edges;
};

EncoderInput inputs[] = {{"LA", 15, 0}, {"LB", 16, 0}, {"RA", 17, 0}, {"RB", 18, 0}};
constexpr size_t kInputCount = sizeof(inputs) / sizeof(inputs[0]);
portMUX_TYPE inputLock = portMUX_INITIALIZER_UNLOCKED;
uint32_t lastReportAt = 0;

void IRAM_ATTR onEdge(void* argument) {
  auto* edges = static_cast<uint32_t*>(argument);
  portENTER_CRITICAL_ISR(&inputLock);
  ++*edges;
  portEXIT_CRITICAL_ISR(&inputLock);
}

void setup() {
  Serial.begin(115200);
  Serial.println("Encoder pin check: level/edges per 50 ms | LA=15 LB=16 RA=17 RB=18");
  for (EncoderInput& input : inputs) {
    pinMode(input.pin, INPUT_PULLUP);
    attachInterruptArg(input.pin, onEdge, &input.edges, CHANGE);
  }
  lastReportAt = millis();
}

void loop() {
  const uint32_t now = millis();
  const uint32_t elapsed = now - lastReportAt;
  if (elapsed >= kReportMs) {
    lastReportAt = now;
    uint32_t edges[kInputCount];
    portENTER_CRITICAL(&inputLock);
    const uint32_t levels = REG_READ(GPIO_IN_REG);  // Read all four pins together.
    for (size_t i = 0; i < kInputCount; ++i) {
      edges[i] = inputs[i].edges;
      inputs[i].edges = 0;
    }
    portEXIT_CRITICAL(&inputLock);

    Serial.printf("%lums (dt=%lums)", static_cast<unsigned long>(now),
                  static_cast<unsigned long>(elapsed));
    for (size_t i = 0; i < kInputCount; ++i) {
      const unsigned level = (levels >> inputs[i].pin) & 1U;
      Serial.printf(" | %s=%u/%lu", inputs[i].label, level, static_cast<unsigned long>(edges[i]));
    }
    Serial.println("");
  }
  delay(1);
}
