#pragma once

#include <stdint.h>

struct BenchWheelReading {
  int64_t ticks;
  uint32_t skipped;
  uint8_t ab;
};

struct BenchImuReading {
  float ax, ay, az;
  float pitch, gyroX, gyroY, gyroZ;
};

struct BenchTelemetry {
  uint64_t timestampMs;
  BenchWheelReading leftEncoder, rightEncoder;
  float batteryVoltage;
  bool pwmReady;
  float leftPwm, rightPwm;
  bool pulseActive;
  uint8_t test;
  bool imuAvailable;
  BenchImuReading imu;
};

void startBenchWiFi();
void publishBenchWiFi(const BenchTelemetry& sample);
