#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>

namespace dry_run {
constexpr uint32_t kPeriodUs = 5000;
constexpr float kOutputLimitPct = 25.0f;
constexpr unsigned kCalibrationSamples = 200;

struct ImuSample {
  float ax, ay, az;
  float gx, gy, gz;
};

enum class Phase { Calibrating, Ready, Fault };

// Computes a diagnostic request only. This class has no motor interface.
class Controller {
 public:
  bool applyGains(double p, double i, double d) {
    if (phase != Phase::Ready || stopped ||
        !(p >= 0 && p <= 80 && i >= 0 && i <= 10 && d >= 0 && d <= 15)) return false;
    kp = p;
    ki = i;
    kd = d;
    integral = requestPct = 0;
    return true;
  }

  void halt(bool emergency) {
    stopped = true;
    emergencyStopped |= emergency;
    integral = requestPct = 0;
  }

  bool resetRequest() {
    if (phase != Phase::Ready) return false;
    stopped = emergencyStopped = false;
    integral = requestPct = 0;
    return true;
  }

  float outputLimit = kOutputLimitPct;
  bool stopped = false;
  bool emergencyStopped = false;

  void fault(const char* reason) {
    if (phase == Phase::Fault) return;
    phase = Phase::Fault;
    faultReason = reason;
    requestPct = 0;
    integral = 0;
  }

  void update(const ImuSample& imu, uint32_t dtUs) {
    if (phase == Phase::Fault) return;
    if (dtUs == 0 || dtUs >= 2 * kPeriodUs) {
      fault("TIMING");
      return;
    }
    const float norm = std::sqrt(imu.ax * imu.ax + imu.ay * imu.ay + imu.az * imu.az);
    if (!std::isfinite(norm) || norm < 0.1f ||
        !std::isfinite(imu.gx) || !std::isfinite(imu.gy) || !std::isfinite(imu.gz)) {
      fault("IMU_INVALID");
      return;
    }
    const float accelPitch = std::atan2(-imu.ax, std::hypot(imu.ay, imu.az)) * (180.0f / 3.14159265f);
    const bool nearGravity = std::abs(norm - 1.0f) <= 0.15f;
    if (phase == Phase::Calibrating) {
      calibrate(imu, nearGravity, accelPitch);
      return;
    }
    const float dt = dtUs * 1e-6f;
    rateDps = imu.gy - biasDps;
    pitchDeg += rateDps * dt;
    if (nearGravity) pitchDeg += (accelPitch - pitchDeg) * dt / (0.25f + dt);
    if (std::abs(pitchDeg) > 45.0f || imu.az < 0) {
      fault("TILT_LIMIT");
      return;
    }

    // Illustrative gains only. Negative measured pitch gives positive error;
    // the driver polarity is a separate bench measurement.
    if (stopped) return;
    const float error = -pitchDeg;
    const float candidate = std::clamp(integral + error * dt, -20.0f, 20.0f);
    const float proportionalAndDerivative = kp * error - kd * rateDps;
    const float candidateOutput = proportionalAndDerivative + ki * candidate;
    if (std::abs(candidateOutput) <= outputLimit || candidateOutput * error < 0) integral = candidate;
    requestPct = std::clamp(proportionalAndDerivative + ki * integral, -outputLimit, outputLimit);
  }

  Phase phase = Phase::Calibrating;
  const char* faultReason = "";
  unsigned calibrationCount = 0;
  float pitchDeg = 0;
  float rateDps = 0;
  float requestPct = 0;
  float biasDps = 0;

 private:
  void calibrate(const ImuSample& imu, bool nearGravity, float accelPitch) {
    if (!nearGravity || imu.az <= 0 || std::abs(accelPitch) > 20.0f ||
        std::abs(imu.gx) > 15.0f || std::abs(imu.gy) > 15.0f || std::abs(imu.gz) > 15.0f ||
        (calibrationCount && std::abs(accelPitch - firstPitch) > 2.0f)) {
      calibrationCount = 0;
      gyroSum = pitchSum = 0;
      return;
    }
    if (!calibrationCount) firstPitch = accelPitch;
    gyroSum += imu.gy;
    pitchSum += accelPitch;
    if (++calibrationCount == kCalibrationSamples) {
      pitchDeg = pitchSum / kCalibrationSamples;
      biasDps = gyroSum / kCalibrationSamples;
      phase = Phase::Ready;
    }
  }
  float kp = 2.0f, ki = 0.4f, kd = 0.15f;
  float integral = 0;
  float firstPitch = 0;
  float gyroSum = 0;
  float pitchSum = 0;
};
}  // namespace dry_run
