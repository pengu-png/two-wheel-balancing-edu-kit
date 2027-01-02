#pragma once
#include <Arduino.h>
#include <soc/gpio_reg.h>
struct Encoder {
  uint8_t pinA;
  uint8_t pinB;
  uint8_t state = 0;
  int64_t ticks = 0;
  uint32_t skipped = 0;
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
  portEXIT_CRITICAL_ISR(&encoderLock);
}

void readEncoders(Encoder (&readings)[2]) {
  portENTER_CRITICAL(&encoderLock);
  readings[0] = encoders[0];
  readings[1] = encoders[1];
  portEXIT_CRITICAL(&encoderLock);
}

void startEncoders() {
  for (Encoder& encoder : encoders) {
    pinMode(encoder.pinA, INPUT_PULLUP);
    pinMode(encoder.pinB, INPUT_PULLUP);
    encoder.state = readEncoderState(encoder, REG_READ(GPIO_IN_REG));
    attachInterruptArg(encoder.pinA, encoderEdge, &encoder, CHANGE);
    attachInterruptArg(encoder.pinB, encoderEdge, &encoder, CHANGE);
  }
}
