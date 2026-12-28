#pragma once

#include <stdint.h>

struct BenchWheelReading {
  int64_t ticks;
  uint32_t skipped;
  uint8_t ab;
};

struct BenchTelemetry {
  uint64_t timestampMs;
  BenchWheelReading leftEncoder, rightEncoder;
  bool ready;
  float pitch, rate, request;
  const char* state;
  float leftDuty, rightDuty;
  unsigned vinMv;
};

enum class Action { Pid, Arm, Start, Stop, Emergency, Reset };
struct Request {
  Action action;
  double kp, ki, kd;
};
bool dashboardFresh();
bool takeDisconnect();
void serviceCommands();
void startBenchWiFi();
void publishBenchWiFi(const BenchTelemetry& sample);
